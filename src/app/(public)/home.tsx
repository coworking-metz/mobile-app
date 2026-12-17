import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { NetworkStateType, useNetworkState } from 'expo-network';
import { Link, useIsFocused } from 'expo-router';
import { compact, includes, isNil, sample } from 'lodash';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import Animated, {
  BounceIn,
  BounceOut,
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeInUp,
  FadeOut,
  FadeOutDown,
  LinearTransition,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';
import tw, { useDeviceContext } from 'twrnc';
import { DEFAULT_PRESET } from '@/components/Analytics/period';
import { AppBottomSheetRef } from '@/components/AppBottomSheet';
import AppIconButton from '@/components/AppIconButton';
import AppPressable from '@/components/AppPressable';
import AppText from '@/components/AppText';
import FetchBadge from '@/components/FetchBadge';
import AttendanceCard, { getRecentWindow } from '@/components/Home/AttendanceCard';
import AttendanceCount from '@/components/Home/AttendanceCount';
import BalanceBottomSheet from '@/components/Home/BalanceBottomSheet';
import BalanceCard from '@/components/Home/BalanceCard';
import BirthdayBottomSheet from '@/components/Home/BirthdayBottomSheet';
import BirthdayCard from '@/components/Home/BirthdayCard';
import CalendarEventCard from '@/components/Home/CalendarEventCard';
import DevicesCard from '@/components/Home/DevicesCard';
import HomeCalendarEmptyState from '@/components/Home/HomeCalendarEmptyState';
import HomeLayout from '@/components/Home/HomeLayout';
import MembershipBottomSheet from '@/components/Home/MembershipBottomSheet';
import MembershipCard from '@/components/Home/MembershipCard';
import OnPremiseCard from '@/components/Home/OnPremiseCard';
import OnboardingCard from '@/components/Home/OnboardingCard';
import OpenParkingCard from '@/components/Home/OpenParkingCard';
import ProfilePicture from '@/components/Home/ProfilePicture';
import StaleDataText, { STALE_PERIOD_IN_SECONDS } from '@/components/Home/StaleDataText';
import SubscriptionBottomSheet from '@/components/Home/SubscriptionBottomSheet';
import SubscriptionCard from '@/components/Home/SubscriptionCard';
import UnauthenticatedState from '@/components/Home/UnauthenticatedState';
import UnlockGateCard from '@/components/Home/UnlockGateCard';
import SectionTitle from '@/components/Layout/SectionTitle';
import { useAppContact } from '@/context/contact';
import { useAppOnboarding } from '@/context/onboarding';
import useAppState from '@/helpers/app-state';
import useAppScreen, { MIN_MINIMUM_EDGE, MIN_PADDING_TOP } from '@/helpers/screen';
import { getCalendarEvents } from '@/services/api/calendar';
import {
  getCurrentMembers,
  getMemberDevices,
  getMemberMessages,
  getMemberProfile,
  getMemberSubscriptions,
  isMemberBalanceInsufficient,
} from '@/services/api/members';
import { IS_DEV } from '@/services/environment';
import { eventsQueryKeys, membersQueryKeys } from '@/services/query';
import useAuthStore from '@/stores/auth';
import useSettingsStore from '@/stores/settings';
import useToastStore from '@/stores/toast';

// centered content column on wide screens, horizontal scrollers align their padding on it
const WIDE_CONTENT_MAX_WIDTH = 688;
const WIDE_CONTENT_STYLE = { ...tw`mx-auto w-full`, maxWidth: WIDE_CONTENT_MAX_WIDTH };

export default function HomeScreen() {
  useDeviceContext(tw);
  const { t, i18n } = useTranslation();
  const authStore = useAuthStore();
  const settingsStore = useSettingsStore();
  const toastStore = useToastStore();
  const activeSince = useAppState();
  const insets = useSafeAreaInsets();
  const { isWide, width } = useAppScreen();
  const networkState = useNetworkState();
  const isFocus = useIsFocused();

  const subscriptionBottomSheetRef = useRef<AppBottomSheetRef>(null);
  const balanceBottomSheetRef = useRef<AppBottomSheetRef>(null);
  const membershipBottomSheetRef = useRef<AppBottomSheetRef>(null);
  const birthdayBottomSheetRef = useRef<AppBottomSheetRef>(null);
  const contact = useAppContact();
  const onboard = useAppOnboarding();

  const {
    isFetching: isFetchingCurrentMembers,
    refetch: refetchCurrentMembers,
    dataUpdatedAt: currentMembersUpdatedAt,
  } = useQuery({
    queryKey: membersQueryKeys.attending(),
    queryFn: getCurrentMembers,
  });

  const {
    data: profile,
    isLoading: isLoadingProfile,
    isFetching: isFetchingProfile,
    refetch: refetchProfile,
    error: profileError,
    errorUpdatedAt: profileErrorUpdatedAt,
    isEnabled: isProfileEnabled,
  } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.profileById(authStore.user.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberProfile(userId);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    enabled: !!authStore.user?.id,
  });

  const {
    data: devices,
    isPending: isPendingDevices,
    isFetching: isFetchingDevices,
    refetch: refetchDevices,
    isEnabled: areDevicesEnabled,
  } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.devicesById(authStore.user.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberDevices(userId);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    enabled: !!authStore.user?.id,
  });

  const {
    isFetching: isFetchingMessages,
    data: messages,
    refetch: refetchMessages,
    isEnabled: areMessagesEnabled,
  } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.allMessagesById(authStore.user.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberMessages(userId);
      }
      throw new Error(t('messages.onFetch.missing'));
    },
    enabled: IS_DEV && !!authStore.user?.id,
  });

  const isTodayBirthday = useMemo(() => {
    return false; // currently disabled
    // profile?.birthDate && dayjs(profile.birthDate).isSame(dayjs(), 'day');
  }, [profile]);

  const {
    data: subscriptions,
    isLoading: isLoadingSubscriptions,
    isFetching: isFetchingSubscriptions,
    refetch: refetchSubscriptions,
    error: subscriptionsError,
    errorUpdatedAt: subscriptionsErrorUpdatedAt,
    isEnabled: areSubscriptionsEnabled,
  } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.subscriptionsById(authStore.user.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberSubscriptions(userId);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    enabled: !!authStore.user?.id,
  });

  const currentSubscription = useMemo(() => {
    // retrieve ongoing subscription
    const ongoingSubscription = subscriptions?.find(({ current }) => current);
    if (ongoingSubscription) return ongoingSubscription;

    // or the next one
    const nextSubscription = subscriptions?.findLast(({ started }) => dayjs().isBefore(started));
    if (nextSubscription) return nextSubscription;

    // or the most recent one
    const [lastSubscription] = subscriptions || [];
    return lastSubscription ?? null;
  }, [subscriptions]);

  const {
    data: calendarEvents,
    isLoading: isLoadingCalendarEvents,
    isFetching: isFetchingCalendarEvents,
    dataUpdatedAt: calendarEventsUpdatedAt,
    refetch: refetchCalendarEvents,
    error: calendarEventsError,
    errorUpdatedAt: calendarEventsErrorUpdatedAt,
  } = useQuery({
    queryKey: eventsQueryKeys.all(),
    queryFn: getCalendarEvents,
  });

  const upcomingEvents = useMemo(() => {
    const now = dayjs();
    const endOfPeriod = now
      .subtract(1, 'day')
      .add(settingsStore.upcomingEventsPeriod.count, settingsStore.upcomingEventsPeriod.unit)
      .endOf('day');

    return (
      calendarEvents?.filter(
        ({ start, end }) =>
          now.isBetween(start, end) ||
          dayjs(start).isBetween(now, endOfPeriod, 'hour', '[]') ||
          dayjs(end).isBetween(now, endOfPeriod, 'hour', '[]'),
      ) ?? []
    );
  }, [calendarEvents, activeSince, settingsStore.upcomingEventsPeriod]);

  const onRefresh = useCallback(() => {
    return Promise.all(
      compact([
        refetchCurrentMembers(),
        refetchCalendarEvents(),
        isProfileEnabled && refetchProfile(),
        areSubscriptionsEnabled && refetchSubscriptions(),
        areDevicesEnabled && refetchDevices(),
        areMessagesEnabled && refetchMessages(),
      ]),
    );
  }, [authStore.user, settingsStore]);

  const onSuccessiveTaps = useCallback(() => {
    toastStore.add({
      message: `${sample(t('home.onSuccessiveTaps.message', { returnObjects: true }))}`,
      type: 'info',
      onPress: async () => {
        contact();
        toast.dismiss();
      },
    });
  }, [toastStore, t]);

  const isFetching = useMemo(() => {
    return (
      isFetchingCurrentMembers ||
      isFetchingProfile ||
      isFetchingSubscriptions ||
      isFetchingCalendarEvents ||
      isFetchingDevices ||
      isFetchingMessages
    );
  }, [
    isFetchingCurrentMembers,
    isFetchingProfile,
    isFetchingSubscriptions,
    isFetchingCalendarEvents,
    isFetchingDevices,
    isFetchingMessages,
  ]);

  useEffect(() => {
    if (
      isFocus &&
      networkState.isConnected &&
      networkState.isInternetReachable &&
      includes([NetworkStateType.ETHERNET, NetworkStateType.WIFI], networkState.type) &&
      currentMembersUpdatedAt &&
      dayjs().diff(currentMembersUpdatedAt, 'second') > STALE_PERIOD_IN_SECONDS
    ) {
      onRefresh();
    }
  }, [isFocus, activeSince, networkState]);

  const onPremiseLocation = useMemo(() => {
    if (profile?.location && profile?.attending) {
      return profile?.location;
    }
  }, [profile?.location, profile?.attending]);

  return (
    <HomeLayout
      outerChildren={
        <>
          <BirthdayBottomSheet ref={birthdayBottomSheetRef} />
          <SubscriptionBottomSheet
            ref={subscriptionBottomSheetRef}
            currentSubscription={currentSubscription}
          />
          <BalanceBottomSheet ref={balanceBottomSheetRef} />
          <MembershipBottomSheet ref={membershipBottomSheetRef} />
        </>
      }
      onRefresh={() => {
        useSettingsStore.setState({ hasLearnPullToRefresh: true });
        return onRefresh();
      }}>
      <View
        style={[
          tw`flex shrink grow flex-row items-center pl-6`,
          { paddingTop: insets.top ? MIN_PADDING_TOP : MIN_PADDING_TOP * 2 },
          isWide
            ? { ...WIDE_CONTENT_STYLE, paddingRight: MIN_MINIMUM_EDGE }
            : { paddingRight: insets.right || MIN_MINIMUM_EDGE },
        ]}>
        <StaleDataText
          lastFetch={currentMembersUpdatedAt}
          loading={isFetching}
          onRefresh={onRefresh}
        />

        <View style={tw`flex shrink grow basis-0 flex-row items-center justify-end gap-2`}>
          {IS_DEV && (
            <Animated.View
              entering={BounceIn.duration(1000).delay(450)}
              exiting={BounceOut.duration(1000)}
              style={tw`relative`}>
              <Link asChild href={'/settings/logs/all-logs'}>
                <AppIconButton icon="bug-outline" iconSize={24} radius={0} />
              </Link>
            </Animated.View>
          )}

          {areMessagesEnabled && (
            <Animated.View
              entering={BounceIn.duration(1000).delay(300)}
              exiting={BounceOut.duration(1000)}
              style={tw`relative`}>
              <Link asChild href={'/messages'}>
                <AppIconButton
                  icon="bell-outline"
                  iconSize={24}
                  loading={isFetchingMessages}
                  radius={0}
                />
              </Link>

              {messages?.some(({ read }) => !read) && (
                <Animated.View
                  entering={BounceIn.duration(1000)}
                  exiting={BounceOut.duration(1000)}
                  style={tw`absolute -right-1.5 -top-1.5 z-20 flex size-5 items-center justify-center rounded-full bg-gray-100 dark:bg-black`}>
                  <View style={tw`size-3 rounded-full bg-blue-600 dark:bg-blue-700`} />
                </Animated.View>
              )}
            </Animated.View>
          )}

          <Link asChild href="/settings">
            <AppPressable>
              <ProfilePicture
                loading={isFetching}
                name={authStore.user?.name}
                pending={!authStore.user && authStore.isFetchingToken}
                pictureStyle={tw`rounded-full`}
                style={tw`size-12`}
                url={authStore.user?.picture}>
                {profile?.attending && (
                  <Animated.View
                    entering={BounceIn.duration(1000)}
                    exiting={BounceOut.duration(1000)}
                    style={tw`absolute -bottom-0.5 -right-0.5 z-20 flex size-5 items-center justify-center rounded-full bg-gray-100 dark:bg-black`}>
                    <View style={tw`size-3 rounded-full bg-emerald-600 dark:bg-emerald-700`} />
                  </Animated.View>
                )}
              </ProfilePicture>
            </AppPressable>
          </Link>
        </View>
      </View>

      <Animated.View
        entering={FadeInLeft.duration(750)}
        style={[
          tw`flex flex-col gap-2 self-stretch pl-6`,
          { paddingRight: MIN_MINIMUM_EDGE },
          isWide && WIDE_CONTENT_STYLE,
        ]}>
        <AttendanceCount style={tw`mt-4`} />
      </Animated.View>

      <Animated.View
        entering={FadeInLeft.duration(750).delay(400)}
        style={tw`flex flex-col self-stretch`}>
        <SectionTitle
          loading={isFetchingProfile || isFetchingSubscriptions}
          style={[
            tw`mt-9 self-stretch pl-6`,
            isWide ? WIDE_CONTENT_STYLE : { paddingRight: insets.right || MIN_MINIMUM_EDGE },
          ]}
          title={t('home.profile.label')}>
          <FetchBadge
            errors={[
              {
                title: t('home.profile.onFetch.fail'),
                error: profileError,
                updatedAt: profileErrorUpdatedAt,
                onRetry: onRefresh,
              },
              {
                title: t('home.profile.subscription.onFetch.fail'),
                error: subscriptionsError,
                updatedAt: subscriptionsErrorUpdatedAt,
                onRetry: onRefresh,
              },
            ]}
            loading={isFetchingProfile || isFetchingSubscriptions}
          />
        </SectionTitle>

        <ScrollView
          contentContainerStyle={[
            tw`mt-4 flex flex-row items-stretch gap-4 overflow-visible`,
            isWide
              ? {
                  paddingLeft: (width - WIDE_CONTENT_MAX_WIDTH) / 2 + MIN_MINIMUM_EDGE,
                  paddingRight: (width - WIDE_CONTENT_MAX_WIDTH) / 2 + MIN_MINIMUM_EDGE,
                }
              : {
                  paddingLeft: insets.left || MIN_MINIMUM_EDGE,
                  paddingRight: insets.right || MIN_MINIMUM_EDGE,
                },
          ]}
          horizontal={true}
          scrollEventThrottle={16}
          showsHorizontalScrollIndicator={false}
          style={tw`w-full overflow-visible`}>
          {authStore.user?.onboarding?.date && (
            <AppPressable style={tw`flex flex-row items-stretch`} onPress={onboard}>
              <OnboardingCard
                date={dayjs(authStore.user.onboarding.date).toISOString()}
                glowing={isNil(settingsStore.hasReadOnboardingInstructionsAt)}
                style={tw`min-h-[9.5rem] min-w-32`}
              />
            </AppPressable>
          )}
          {isTodayBirthday && (
            <AppPressable
              style={tw`flex flex-row items-stretch`}
              onPress={() => birthdayBottomSheetRef.current?.open()}>
              <BirthdayCard style={tw`min-h-[9.5rem] min-w-32`} />
            </AppPressable>
          )}
          {((devices && !devices.length) || (profile && !profile.lastSeen)) && (
            <Link asChild href="/settings/devices">
              <AppPressable style={tw`flex flex-row items-stretch`}>
                <DevicesCard
                  count={devices?.length}
                  entering={FadeIn.duration(500)}
                  exiting={FadeOut.duration(500)}
                  pending={isPendingDevices}
                  style={tw`min-h-[9.5rem] min-w-32`}
                />
              </AppPressable>
            </Link>
          )}
          <AppPressable
            style={tw`flex flex-row items-stretch`}
            onPress={() => balanceBottomSheetRef.current?.open()}>
            <BalanceCard
              count={profile?.balance ?? 0}
              loading={(!authStore.user && authStore.isFetchingToken) || isLoadingProfile}
              style={tw`min-h-[9.5rem] min-w-32`}
              valid={profile && !isMemberBalanceInsufficient(profile)}
            />
          </AppPressable>
          <AppPressable
            style={tw`flex flex-row items-stretch`}
            onPress={() => subscriptionBottomSheetRef.current?.open()}>
            <SubscriptionCard
              loading={(!authStore.user && authStore.isFetchingToken) || isLoadingSubscriptions}
              style={tw`min-h-[9.5rem] min-w-32`}
              subscription={currentSubscription}
            />
          </AppPressable>
          {authStore.user?.id && (
            <Link
              asChild
              href={{
                pathname: '/analytics/attendance/[memberId]',
                params: {
                  memberId: authStore.user.id,
                  ...getRecentWindow(),
                  preset: DEFAULT_PRESET,
                },
              }}>
              <AppPressable style={tw`flex flex-row items-stretch`}>
                <AttendanceCard
                  memberId={authStore.user.id as string}
                  style={tw`min-h-[9.5rem] min-w-32`}
                />
              </AppPressable>
            </Link>
          )}
          <AppPressable
            style={tw`flex flex-row items-stretch`}
            onPress={() => membershipBottomSheetRef.current?.open()}>
            <MembershipCard
              active={profile?.activeUser}
              lastMembershipYear={profile?.lastMembership}
              loading={(!authStore.user && authStore.isFetchingToken) || isLoadingProfile}
              style={tw`min-h-[9.5rem] min-w-32`}
              valid={profile?.membershipOk}
            />
          </AppPressable>
        </ScrollView>
      </Animated.View>

      <SectionTitle
        count={upcomingEvents.length > 2 ? upcomingEvents.length : null}
        entering={FadeInRight.duration(750).delay(600)}
        loading={isFetchingCalendarEvents}
        style={[
          tw`mt-9 self-stretch pl-6`,
          { paddingRight: MIN_MINIMUM_EDGE },
          isWide && WIDE_CONTENT_STYLE,
        ]}
        title={t('home.calendar.label')}>
        <FetchBadge
          errors={[
            {
              title: t('home.calendar.onFetch.fail'),
              error: calendarEventsError,
              updatedAt: calendarEventsErrorUpdatedAt,
              onRetry: onRefresh,
            },
          ]}
          loading={isFetchingCalendarEvents}
        />

        <Link asChild href="/events">
          <AppText
            style={tw`ml-auto min-w-16 text-right text-base font-normal leading-5 text-amber-500`}>
            {t('home.calendar.browse')}
          </AppText>
        </Link>
      </SectionTitle>

      <Animated.View entering={FadeInRight.duration(750).delay(600)} style={tw`flex w-full`}>
        <ScrollView
          contentContainerStyle={tw.style(
            `flex h-56 min-w-full flex-row px-4 py-3`,
            isWide
              ? {
                  paddingLeft: (width - WIDE_CONTENT_MAX_WIDTH) / 2 + MIN_MINIMUM_EDGE,
                  paddingRight: (width - WIDE_CONTENT_MAX_WIDTH) / 2 + MIN_MINIMUM_EDGE,
                }
              : {
                  paddingLeft: insets.left || MIN_MINIMUM_EDGE,
                  paddingRight: insets.right || MIN_MINIMUM_EDGE,
                },
          )}
          decelerationRate="fast"
          horizontal={true}
          scrollEnabled={upcomingEvents.length > 0}
          scrollEventThrottle={16}
          showsHorizontalScrollIndicator={false}
          snapToAlignment="start"
          snapToOffsets={Array.from({ length: upcomingEvents.length }).map(
            (_, i) => 320 + i * (320 + MIN_MINIMUM_EDGE),
          )}
          style={tw`w-full overflow-visible`}>
          {isLoadingCalendarEvents ? (
            <Animated.View exiting={FadeOut.duration(500)}>
              <CalendarEventCard loading={isLoadingCalendarEvents} style={tw`w-80`} />
            </Animated.View>
          ) : upcomingEvents.length ? (
            upcomingEvents.map((event, index) => (
              <Animated.View
                entering={FadeIn.duration(300)}
                exiting={FadeOut.duration(300)}
                key={`calendar-event-card-${event.id}`}
                layout={LinearTransition}
                style={[index > 0 && tw`ml-4`]}>
                <Link asChild href={`/events/${event.id}`}>
                  <AppPressable style={tw`w-80`}>
                    <CalendarEventCard event={event}>
                      {dayjs().isBetween(event.start, event.end) && (
                        <Animated.View
                          entering={BounceIn.duration(1000).delay(300)}
                          exiting={BounceOut.duration(1000)}
                          style={tw`absolute -bottom-1.5 -right-1.5 z-10 flex size-7 items-center justify-center rounded-full bg-gray-100 dark:bg-black`}>
                          <View
                            style={tw`size-4 rounded-full bg-emerald-600 dark:bg-emerald-700`}
                          />
                        </Animated.View>
                      )}
                    </CalendarEventCard>
                  </AppPressable>
                </Link>
              </Animated.View>
            ))
          ) : (
            <HomeCalendarEmptyState
              events={upcomingEvents}
              lastFetch={calendarEventsUpdatedAt}
              style={[{ width: width - MIN_MINIMUM_EDGE * 2 }, isWide && WIDE_CONTENT_STYLE]}
            />
          )}
        </ScrollView>
      </Animated.View>

      <View style={[tw`mb-3 mt-9 flex w-full flex-col gap-4 px-4`, isWide && WIDE_CONTENT_STYLE]}>
        <SectionTitle
          entering={FadeInUp.duration(500).delay(600)}
          style={tw`mx-2`}
          title={t('home.services.label')}
        />

        <Animated.View
          entering={FadeInUp.duration(500).delay(750)}
          style={tw`flex flex-row items-stretch gap-4`}>
          <UnlockGateCard
            disabled={Boolean(
              authStore.user && !authStore.user.capabilities?.includes('UNLOCK_GATE'),
            )}
            style={tw`shrink grow basis-0`}
            onSuccessiveTaps={onSuccessiveTaps}
          />

          <OpenParkingCard
            disabled={Boolean(
              authStore.user && !authStore.user.capabilities?.includes('PARKING_ACCESS'),
            )}
            style={tw`shrink grow basis-0`}
            onSuccessiveTaps={onSuccessiveTaps}
          />
        </Animated.View>

        <Animated.View
          entering={FadeInUp.duration(500).delay(900)}
          style={tw`flex flex-col self-stretch`}>
          <Link
            asChild
            href={{
              pathname: '/on-premise',
              params: {
                ...(onPremiseLocation && {
                  location: onPremiseLocation,
                }),
              },
            }}>
            <OnPremiseCard
              location={
                onPremiseLocation
                  ? i18n.exists(`onPremise.location.${onPremiseLocation}`)
                    ? t(`onPremise.location.${onPremiseLocation}`)
                    : onPremiseLocation
                  : ''
              }
            />
          </Link>
        </Animated.View>

        {!authStore.user && !authStore.isFetchingToken && (
          <UnauthenticatedState
            entering={FadeInUp.duration(500).delay(1000)}
            exiting={FadeOutDown.duration(500).delay(1000)}
            style={tw`mx-4 mb-6 mt-12`}
          />
        )}
      </View>
    </HomeLayout>
  );
}
