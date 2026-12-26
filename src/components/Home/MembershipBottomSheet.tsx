import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { Link } from 'expo-router';
import React, { forwardRef, ForwardRefRenderFunction, useEffect, useMemo, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { View } from 'react-native';
import tw from 'twrnc';
import MembershipFormAnimation from '@/components/Animations/MembershipFormAnimation';
import AppAlert from '@/components/AppAlert';
import AppBottomSheet, {
  AppBottomSheetProps,
  AppBottomSheetRef,
} from '@/components/AppBottomSheet';
import AppRoundedButton from '@/components/AppRoundedButton';
import AppText from '@/components/AppText';
import ErrorChip from '@/components/ErrorChip';
import ServiceRow from '@/components/Layout/ServiceRow';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import useAppState from '@/helpers/app-state';
import { theme } from '@/helpers/colors';

import { isSilentError } from '@/helpers/error';
import { getMemberMemberships, getMemberProfile } from '@/services/api/members';
import { WORDPRESS_BASE_URL } from '@/services/environment';
import { membersQueryKeys } from '@/services/query';
import useAuthStore from '@/stores/auth';

const MembershipBottomSheet: ForwardRefRenderFunction<AppBottomSheetRef, AppBottomSheetProps> = (
  { style, onClose },
  forwardedRef,
) => {
  const { t } = useTranslation();
  const authStore = useAuthStore();
  const hasNavigatedToShop = useRef(false);
  const activeSince = useAppState();

  const {
    isPending: isPendingProfile,
    data: profile,
    refetch: refetchProfile,
    error: profileError,
    isEnabled: isProfileQueryEnabled,
  } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.profileById(authStore.user?.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberProfile(userId as string);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    enabled: !!authStore.user?.id,
  });

  const { data: memberships } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.membershipsById(authStore.user?.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberMemberships(userId as string);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    enabled: !!authStore.user?.id,
  });

  const firstMembership = useMemo(() => {
    const [first] = [...(memberships ?? [])].sort((a, b) =>
      dayjs(a.membershipStart).diff(dayjs(b.membershipStart)),
    );
    return first ?? null;
  }, [memberships, profile?.lastMembership]);

  useEffect(() => {
    if (isProfileQueryEnabled && profile?.membershipOk === false && hasNavigatedToShop.current) {
      hasNavigatedToShop.current = false;
      refetchProfile();
    }
  }, [activeSince]);

  return (
    <AppBottomSheet ref={forwardedRef} style={[tw`px-3 py-6`, style]} onClose={onClose}>
      <View style={tw`mx-3 flex h-40 items-center justify-center overflow-visible`}>
        <MembershipFormAnimation
          active={profile?.activeUser && profile?.membershipOk}
          style={tw`h-56 w-full`}
          valid={profile?.membershipOk}
        />
      </View>
      <AppText
        style={tw`mx-3 mt-4 text-center text-xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {t('home.profile.membership.title')}
      </AppText>
      <AppText
        style={tw`mx-3 mt-4 text-left text-base font-normal text-slate-500 dark:text-neutral-500`}>
        {t('home.profile.membership.description')}
      </AppText>

      <ServiceRow
        withBottomDivider
        label={t('home.profile.membership.status.label')}
        style={tw`px-3`}
        {...(firstMembership &&
          dayjs(firstMembership.membershipStart).year() !== profile?.lastMembership && {
            description: t('home.profile.membership.since', {
              year: dayjs(firstMembership.membershipStart).year(),
            }),
          })}>
        {isProfileQueryEnabled && isPendingProfile ? (
          <LoadingSkeleton height={24} width={128} />
        ) : (
          <Trans
            components={[
              <AppText
                key="emphasis"
                numberOfLines={1}
                style={tw`font-semibold text-slate-900 dark:text-gray-200`}
              />,
            ]}
            defaults={
              profile?.membershipOk
                ? t('home.profile.membership.status.valid', { year: profile.lastMembership })
                : profile?.lastMembership
                  ? t('home.profile.membership.status.invalid', { year: profile.lastMembership })
                  : t('home.profile.membership.status.none')
            }
            numberOfLines={1}
            parent={AppText}
            style={tw`text-right text-base font-normal text-slate-500 dark:text-neutral-500`}
          />
        )}
      </ServiceRow>

      <Link
        asChild
        disabled={!authStore.user?.id}
        href={{
          pathname: '/analytics/attendance/[memberId]',
          params: { memberId: authStore.user?.id ?? '', preset: '6M' },
        }}
        onPress={() => void TrueSheet.dismissAll()}>
        <ServiceRow
          withBottomDivider
          description={t('home.profile.membership.activity.description')}
          label={t('home.profile.membership.activity.label')}
          style={tw`px-3`}>
          {isProfileQueryEnabled && isPendingProfile ? (
            <LoadingSkeleton height={24} width={128} />
          ) : (
            <Trans
              components={[<AppText key="emphasis" numberOfLines={1} style={tw`font-semibold`} />]}
              defaults={t('home.profile.membership.activity.days', {
                count: profile?.activity ?? 0,
              })}
              numberOfLines={1}
              parent={AppText}
              style={tw`text-right text-base font-normal text-amber-500`}
            />
          )}
        </ServiceRow>
      </Link>

      <ServiceRow label={t('home.profile.membership.grade.label')} style={tw`px-3`}>
        {isProfileQueryEnabled && isPendingProfile ? (
          <LoadingSkeleton height={24} width={128} />
        ) : (
          <AppText
            style={tw`text-right text-base font-normal text-slate-500 dark:text-neutral-500`}>
            {profile?.activeUser && profile?.membershipOk
              ? t('home.profile.membership.grade.active.label')
              : profile?.membershipOk
                ? t('home.profile.membership.grade.standard.label')
                : t('home.profile.membership.grade.none.label')}
          </AppText>
        )}
      </ServiceRow>

      {profileError && !isSilentError(profileError) ? (
        <ErrorChip
          error={profileError}
          label={t('home.profile.onFetch.fail')}
          style={tw`mx-3 mb-4 mt-1 self-start`}
          onRetry={refetchProfile}
        />
      ) : null}

      {profile?.membershipOk ? (
        <AppAlert
          description={
            profile?.activeUser
              ? t('home.profile.membership.grade.active.description')
              : t('home.profile.membership.grade.standard.description')
          }
          icon="star-circle-outline"
          iconColor={
            profile?.activeUser
              ? theme.meatBrown
              : tw.prefixMatch('dark')
                ? tw.color('gray-400')
                : tw.color('gray-700')
          }
          style={tw`mx-3`}
        />
      ) : profile?.membershipOk === false ? (
        <>
          <AppAlert
            description={t('home.profile.membership.required')}
            style={tw`mx-3`}
            type="warning"
          />

          <View style={tw`mx-3 mt-5`}>
            <Link
              asChild
              href={`${WORDPRESS_BASE_URL}/boutique/carte-adherent/`}
              onPress={() => {
                hasNavigatedToShop.current = true;
              }}>
              <AppRoundedButton
                label={
                  profile?.lastMembership
                    ? t('home.profile.membership.renew', { year: dayjs().year() })
                    : t('home.profile.membership.get', { year: dayjs().year() })
                }
                style={tw`w-full max-w-sm self-center`}
                suffixIcon="open-in-new"
              />
            </Link>
          </View>
        </>
      ) : null}
    </AppBottomSheet>
  );
};

export default forwardRef(MembershipBottomSheet);
