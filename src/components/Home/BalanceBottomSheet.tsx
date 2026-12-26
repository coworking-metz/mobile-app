import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { isNil } from 'lodash';
import React, { forwardRef, ForwardRefRenderFunction, useEffect, useMemo, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { View } from 'react-native';
import tw from 'twrnc';
import CouponsAnimation from '@/components/Animations/CouponsAnimation';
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
import { isSilentError } from '@/helpers/error';
import {
  ApiMemberProfile,
  getMemberProfile,
  getMemberTickets,
  isMemberBalanceInsufficient,
} from '@/services/api/members';
import { WORDPRESS_BASE_URL } from '@/services/environment';
import { membersQueryKeys } from '@/services/query';
import useAuthStore from '@/stores/auth';

const BalanceBottomSheet: ForwardRefRenderFunction<AppBottomSheetRef, AppBottomSheetProps> = (
  { style, onClose },
  forwardedRef,
) => {
  const { t } = useTranslation();
  const authStore = useAuthStore();
  const queryClient = useQueryClient();
  const hasNavigatedToShop = useRef(false);
  const activeSince = useAppState();
  const memberId = useMemo(() => authStore.user?.id, [authStore.user?.id]);

  const {
    isPending: isPendingProfile,
    data: memberProfile,
    refetch: refetchProfile,
    isEnabled: isProfileQueryEnabled,
  } = useQuery<ApiMemberProfile>({
    queryKey: memberId ? membersQueryKeys.profileById(memberId) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberProfile(userId as string);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    enabled: !!memberId,
  });

  const {
    data: ticketsOrders,
    isFetching: isFetchingTicketsOrders,
    error: ticketsOrdersError,
    refetch: refetchTicketsOrders,
  } = useQuery({
    queryKey: memberId ? membersQueryKeys.ticketsById(memberId) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberTickets(userId);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    refetchOnMount: false,
    enabled: !!memberId,
  });

  useEffect(() => {
    if (memberId && hasNavigatedToShop.current) {
      hasNavigatedToShop.current = false;
      queryClient.invalidateQueries({ queryKey: membersQueryKeys.byId(memberId) });
    }
  }, [memberId, activeSince]);

  const orderedCount = useMemo(() => {
    return ticketsOrders?.reduce((acc, order) => acc + order.count, 0) ?? null;
  }, [ticketsOrders]);

  const consumedCount = useMemo(() => {
    return !isNil(orderedCount) ? Math.abs(orderedCount - (memberProfile?.balance ?? 0)) : null;
  }, [orderedCount, memberProfile?.balance]);

  return (
    <AppBottomSheet ref={forwardedRef} style={[tw`p-6`, style]} onClose={onClose}>
      <View style={tw`flex h-40 items-center justify-center overflow-visible`}>
        <CouponsAnimation style={tw`h-56 w-full`} />
      </View>
      <AppText
        accessibilityLabel={t('home.profile.tickets.title')}
        accessible={true}
        style={tw`mt-4 text-center text-xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {t('home.profile.tickets.title')}
      </AppText>
      <AppText
        style={tw`mt-4 w-full text-left text-base font-normal text-slate-500 dark:text-neutral-500`}>
        {t('home.profile.tickets.description')}
      </AppText>

      <View style={tw`my-2 w-full`}>
        <ServiceRow
          withBottomDivider
          label={t('home.profile.tickets.orders.label', { count: ticketsOrders?.length ?? 0 })}
          style={tw`w-full px-0`}>
          {isFetchingTicketsOrders ? (
            <LoadingSkeleton height={24} width={96} />
          ) : (
            <Trans
              components={[
                <AppText
                  key="emphasis"
                  numberOfLines={1}
                  style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                />,
              ]}
              defaults={t('home.profile.tickets.orders.count', { count: orderedCount ?? 0 })}
              numberOfLines={1}
              parent={AppText}
              style={tw`text-right text-base font-normal text-slate-500 dark:text-neutral-500`}
            />
          )}
        </ServiceRow>
        <ServiceRow
          withBottomDivider
          description={t('home.profile.tickets.consumed.description')}
          label={t('home.profile.tickets.consumed.label')}
          style={tw`w-full px-0`}>
          {isFetchingTicketsOrders ? (
            <LoadingSkeleton height={24} width={96} />
          ) : (
            <Trans
              components={[
                <AppText
                  key="emphasis"
                  numberOfLines={1}
                  style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                />,
              ]}
              defaults={t('home.profile.tickets.consumed.count', { count: consumedCount ?? 0 })}
              numberOfLines={1}
              parent={AppText}
              style={tw`text-right text-base font-normal text-slate-500 dark:text-neutral-500`}
            />
          )}
        </ServiceRow>
        <ServiceRow
          label={t('home.profile.tickets.balance.label')}
          style={tw`w-full px-0`}
          withBottomDivider={!isNil(memberProfile?.balance) && memberProfile.balance < 0}>
          {isProfileQueryEnabled && isPendingProfile ? (
            <LoadingSkeleton height={24} width={96} />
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
                isNil(memberProfile?.balance)
                  ? t('home.profile.tickets.none')
                  : memberProfile?.balance < 0
                    ? t('home.profile.tickets.available', { count: 0 })
                    : t('home.profile.tickets.available', { count: memberProfile.balance })
              }
              numberOfLines={1}
              parent={AppText}
              style={tw`text-right text-base font-normal text-slate-500 dark:text-neutral-500`}
            />
          )}
        </ServiceRow>
        {!isNil(memberProfile?.balance) && memberProfile.balance < 0 && (
          <ServiceRow
            description={t('home.profile.tickets.debt.description')}
            label={t('home.profile.tickets.debt.label')}
            style={tw`w-full px-0`}>
            {isProfileQueryEnabled && isPendingProfile ? (
              <LoadingSkeleton height={24} width={96} />
            ) : (
              <Trans
                components={[
                  <AppText
                    key="emphasis"
                    numberOfLines={1}
                    style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                  />,
                ]}
                defaults={t('home.profile.tickets.depleted', { count: -memberProfile.balance })}
                numberOfLines={1}
                parent={AppText}
                style={tw`text-right text-base font-normal text-slate-500 dark:text-neutral-500`}
              />
            )}
          </ServiceRow>
        )}
      </View>
      {ticketsOrdersError && !isSilentError(ticketsOrdersError) ? (
        <ErrorChip
          error={ticketsOrdersError}
          label={t('home.profile.tickets.onFetch.fail')}
          style={tw`mb-4 mt-1 self-start`}
          onRetry={() => {
            refetchTicketsOrders();
            refetchProfile();
          }}
        />
      ) : null}
      {memberProfile && isMemberBalanceInsufficient(memberProfile) && (
        <AppAlert
          description={t('home.profile.tickets.balance.onDepleted', {
            count: Math.abs(memberProfile.balance),
          })}
          style={tw`mb-3`}
          type="critical"
        />
      )}

      {authStore.user && (
        <Link
          asChild
          href={`${WORDPRESS_BASE_URL}/boutique/carnet-10-journees/`}
          style={tw`mt-2`}
          onPress={() => {
            hasNavigatedToShop.current = true;
          }}>
          <AppRoundedButton
            label={t('home.profile.tickets.add')}
            style={tw`w-full max-w-sm self-center`}
            suffixIcon="open-in-new"
          />
        </Link>
      )}
    </AppBottomSheet>
  );
};

export default forwardRef(BalanceBottomSheet);
