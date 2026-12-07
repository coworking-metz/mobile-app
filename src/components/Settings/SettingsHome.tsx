import { useContentInsets } from '../Layout/ServiceLayout';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { BlurTargetView } from 'expo-blur';
import { Link, usePathname, useRouter } from 'expo-router';
import { compact } from 'lodash';
import React, { useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Platform,
  RefreshControl,
  StyleProp,
  TouchableNativeFeedback,
  View,
  ViewStyle,
  type LayoutChangeEvent,
  type ViewInstance,
} from 'react-native';
import Animated, {
  BounceIn,
  BounceOut,
  FadeInLeft,
  FadeInRight,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import tw, { useDeviceContext } from 'twrnc';
import { AppTopFader } from '@/components/AppFader';
import AppIcon from '@/components/AppIcon';
import AppIconButton from '@/components/AppIconButton';
import AppText from '@/components/AppText';
import AppTextLink from '@/components/AppTextLink';
import FetchBadge from '@/components/FetchBadge';
import ProfilePicture from '@/components/Home/ProfilePicture';
import NativeHeader, {
  StandaloneHeaderContext,
  ScrollEdge,
  useTopBarHeight,
} from '@/components/Layout/NativeHeader';
import SectionTitle from '@/components/Layout/SectionTitle';
import ServiceRow from '@/components/Layout/ServiceRow';
import ServiceRowLink from '@/components/Layout/ServiceRowLink';
import LoadingProgressBar from '@/components/LoadingProgressBar';
import PresenceGraph, { MEMBER_MINIMUM_SQUARES } from '@/components/Settings/PresenceGraph';
import ThemePicker from '@/components/Settings/ThemePicker';
import { useAppAuth } from '@/context/auth';
import { useAppContact } from '@/context/contact';
import { useAppI18n } from '@/context/i18n';
import { useAppOnboarding } from '@/context/onboarding';
import { useAppPresence } from '@/context/presence';
import { useAppReview } from '@/context/review';
import { useAppSocials } from '@/context/socials';
import { useAppTheme } from '@/context/theme';
import { useAppUnlockGateOptions } from '@/context/unlock-gate-duration';
import { useAppUpcomingEvents } from '@/context/upcoming-events';
import { HapticFeedbackType, vibrate } from '@/helpers/haptics';
import useAppScreen from '@/helpers/screen';
import { SYSTEM_LANGUAGE, formatDuration, getLanguageLabel } from '@/i18n';
import { getHelloActivity, getMemberActivity, getMemberProfile } from '@/services/api/members';
import { WORDPRESS_BASE_URL } from '@/services/environment';
import { membersQueryKeys } from '@/services/query';
import useAuthStore from '@/stores/auth';
import useSettingsStore, { SYSTEM_OPTION } from '@/stores/settings';

const PICTURE_SIZE = 96;

const Settings = ({ style, from }: { from?: string; style?: StyleProp<ViewStyle> }) => {
  useDeviceContext(tw);
  const { login } = useAppAuth();
  const contact = useAppContact();
  const onboard = useAppOnboarding();
  const { selectLanguage } = useAppI18n();
  const { selectTheme } = useAppTheme();
  const { socialise } = useAppSocials();
  const { selectUpcomingEventsPeriod } = useAppUpcomingEvents();
  const { selectUnlockGateOptions } = useAppUnlockGateOptions();
  const { selectedActivity, selectActivity } = useAppPresence();
  const { isWide } = useAppScreen();
  const insets = useSafeAreaInsets();
  const contentInsets = useContentInsets(from, 12);
  const presenceGraphInsets = useContentInsets(from, 24);
  const { t } = useTranslation();
  const router = useRouter();
  // iOS native header, except when wide (master column, outside the Stack)
  const hasStandaloneHeader = useContext(StandaloneHeaderContext);
  const withNativeHeader = Platform.OS === 'ios' && (!isWide || hasStandaloneHeader);
  const topBarHeight = useTopBarHeight(withNativeHeader);
  const onBack = () =>
    from ? router.dismissTo(from) : router.canGoBack() ? router.back() : router.replace('/');
  const authStore = useAuthStore();
  const review = useAppReview();
  const chosenLanguage = useSettingsStore((state) => state.language);
  const upcomingEventsPeriod = useSettingsStore((state) => state.upcomingEventsPeriod);
  const unlockGateDurationInMs = useSettingsStore((state) => state.unlockGateDurationInMs);
  const verticalScrollProgress = useSharedValue(0);
  const pathname = usePathname();
  const blurTargetRef = useRef<ViewInstance | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // wide: swap the detail pane instead of stacking top-level screens
  const replaceDetail = isWide && pathname !== '/settings';

  const upcomingEventsPeriodValue = useMemo(() => {
    if (upcomingEventsPeriod.unit === 'day' && upcomingEventsPeriod.count === 1) {
      const [firstWord] = dayjs().calendar().split(' ');
      if (firstWord) return firstWord;
    }

    return [
      upcomingEventsPeriod.count,
      t(`settings.home.upcomingEventsPeriod.options.${upcomingEventsPeriod.unit}`, {
        count: upcomingEventsPeriod.count,
      }),
    ].join(' ');
  }, [upcomingEventsPeriod.count, upcomingEventsPeriod.unit, t]);

  const {
    isPending: isPendingActivity,
    isFetching: isFetchingActivity,
    data: activity,
    error: activityError,
    errorUpdatedAt: activityErrorUpdatedAt,
    refetch: refetchActivity,
  } = useQuery({
    queryKey: authStore.user?.id
      ? membersQueryKeys.activityById(authStore.user.id)
      : [`hello-activity`],
    queryFn: () => {
      if (authStore.user?.id) {
        return getMemberActivity(authStore.user.id);
      }
      return getHelloActivity();
    },
    refetchOnMount: false,
  });

  const {
    isFetching: isFetchingProfile,
    data: profile,
    error: profileError,
    errorUpdatedAt: profileErrorUpdatedAt,
    refetch: refetchProfile,
    isEnabled: isProfileEnabled,
  } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.profileById(authStore.user.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberProfile(userId);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    refetchOnMount: false,
    enabled: !!authStore.user?.id,
  });

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    Promise.all(compact([refetchActivity(), isProfileEnabled && refetchProfile()])).finally(() => {
      setRefreshing(false);
    });
  }, [refetchActivity, refetchProfile, isProfileEnabled]);

  const [headerHeight, setHeaderHeight] = useState(0);
  /* this is a hell of a hack */
  const [footerHeight, setFooterHeight] = useState(0);
  const [footerWidth, setFooterWidth] = useState(0);

  const onVerticalScroll = useAnimatedScrollHandler({
    onScroll: ({ contentOffset }) => {
      verticalScrollProgress.value = contentOffset.y;
    },
  });

  const headerStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      verticalScrollProgress.value,
      [-1, 0, headerHeight, headerHeight],
      [1, 1, 0, 0],
    );
    const scale = interpolate(
      verticalScrollProgress.value,
      [-1, 0, headerHeight, headerHeight],
      [1, 1, 0.9],
    );

    return {
      opacity,
      transform: [{ scale }],
    };
  }, [verticalScrollProgress, headerHeight]);

  const headerTouchableStyle = useAnimatedStyle(() => {
    const pointerEvents = interpolate(
      verticalScrollProgress.value,
      [-1, 0, (headerHeight - PICTURE_SIZE) / 2, (headerHeight - PICTURE_SIZE) / 2],
      [1, 1, 0, 0],
    );

    return {
      pointerEvents: pointerEvents > 0 ? 'auto' : 'none',
    };
  }, [verticalScrollProgress, headerHeight]);

  // https://github.com/facebook/react-native/issues/54183#issuecomment-3467125323
  const [progressViewOffset, setProgressViewOffset] = useState(0);
  useEffect(() => {
    const timeout = setTimeout(() => {
      setProgressViewOffset(20 + headerHeight + insets.top);
    }, 300);

    return () => clearTimeout(timeout);
  }, [headerHeight, insets.top]);

  const onDateSelect = useCallback(
    (selectedDate: string) => {
      const activityFound = activity?.find(({ date }) => selectedDate === date);
      if (activityFound) {
        vibrate(HapticFeedbackType.Light);
        selectActivity(activityFound);
      }
    },
    [selectActivity, activity],
  );

  return (
    <View style={[tw`relative flex-1 bg-gray-100 dark:bg-black`, style]}>
      <BlurTargetView ref={blurTargetRef} style={tw`flex-1`}>
        <View
          style={[
            tw`absolute flex w-full flex-col items-stretch`,
            {
              top: topBarHeight,
              bottom: insets.bottom,
            },
            !isWide && {
              left: insets.left,
              right: insets.right,
            },
          ]}>
          <Animated.View
            style={[tw`w-full shrink-0 grow-0`, headerStyle]}
            onLayout={({ nativeEvent }: LayoutChangeEvent) => {
              setHeaderHeight(nativeEvent.layout.height);
            }}>
            <View
              style={[
                tw`flex flex-col items-start gap-4 px-4 pb-6`,
                !hasStandaloneHeader && contentInsets,
              ]}>
              <ProfilePicture
                initialsStyle={tw`pt-2 text-4xl`}
                name={authStore.user?.name}
                pending={!authStore.user && authStore.isFetchingToken}
                pictureStyle={tw`rounded-3xl`}
                style={{ width: PICTURE_SIZE, height: PICTURE_SIZE }}
                url={authStore.user?.picture}>
                {profile?.attending && (
                  <Animated.View
                    entering={BounceIn.duration(1000).delay(300)}
                    exiting={BounceOut.duration(1000)}
                    style={tw`absolute -bottom-0.5 -right-0.5 z-20 flex size-5 items-center justify-center rounded-full bg-gray-100 dark:bg-black`}>
                    <View style={tw`size-3 rounded-full bg-emerald-600 dark:bg-emerald-700`} />
                  </Animated.View>
                )}
              </ProfilePicture>
              <View style={tw`flex w-full flex-row justify-between`}>
                <View style={tw`ml-2 flex shrink grow basis-0 flex-col`}>
                  <AppText
                    entering={FadeInLeft.duration(500)}
                    style={tw`text-left text-4xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
                    {authStore.user ? authStore.user.name : t('account.title')}
                  </AppText>
                  <AppText
                    ellipsizeMode="middle"
                    entering={FadeInLeft.duration(500).delay(150)}
                    numberOfLines={!authStore.user ? 2 : 1}
                    style={tw`text-left text-xl font-normal text-slate-500 dark:text-neutral-500`}>
                    {authStore.user ? authStore.user.email : t('auth.login.headline')}
                  </AppText>

                  {authStore.user?.roles.length ? (
                    <Animated.View
                      entering={FadeInLeft.duration(500).delay(300)}
                      style={tw`mt-2 flex flex-row flex-wrap gap-2`}>
                      {authStore.user?.roles.map((role) => (
                        <AppText
                          key={`role-${role}`}
                          style={tw`flex items-center overflow-hidden rounded-md bg-amber-200/50 px-2.5 py-0.5 text-sm font-medium text-amber-800 dark:bg-orange-50/10 dark:text-yellow-700`}>
                          {t(`settings.roles.value.${role}`)}
                        </AppText>
                      ))}
                    </Animated.View>
                  ) : null}
                </View>

                <AppIcon
                  color={tw.prefixMatch('dark') ? tw.color('stone-400') : tw.color('gray-700')}
                  icon="chevron-right"
                  size={32}
                  style={tw`my-auto shrink-0`}
                />
              </View>
            </View>
          </Animated.View>

          {/* this is the footer below the scrollview */}
          <View
            style={tw`mt-auto flex grow-0 flex-col gap-1 self-center px-3 py-6`}
            onLayout={({ nativeEvent }: LayoutChangeEvent) => {
              setFooterHeight(nativeEvent.layout.height);
              setFooterWidth(nativeEvent.layout.width);
            }}>
            <Trans
              components={[
                <AppTextLink
                  href={`/settings/about`}
                  key="about-link"
                  style={tw`text-amber-500`}
                />,
              ]}
              defaults={t('footer.copyright', { year: dayjs().year() })}
              parent={AppText}
              style={tw`text-center font-normal text-slate-500 dark:text-neutral-500`}
            />
          </View>
        </View>

        <ScrollEdge style={tw`z-10 flex-1`}>
          <Animated.ScrollView
            contentContainerStyle={[
              tw`relative flex grow flex-col`,
              {
                paddingTop: topBarHeight + PICTURE_SIZE,
                paddingBottom: insets.bottom,
              },
            ]}
            horizontal={false}
            refreshControl={
              <RefreshControl
                progressViewOffset={progressViewOffset}
                refreshing={refreshing}
                onRefresh={onRefresh}
              />
            }
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            style={tw`z-10 flex-1 shrink grow`}
            onScroll={onVerticalScroll}>
            {
              /* transparent view to fake a touch on the header link, should mimic as much as possible the header */
              <TouchableNativeFeedback
                onPress={() =>
                  authStore.user
                    ? replaceDetail
                      ? router.replace('/settings/account')
                      : router.push('/settings/account')
                    : login?.()
                }>
                <Animated.View
                  style={[
                    tw`w-full self-center`,
                    { height: headerHeight - PICTURE_SIZE },
                    headerTouchableStyle,
                  ]}
                />
              </TouchableNativeFeedback>
            }

            <View
              style={[
                // edge to edge: only the header above follows the insets
                tw`relative flex w-full flex-col bg-gray-50 py-6 dark:bg-zinc-900`,
              ]}>
              {(isFetchingActivity || isFetchingProfile) && (
                <LoadingProgressBar style={tw`absolute inset-x-0 top-0`} />
              )}
              <SectionTitle
                loading={isFetchingActivity || isFetchingProfile}
                style={[tw`px-6`, presenceGraphInsets]}
                title={t('settings.profile.presence.title')}>
                <FetchBadge
                  errors={[
                    {
                      title: t('settings.profile.presence.onFetch.fail'),
                      error: activityError,
                      updatedAt: activityErrorUpdatedAt,
                      onRetry: refetchActivity,
                    },
                    {
                      title: t('home.profile.onFetch.fail'),
                      error: profileError,
                      updatedAt: profileErrorUpdatedAt,
                      onRetry: refetchProfile,
                    },
                  ]}
                  loading={isFetchingActivity || isFetchingProfile}
                />

                {profile?.balance && profile.balance < 0 ? (
                  <Animated.View
                    entering={FadeInRight.duration(600).delay(500)}
                    style={tw`ml-auto flex flex-row items-center justify-end gap-1.5`}>
                    <View style={tw`size-2.5 rounded-full bg-red-600 dark:bg-red-700`} />
                    <AppText
                      numberOfLines={1}
                      style={tw`text-sm font-normal text-slate-500 dark:text-neutral-500`}>
                      {t('settings.profile.presence.selected.coverage.value.ticket', {
                        count: Math.abs(profile.balance),
                        suffix: t(`settings.profile.presence.selected.debt.unit.ticket`, {
                          count: Math.abs(profile.balance),
                        }),
                      })}
                    </AppText>
                  </Animated.View>
                ) : null}
              </SectionTitle>

              <PresenceGraph
                activity={activity}
                activityCount={profile?.totalActivity}
                contentStyle={presenceGraphInsets}
                minimumSquares={!!authStore.user?.id ? MEMBER_MINIMUM_SQUARES : 144}
                pending={isPendingActivity}
                selectedDate={selectedActivity?.date}
                style={tw`grow-0`}
                withDescription={!!profile}
                onDateSelect={onDateSelect}
              />

              <View style={[tw`px-3`, contentInsets]}>
                <SectionTitle style={tw`mx-3 mt-6`} title={t('settings.title')} />
                <ServiceRow
                  withBottomDivider
                  label={t('settings.language.label')}
                  prefixIcon="translate"
                  style={tw`px-3`}
                  onPress={selectLanguage}>
                  <AppText style={tw`text-right text-base font-normal text-amber-500`}>
                    {getLanguageLabel(
                      !chosenLanguage || chosenLanguage === SYSTEM_OPTION
                        ? SYSTEM_LANGUAGE
                        : chosenLanguage,
                    )}
                  </AppText>
                </ServiceRow>
                <ThemePicker withBottomDivider style={tw`px-3`} onPress={selectTheme} />
                <ServiceRow
                  withBottomDivider
                  description={t('settings.home.upcomingEventsPeriod.hint')}
                  label={t('settings.home.upcomingEventsPeriod.label')}
                  prefixIcon="calendar-blank-multiple"
                  style={tw`px-3`}
                  onPress={selectUpcomingEventsPeriod}>
                  <AppText style={tw`text-right text-base font-normal text-amber-500`}>
                    {upcomingEventsPeriodValue}
                  </AppText>
                </ServiceRow>

                {authStore.user?.id && (
                  <>
                    <ServiceRow
                      withBottomDivider
                      description={t('settings.home.unlockGateOptions.hint')}
                      label={t('settings.home.unlockGateOptions.label')}
                      prefixIcon="timer-lock-open-outline"
                      style={tw`px-3`}
                      onPress={selectUnlockGateOptions}>
                      <AppText style={tw`text-right text-base font-normal text-amber-500`}>
                        {unlockGateDurationInMs ? formatDuration(unlockGateDurationInMs) : null}
                      </AppText>
                    </ServiceRow>
                    <Link asChild href="/settings/devices" replace={replaceDetail}>
                      <ServiceRow
                        withBottomDivider
                        label={t('devices.title')}
                        prefixIcon="devices"
                        selected={isWide && pathname.startsWith('/settings/devices')}
                        style={tw`px-3`}
                        suffixIcon="chevron-right"
                      />
                    </Link>
                    <Link
                      asChild
                      href={{
                        pathname: '/analytics/[memberId]/chart',
                        params: { memberId: authStore.user.id },
                      }}>
                      <ServiceRow
                        withBottomDivider
                        label={t('analytics.title')}
                        prefixIcon="chart-bar"
                        style={tw`px-3`}
                        suffixIcon="chevron-right"
                      />
                    </Link>
                  </>
                )}
                <Link asChild href="/settings/privacy" replace={replaceDetail}>
                  <ServiceRow
                    withBottomDivider
                    label={t('privacy.title')}
                    prefixIcon="shield-account-variant-outline"
                    selected={isWide && pathname.startsWith('/settings/privacy')}
                    style={tw`px-3`}
                    suffixIcon="chevron-right"
                  />
                </Link>
                <Link asChild href="/settings/advanced" replace={replaceDetail}>
                  <ServiceRow
                    label={t('advanced.title')}
                    prefixIcon="cog-outline"
                    selected={isWide && pathname === '/settings/advanced'}
                    style={tw`px-3`}
                    suffixIcon="chevron-right"
                  />
                </Link>

                <SectionTitle style={tw`mx-3 mt-6`} title={t('settings.resources.title')} />
                {authStore.user && (
                  <>
                    <ServiceRowLink
                      withBottomDivider
                      href={`${WORDPRESS_BASE_URL}/la-boutique/`}
                      label={t('settings.store.label')}
                      prefixIcon="cart-outline"
                      style={tw`px-3`}
                    />

                    <ServiceRow
                      withBottomDivider
                      label={t('settings.onboarding.label')}
                      prefixIcon="handshake-outline"
                      selected={isWide && pathname === '/onboarding'}
                      style={tw`px-3`}
                      suffixIcon="chevron-right"
                      onPress={onboard}
                    />
                  </>
                )}
                <ServiceRow
                  withBottomDivider
                  label={t('settings.socials.label')}
                  prefixIcon="heart-outline"
                  style={tw`px-3`}
                  suffixIcon="chevron-right"
                  onPress={socialise}
                />
                <ServiceRow
                  withBottomDivider
                  label={t('settings.contact.title')}
                  prefixIcon="chat-question-outline"
                  style={tw`px-3`}
                  suffixIcon="chevron-right"
                  onPress={contact}
                />
                <ServiceRow
                  withBottomDivider
                  label={t('settings.review.label')}
                  prefixIcon="star-outline"
                  style={tw`px-3`}
                  suffixIcon="chevron-right"
                  onPress={review}
                />
                <Link asChild href="/introduction">
                  <ServiceRow
                    label={t('settings.introduction.label')}
                    prefix={<View style={tw`min-h-10 w-6 shrink-0`} />}
                    selected={isWide && pathname === '/introduction'}
                    style={tw`px-3`}
                    suffixIcon="chevron-right"
                  />
                </Link>
              </View>
            </View>

            {/* transparent view to fake a touch on the footer link, should mimic as much as possible the footer */}
            <Link asChild href="/settings/about" replace={replaceDetail}>
              <TouchableNativeFeedback>
                <View
                  style={[tw`mt-auto self-center`, { height: footerHeight, width: footerWidth }]}
                />
              </TouchableNativeFeedback>
            </Link>
          </Animated.ScrollView>
        </ScrollEdge>
      </BlurTargetView>

      {withNativeHeader ? (
        <>
          <AppTopFader style={tw`absolute inset-x-0 top-0`} />
          {!hasStandaloneHeader && <NativeHeader title={t('settings.title')} onBack={onBack} />}
        </>
      ) : (
        <Animated.View
          style={[
            tw`absolute inset-x-0 top-0 z-10 flex flex-row pb-2`,
            {
              paddingTop: insets.top,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}>
          <AppTopFader style={tw`absolute inset-x-0 top-0`} />

          <AppIconButton
            blurTarget={blurTargetRef}
            icon="arrow-left"
            radius={25}
            style={tw`ml-4`}
            onPress={onBack}
          />
        </Animated.View>
      )}
    </View>
  );
};

export default Settings;
