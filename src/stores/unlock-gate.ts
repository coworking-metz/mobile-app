import { createAsyncStorage } from './async-storage';
import * as Sentry from '@sentry/react-native';
import axios from 'axios';
import { create } from 'zustand';
import { createJSONStorage, persist, subscribeWithSelector } from 'zustand/middleware';
import { log } from '@/helpers/logger';
import { ApiBeaconRegion, unlockSteelGate } from '@/services/api/services';
import { API_BASE_URL, APP_NAME, APP_VERSION } from '@/services/environment';

type BeaconRegionState = 'inside' | 'outside';

const unlockGateLogger = log.extend('[unlock-gate]');

interface UnlockGateState {
  /**
   * Whether the store has been loaded from the storage.
   */
  hydrated: boolean;
  beaconRegion: ApiBeaconRegion | null;
  /**
   * Last known beacon region state, kept in memory only (not persisted, see
   * partialize below). Used to dedupe repeated "inside" events (like a screen
   * wake) that aren't a real transition. Not persisting it means a stale
   * "inside" from before a full app kill can't survive an unobserved
   * outside/inside cycle and silently block the next real unlock.
   */
  lastRegionState: BeaconRegionState | null;
  /**
   * Timestamp of the last unlock attempt, regardless of outcome.
   * Used to enforce a cooldown between attempts.
   */
  lastAttemptAt: number | null;
  isUnlocking: boolean;
  lockedAt: string | null;
  unlock: (duration: number | null, token?: string) => Promise<{ locked: string }>;
  clear: () => Promise<void>;

  /** DEBUG variables */
  shouldUnlock?: boolean;
  minRetryIntervalInMs: number;
}

const useUnlockGateStore = create<UnlockGateState>()(
  subscribeWithSelector(
    persist(
      (set) => ({
        hydrated: false,
        beaconRegion: null,
        lastRegionState: null,
        lastAttemptAt: null,
        isUnlocking: false,
        lockedAt: null,
        shouldUnlock: false,
        minRetryIntervalInMs: 60_000,
        unlock: async (duration, token) => {
          set({ isUnlocking: true });
          try {
            const data = token
              ? await axios
                  .post<{ locked: string }>(
                    '/api/on-premise/unlock-gate',
                    { duration },
                    {
                      baseURL: API_BASE_URL,
                      headers: {
                        Authorization: `Bearer ${token}`,
                        'X-APP-NAME': APP_NAME,
                        'X-APP-VERSION': APP_VERSION,
                      },
                    },
                  )
                  .then((response) => response.data)
              : await unlockSteelGate(duration);
            set({ lockedAt: data.locked });
            return data;
          } finally {
            set({ isUnlocking: false });
          }
        },
        clear: async () => {
          set({
            beaconRegion: null,
            lastRegionState: null,
            lastAttemptAt: null,
            isUnlocking: false,
            lockedAt: null,
            shouldUnlock: false,
            minRetryIntervalInMs: 60_000,
          });
        },
      }),
      {
        name: 'unlock-gate-options-storage',
        storage: createJSONStorage(createAsyncStorage),
        partialize: (state) => ({
          beaconRegion: state.beaconRegion,
          lastAttemptAt: state.lastAttemptAt,
          shouldUnlock: state.shouldUnlock,
          minRetryIntervalInMs: state.minRetryIntervalInMs,
        }),
        onRehydrateStorage: (_state) => {
          unlockGateLogger.info('Hydrating unlock-gate storage');
          return (_, error) => {
            if (error) {
              unlockGateLogger.error('Unable to hydrate unlock-gate storage', error);
              Sentry.captureException(error);
            } else {
              unlockGateLogger.info('Unlock-gate storage hydrated');
              useUnlockGateStore.setState({ hydrated: true });
            }
          };
        },
      },
    ),
  ),
);

export default useUnlockGateStore;
