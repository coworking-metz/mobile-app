import * as Device from 'expo-device';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { PermissionsAndroid, Platform } from 'react-native';
import {
  type BeaconFailureEvent,
  type BeaconRegion,
  type RegionStateChangedEvent,
} from 'react-native-beacon-kit';
import { CommutingMode } from '@/helpers/commute';
import { log } from '@/helpers/logger';
import i18n, { formatDuration } from '@/i18n';
import { IS_DEV } from '@/services/environment';
import { HTTP } from '@/services/http';
import useAuthStore from '@/stores/auth';
import useSettingsStore from '@/stores/settings';
import useUnlockGateStore from '@/stores/unlock-gate';

const beaconLogger = log.extend('[beacon]');

export const isBeaconMonitoringAvailable = Device.isDevice;

const scheduleNotification = async (title: string, body: string): Promise<void> => {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        ...(IS_DEV && {
          data: {
            pathname: `/settings/logs/${new Date().toISOString().slice(0, 10)}`,
          },
        }),
      },
      trigger: null,
    });
  } catch (error) {
    beaconLogger.error('Failed to schedule notification', error);
  }
};

// Debounces region re-entries (signal flapping at the edge of range).
const MIN_RETRY_INTERVAL_IN_MS = 60_000;

// Except by bike, the region fires too far away, so we range until close enough.
const ON_FOOT_UNLOCK_DISTANCE_IN_M = 5;
// iOS grants ~10s of background execution after a region wake: unlock anyway before it ends.
const ON_FOOT_RANGING_TIMEOUT_MS = 8_000;

// Resolves with the distance that got under the threshold, or null on timeout/failure.
const waitUntilCloseEnough = async (monitoredRegion: BeaconRegion): Promise<number | null> => {
  const { default: Beacon } = await import('react-native-beacon-kit');
  const region = { ...monitoredRegion, identifier: `${monitoredRegion.identifier}-ranging` };

  return new Promise((resolve) => {
    let settled = false;
    const finish = (distance: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription.remove();
      void Beacon.stopRanging(region).catch(() => {});
      resolve(distance);
    };

    const timer = setTimeout(() => finish(null), ON_FOOT_RANGING_TIMEOUT_MS);
    const subscription = Beacon.onBeaconsRanged(({ region: rangedRegion, beacons }) => {
      if (rangedRegion.identifier !== region.identifier) return;
      // Negative distances mean the estimate isn't available yet.
      const distances = beacons.map(({ distance }) => distance).filter((d) => d >= 0);
      if (!distances.length) return;
      const closest = Math.min(...distances);
      beaconLogger.debug(`Region ${region.identifier} ranged at ${closest.toFixed(1)}m`);
      if (closest <= ON_FOOT_UNLOCK_DISTANCE_IN_M) finish(closest);
    });

    Beacon.startRanging(region).catch((error) => {
      beaconLogger.error('Beacon.startRanging failed', error);
      finish(null);
    });
  });
};

// Reference point for the timing breadcrumbs logged below.
const moduleLoadedAt = Date.now();

// Resolves once the store's persisted state has loaded, or rejects after timeoutMs.
// Callers must not proceed as if hydrated — in-memory defaults look like real values.
const waitForHydration = (
  store: {
    getState: () => { hydrated: boolean };
    subscribe: (
      selector: (state: { hydrated: boolean }) => boolean,
      listener: (hydrated: boolean) => void,
    ) => () => void;
  },
  timeoutMs = 4_000,
): Promise<void> => {
  if (store.getState().hydrated) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unsubscribe();
      reject(new Error(`hydration timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    const unsubscribe = store.subscribe(
      (state) => state.hydrated,
      (hydrated) => {
        if (hydrated) finish();
      },
    );
  });
};

const waitForAuthHydration = () => waitForHydration(useAuthStore);
const waitForSettingsHydration = () => waitForHydration(useSettingsStore);
const waitForUnlockGateHydration = () => waitForHydration(useUnlockGateStore);

const handleRegionStateChanged = async ({
  region,
  state,
}: RegionStateChangedEvent): Promise<void> => {
  const eventReceivedAt = Date.now();
  const sinceModuleLoadMs = eventReceivedAt - moduleLoadedAt;
  beaconLogger.info(
    `Region ${region.identifier} -> ${state} (+${sinceModuleLoadMs}ms since module load)`,
  );

  const previousState = useUnlockGateStore.getState().lastRegionState;
  useUnlockGateStore.setState({ lastRegionState: state });

  if (state !== 'inside') {
    beaconLogger.debug(
      'region exited',
      `${region.identifier} -> outside (+${sinceModuleLoadMs}ms since module load)`,
    );
    return;
  }

  if (previousState === 'inside') {
    beaconLogger.debug(
      'repeated entry (ignored)',
      `${region.identifier} already "inside" (+${sinceModuleLoadMs}ms), likely a screen wake. unlockSteelGate() not called.`,
    );
    return;
  }

  // Guards against a stale monitoring registration firing after the toggle was disabled.
  if (!useSettingsStore.getState().withGateUnlockOnApproach) {
    beaconLogger.debug(
      `Region ${region.identifier} -> inside ignored: beacon monitoring is disabled in settings`,
    );
    return;
  }

  const lastAttemptAt = useUnlockGateStore.getState().lastAttemptAt;
  if (lastAttemptAt && eventReceivedAt - lastAttemptAt < MIN_RETRY_INTERVAL_IN_MS) {
    beaconLogger.debug(
      `Region ${region.identifier} -> inside ignored: last attempt was ${
        eventReceivedAt - lastAttemptAt
      }ms ago (< ${MIN_RETRY_INTERVAL_IN_MS}ms cooldown)`,
    );
    return;
  }

  // Only cyclists unlock on first detection; everyone else waits until close enough.
  if (useSettingsStore.getState().commutingMode !== CommutingMode.CYCLING) {
    const distance = await waitUntilCloseEnough(region);
    beaconLogger.info(
      'Approaching gate on foot',
      distance === null
        ? `threshold of ${ON_FOOT_UNLOCK_DISTANCE_IN_M}m not reached in ${ON_FOOT_RANGING_TIMEOUT_MS}ms, unlocking anyway`
        : `at ${distance.toFixed(1)}m after +${Date.now() - eventReceivedAt}ms`,
    );
  }

  // Recorded before attempting so a crash mid-request still counts toward the cooldown.
  useUnlockGateStore.setState({ lastAttemptAt: eventReceivedAt });

  try {
    await waitForAuthHydration().catch((error) => {
      beaconLogger.error('Unable to hydrate the auth store', error);
      throw error;
    });
    const authHydratedAt = Date.now();

    const token = await useAuthStore.getState().getOrRefreshAccessToken(false);
    if (!token) return;
    const tokenObtainedAt = Date.now();

    const duration = useSettingsStore.getState().unlockGateDurationInMs;
    await useUnlockGateStore.getState().unlock(duration, token);

    const respondedAt = Date.now();

    const timings = [
      `+${authHydratedAt - eventReceivedAt}ms auth hydration`,
      `+${tokenObtainedAt - authHydratedAt}ms token`,
      `+${respondedAt - tokenObtainedAt}ms HTTP`,
      `total +${respondedAt - eventReceivedAt}ms since region event`,
    ].join(' | ');
    beaconLogger.info('gate unlocked', timings);
    if (useSettingsStore.getState().withGateUnlockOnApproachNotification) {
      await scheduleNotification(
        i18n.t('home.unlockGate.handsfree.onUnlocked.title'),
        [
          i18n.t('home.unlockGate.handsfree.onUnlocked.description', {
            duration: formatDuration(duration),
          }),
          IS_DEV && timings,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
  } catch (error) {
    const failedAt = Date.now();
    const errorMessage = error instanceof Error ? error.message : String(error);
    const timing = `+${failedAt - moduleLoadedAt}ms since module load`;
    beaconLogger.error('unlock failed', `${timing} | ${errorMessage}`, error);
    await scheduleNotification(
      i18n.t('home.unlockGate.handsfree.onFail.title'),
      [errorMessage, IS_DEV && timing].filter(Boolean).join('\n'),
    );
  } finally {
    delete HTTP.defaults.headers.common.Authorization;
  }
};

const handleMonitoringFailed = async (event: BeaconFailureEvent): Promise<void> => {
  const identifier =
    event.region?.identifier ?? useUnlockGateStore.getState().beaconRegion?.identifier ?? 'unknown';
  beaconLogger.error(`Monitoring failed for ${identifier}: ${event.code} - ${event.message}`);
  beaconLogger.warn('monitoring failed', `${event.code}: ${event.message}`);
};

type BeaconModule = typeof import('react-native-beacon-kit').default;

// Last region told to CoreLocation — needed to explicitly stop it if the
// identifier changes, since iOS only dedupes same-identifier registrations.
let lastAppliedRegion: BeaconRegion | null = null;

// Explicitly stops monitoring when disabled — iOS persists region registrations
// at the OS level, so skipping startMonitoring alone wouldn't stop background wakes.
const applyMonitoringState = (Beacon: BeaconModule, enabled: boolean): void => {
  const targetRegion = useUnlockGateStore.getState().beaconRegion;

  if (enabled) {
    if (!targetRegion) {
      beaconLogger.error('Cannot start monitoring: beacon config not fetched yet');
      return;
    }
    if (lastAppliedRegion && lastAppliedRegion.identifier !== targetRegion.identifier) {
      void Beacon.stopMonitoring(lastAppliedRegion).catch(() => {});
    }
    void Beacon.startMonitoring(targetRegion)
      .then(() => beaconLogger.info(`Monitoring started: ${JSON.stringify(targetRegion)}`))
      .catch((error) => {
        beaconLogger.error('Beacon.startMonitoring failed', error);
      });
    lastAppliedRegion = targetRegion;
  } else {
    const regionToStop = lastAppliedRegion ?? targetRegion;
    if (regionToStop) {
      void Beacon.stopMonitoring(regionToStop).catch((error) => {
        beaconLogger.error('Beacon.stopMonitoring failed', error);
      });
    }
    lastAppliedRegion = null;
  }
};

// Importing this package arms CLLocationManager as a side effect — risky on the
// Simulator, hence Device.isDevice. Patched to defer CBCentralManager (Bluetooth prompt).
let hasRegisteredListeners = false;

const ensureBeaconInitialized = async (): Promise<BeaconModule> => {
  const { default: Beacon } = await import('react-native-beacon-kit');

  if (!hasRegisteredListeners) {
    hasRegisteredListeners = true;

    // No await below: the import above already armed the native delegate, and
    // NativeEventEmitter has no event queue — a late listener misses the event.
    Beacon.onRegionStateChanged((event) => {
      void handleRegionStateChanged(event);
    });

    Beacon.onMonitoringFailed((event) => {
      void handleMonitoringFailed(event);
    });
  }

  return Beacon;
};

const applySetting = async (enabled: boolean): Promise<void> => {
  try {
    const Beacon = await ensureBeaconInitialized();
    beaconLogger.info(`Environment: ${JSON.stringify(await Beacon.getEnvironmentState())}`);
    if (enabled && Platform.OS === 'android' && (await Beacon.checkPermissions())) {
      Beacon.configure(
        useSettingsStore.getState().withGateUnlockForegroundScanning
          ? {
              intentScanning: false,
              foregroundService: true,
              betweenScanPeriod: 0,
              foregroundServiceNotification: {
                title: i18n.t('home.unlockGate.handsfree.onScanning.title'),
                text: i18n.t('home.unlockGate.handsfree.onScanning.description'),
              },
            }
          : { intentScanning: true, foregroundService: false },
      );
    }
    applyMonitoringState(Beacon, enabled);
  } catch (error) {
    // Can run before Sentry/error boundaries exist — log and swallow instead of crashing.
    beaconLogger.error('bootstrap failed', error);
  }
};

const restartMonitoring = async (): Promise<void> => {
  try {
    const Beacon = await ensureBeaconInitialized();
    if (lastAppliedRegion) {
      await Beacon.stopMonitoring(lastAppliedRegion);
      lastAppliedRegion = null;
    }
  } catch (error) {
    beaconLogger.error('Beacon.stopMonitoring failed', error);
  }
  await applySetting(true);
};

export const bootBeacon = async (): Promise<void> => {
  // Wait for both stores to hydrate so beaconRegion reflects the last persisted
  // config instead of racing the AsyncStorage read and reading null.
  try {
    await waitForSettingsHydration();
    if (useSettingsStore.getState().withGateUnlockOnApproach) {
      await waitForUnlockGateHydration();
      void applySetting(true);
    }
  } catch (error) {
    // Runs unawaited from index.ts — log instead of an unhandled rejection.
    // The subscriptions below still self-correct once hydration completes.
    beaconLogger.error('Initial beacon setup failed', error);
  }

  // Reacts to the toggle changing at runtime, including the first time it's switched on.
  useSettingsStore.subscribe(
    (state) => state.withGateUnlockOnApproach,
    (enabled) => void applySetting(enabled),
  );

  useSettingsStore.subscribe(
    (state) => state.withGateUnlockForegroundScanning,
    () => {
      if (useSettingsStore.getState().withGateUnlockOnApproach) {
        void restartMonitoring();
      }
    },
  );

  // Reacts to a fresh beacon config from the backend (see
  // UnlockGateOptionsBottomSheet.tsx) while monitoring is already enabled.
  useUnlockGateStore.subscribe((state, previousState) => {
    if (state.beaconRegion === previousState.beaconRegion) return;
    if (useSettingsStore.getState().withGateUnlockOnApproach) {
      void applySetting(true);
    }
  });
};

export const requestBeaconLocationPermission = async (): Promise<boolean> => {
  const foreground = await Location.requestForegroundPermissionsAsync();
  beaconLogger.info(`Foreground location permission: ${foreground.status}`);
  if (foreground.status !== 'granted') {
    return false;
  }

  if (Platform.OS === 'android' && Number(Platform.Version) >= 31) {
    const bluetooth = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
    beaconLogger.info(`Bluetooth permissions: ${JSON.stringify(bluetooth)}`);
    if (Object.values(bluetooth).some((status) => status !== PermissionsAndroid.RESULTS.GRANTED)) {
      return false;
    }
  }

  const background = await Location.requestBackgroundPermissionsAsync();
  beaconLogger.info(`Background (Always) location permission: ${background.status}`);
  return background.status === 'granted';
};

export const bootstrapBeaconScan = async () => {
  if (Device.isDevice) {
    await bootBeacon();
  }
};
