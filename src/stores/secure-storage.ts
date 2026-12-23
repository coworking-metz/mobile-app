import * as Sentry from '@sentry/react-native';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { type StateStorage } from 'zustand/middleware';
import { log } from '@/helpers/logger';

// if fetchKeychain fails, try again couple times
const RETRIEVE_ATTEMPTS_LIMIT = 3;

const setSecureItem = async (name: string, value: string): Promise<void> => {
  try {
    await SecureStore.setItemAsync(name, value, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
    });
  } catch (error) {
    Sentry.captureException(error);
  }
};

const deleteSecureItem = async (name: string): Promise<void> => {
  try {
    await SecureStore.deleteItemAsync(name);
  } catch (error) {
    Sentry.captureException(error);
  }
};

const retrieveSecureItem = async (name: string): Promise<string | null> => {
  let attempts = 0;
  while (attempts < RETRIEVE_ATTEMPTS_LIMIT) {
    try {
      const data = await SecureStore.getItemAsync(name);

      return data ?? null;
    } catch (err) {
      if (attempts === 0) {
        log.error(`Failed to retrieve ${name} from secure storage`, err);
      }
      attempts += 1;
    }
  }
  // log to Sentry if keeps failing
  Sentry.captureMessage(`Unable to retrieve ${name} from secure storage`, {
    level: 'error',
  });
  if (AppState.currentState !== 'active') {
    throw new Error(`Unable to retrieve ${name} from secure storage while in background`);
  }
  await deleteSecureItem(name);
  return null;
};

// Custom storage object
// https://github.com/pmndrs/zustand/blob/main/docs/integrations/persisting-store-data.md#how-can-i-use-a-custom-storage-engine
const createSecureStorage = (): StateStorage => ({
  getItem: retrieveSecureItem,
  setItem: setSecureItem,
  removeItem: deleteSecureItem,
});

export default createSecureStorage;
