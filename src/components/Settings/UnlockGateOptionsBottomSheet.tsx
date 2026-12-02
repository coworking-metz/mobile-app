import { useQuery } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import React, {
  forwardRef,
  ForwardRefRenderFunction,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { View } from 'react-native';
import tw from 'twrnc';
import GateApproachAnimation from '@/components/Animations/GateApproachAnimation';
import AppAlert from '@/components/AppAlert';
import AppBottomSheet, {
  AppBottomSheetRef,
  type AppBottomSheetProps,
} from '@/components/AppBottomSheet';
import AppSegmentedControl from '@/components/AppSegmentedControl';
import AppSwitch from '@/components/AppSwitch';
import AppText from '@/components/AppText';
import AppTextField from '@/components/AppTextField';
import AppTextLink from '@/components/AppTextLink';
import CommutingModeSegmentedControl from '@/components/CommutingModeSegmentedControl';
import Divider from '@/components/Divider';
import DurationGauge from '@/components/DurationGauge';
import FetchBadge from '@/components/FetchBadge';
import SectionTitle from '@/components/Layout/SectionTitle';
import ServiceRow from '@/components/Layout/ServiceRow';
import LoadingProgressBar from '@/components/LoadingProgressBar';
import { useAppPermissions } from '@/context/permissions';
import useAppState from '@/helpers/app-state';
import { requestBluetoothPermission } from '@/helpers/label-printer';
import { formatDuration } from '@/i18n';
import { getUnlockSteelGateOptions } from '@/services/api/services';
import { isBeaconMonitoringAvailable, requestBeaconLocationPermission } from '@/services/beacon';
import { IS_DEV } from '@/services/environment';
import { onPremiseQueryKeys } from '@/services/query';
import useSettingsStore from '@/stores/settings';
import useUnlockGateStore from '@/stores/unlock-gate';

const UNLOCK_GATE_DURATIONS_IN_MS = [3_000, 6_000, 12_000];
const UNLOCK_GATE_OPTIONS_STALE_TIME = 24 * 60 * 60 * 1000; // 24 hours

const UnlockGateOptionsBottomSheet: ForwardRefRenderFunction<
  AppBottomSheetRef,
  Omit<AppBottomSheetProps, 'children'>
> = ({ style, ...props }, forwardedRef) => {
  const { t } = useTranslation();
  const unlockGateDurationInMs = useSettingsStore((state) => state.unlockGateDurationInMs);
  const withGateUnlockOnApproach = useSettingsStore((state) => state.withGateUnlockOnApproach);
  const commutingMode = useSettingsStore((state) => state.commutingMode);
  const [isNotificationGranted, setNotificationGranted] = useState<boolean | null>(null);
  const activeSince = useAppState();
  const renderPermissionsBottomSheet = useAppPermissions();
  const withGateUnlockNotification = useSettingsStore((state) => state.withGateUnlockNotification);

  const bottomSheetRef = useRef<AppBottomSheetRef | null>(null);
  useImperativeHandle(forwardedRef, () => bottomSheetRef.current as AppBottomSheetRef);

  const {
    isFetching: isFetchingOptions,
    data: options,
    error: optionsError,
    errorUpdatedAt: optionsErrorUpdatedAt,
    refetch: refetchOptions,
  } = useQuery({
    queryKey: onPremiseQueryKeys.unlockGateOptions(),
    queryFn: getUnlockSteelGateOptions,
    staleTime: UNLOCK_GATE_OPTIONS_STALE_TIME,
    enabled: withGateUnlockOnApproach,
  });

  useEffect(() => {
    if (options?.beaconRegion) {
      useUnlockGateStore.setState({ beaconRegion: options.beaconRegion });
    }
  }, [options]);

  const onToggleGateUnlockOnApproach = useCallback(async (willEnable: boolean) => {
    if (!willEnable) {
      useSettingsStore.setState({ withGateUnlockOnApproach: false });
      return;
    }

    const isAlwaysGranted = await requestBeaconLocationPermission();
    // Reverts the switch if the user only grants "When In Use" — monitoring
    // can't survive the app being killed without "Always".
    if (isAlwaysGranted) {
      // Not required by CoreLocation monitoring, but lets the app report Bluetooth state.
      await requestBluetoothPermission().catch(() => false);
    }
    useSettingsStore.setState({ withGateUnlockOnApproach: isAlwaysGranted });
  }, []);

  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then(({ granted }) => setNotificationGranted(granted))
      .catch(() => setNotificationGranted(false));
  }, [activeSince]);

  const onToggleGateUnlockNotification = useCallback(
    async (willEnable: boolean) => {
      if (!willEnable) {
        useSettingsStore.setState({ withGateUnlockNotification: false });
        return;
      }
      const { granted, canAskAgain } = await Notifications.requestPermissionsAsync();
      setNotificationGranted(granted);
      if (!granted && !canAskAgain) {
        renderPermissionsBottomSheet();
      }
      useSettingsStore.setState({ withGateUnlockNotification: granted });
    },
    [renderPermissionsBottomSheet],
  );

  return (
    <AppBottomSheet ref={bottomSheetRef} {...props} style={[tw`p-6`, style]}>
      <AppText style={tw`mt-2 text-center text-xl font-medium text-slate-900 dark:text-gray-200`}>
        {t('settings.home.unlockGateOptions.label')}
      </AppText>
      <AppText
        style={tw`mt-5 text-left text-base font-normal text-slate-500 dark:text-neutral-500`}>
        {t('settings.home.unlockGateOptions.description')}
      </AppText>
      <AppSegmentedControl
        activeTabColor={tw.prefixMatch('dark') ? tw.color('zinc-900') : tw.color('white')}
        style={tw`mt-5 h-14 w-full bg-gray-200  dark:bg-zinc-800`}
        tabs={UNLOCK_GATE_DURATIONS_IN_MS.map((duration) => (
          <View
            key={`unlock-door-duration-${duration}`}
            style={tw`flex h-full flex-col items-center justify-center gap-1`}>
            <DurationGauge
              active={duration === unlockGateDurationInMs}
              count={4}
              filled={duration / 3000}
            />
            <AppText
              numberOfLines={1}
              style={tw`text-center text-base font-normal text-slate-500 dark:text-neutral-500`}>
              {formatDuration(duration)}
            </AppText>
          </View>
        ))}
        value={UNLOCK_GATE_DURATIONS_IN_MS.findIndex(
          (duration) => duration === unlockGateDurationInMs,
        )}
        onChange={(index) =>
          useSettingsStore.setState({
            unlockGateDurationInMs: UNLOCK_GATE_DURATIONS_IN_MS[index],
          })
        }
      />
      <Divider style={tw`mt-6`} />
      {isFetchingOptions && <LoadingProgressBar style={tw`-mt-px`} />}
      <SectionTitle
        loading={isFetchingOptions}
        style={tw`mt-3`}
        title={t('settings.home.unlockGateOptions.beacon.title')}>
        <FetchBadge
          errors={[
            {
              title: t('settings.home.unlockGateOptions.onFetch.fail'),
              error: optionsError,
              updatedAt: optionsErrorUpdatedAt,
              onRetry: refetchOptions,
            },
          ]}
          loading={isFetchingOptions}
        />
      </SectionTitle>
      <GateApproachAnimation
        accessibilityLabel={t('settings.home.unlockGateOptions.beacon.label')}
        commutingMode={commutingMode}
        style={tw`mb-2 mt-3`}
        unlockDurationInMs={unlockGateDurationInMs}
      />
      <ServiceRow
        description={t('settings.home.unlockGateOptions.beacon.hint')}
        label={t('settings.home.unlockGateOptions.beacon.label')}
        style={tw`px-0`}>
        <AppSwitch
          disabled={!isBeaconMonitoringAvailable}
          value={withGateUnlockOnApproach}
          onValueChange={onToggleGateUnlockOnApproach}
        />
      </ServiceRow>
      {!isBeaconMonitoringAvailable ? (
        <AppAlert
          description={t('settings.home.unlockGateOptions.beacon.unavailable')}
          style={tw`mt-1 w-full`}
          type="warning"
        />
      ) : (
        <AppAlert style={tw`mt-1 w-full`} type="info">
          <Trans
            components={[
              <AppTextLink
                href={`/settings/privacy`}
                key="privacy-link"
                style={tw`text-amber-500`}
                onPress={() => bottomSheetRef.current?.close()}
              />,
            ]}
            defaults={t('settings.home.unlockGateOptions.beacon.description')}
            parent={AppText}
            style={tw`shrink grow basis-0 text-left text-base font-normal text-slate-500 dark:text-neutral-500`}
          />
        </AppAlert>
      )}
      <View style={tw`ml-9 mt-3`}>
        <ServiceRow
          description={t('settings.home.unlockGateOptions.beacon.notify.description')}
          label={t('settings.home.unlockGateOptions.beacon.notify.label')}
          style={tw`px-0`}>
          <AppSwitch
            disabled={!isBeaconMonitoringAvailable}
            value={withGateUnlockNotification && !!isNotificationGranted}
            onValueChange={onToggleGateUnlockNotification}
          />
        </ServiceRow>
        <ServiceRow
          description={t('settings.home.unlockGateOptions.beacon.commute.description')}
          label={t('settings.home.unlockGateOptions.beacon.commute.label')}
          style={tw`mt-3 px-0`}
        />
        <CommutingModeSegmentedControl />
      </View>

      {IS_DEV && (
        <>
          <Divider style={tw`mb-3 mt-6`} />
          <ServiceRow label="shouldUnlock" style={tw`px-0`}>
            <AppSwitch
              value={useUnlockGateStore((state) => state.shouldUnlock)}
              onValueChange={(shouldUnlock) => useUnlockGateStore.setState({ shouldUnlock })}
            />
          </ServiceRow>
          <ServiceRow label="minRetryIntervalInMs" style={tw`px-0`}>
            <AppTextField
              autoCapitalize="none"
              keyboardType="numeric"
              value={useUnlockGateStore((state) => `${state.minRetryIntervalInMs}`) ?? ''}
              onChangeText={(minRetryIntervalInMs) =>
                useUnlockGateStore.setState({
                  minRetryIntervalInMs: Number(minRetryIntervalInMs),
                })
              }
            />
          </ServiceRow>
          <ServiceRow
            description="reset"
            label="lastAttemptAt"
            renderDescription={(description) => (
              <AppText
                style={tw`text-sm font-normal text-amber-500`}
                onPress={() => useUnlockGateStore.setState({ lastAttemptAt: null })}>
                {description}
              </AppText>
            )}
            style={tw`px-0`}>
            <AppTextField
              readOnly
              autoCapitalize="none"
              keyboardType="numeric"
              value={useUnlockGateStore((state) =>
                state.lastAttemptAt ? `${state.lastAttemptAt}` : '',
              )}
              onChangeText={(lastAttemptAt) =>
                useUnlockGateStore.setState({
                  lastAttemptAt: lastAttemptAt ? Number(lastAttemptAt) : null,
                })
              }
            />
          </ServiceRow>
          <ServiceRow
            description="reset"
            label="lastRegionState"
            renderDescription={(description) => (
              <AppText
                style={tw`text-sm font-normal text-amber-500`}
                onPress={() => useUnlockGateStore.setState({ lastRegionState: null })}>
                {description}
              </AppText>
            )}
            style={tw`px-0`}>
            <AppTextField
              readOnly
              autoCapitalize="none"
              value={useUnlockGateStore((state) => state.lastRegionState ?? '')}
              onChangeText={(lastRegionState) =>
                useUnlockGateStore.setState({
                  lastRegionState: (lastRegionState as never) || null,
                })
              }
            />
          </ServiceRow>
        </>
      )}
    </AppBottomSheet>
  );
};

export default forwardRef(UnlockGateOptionsBottomSheet);
