import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AppBottomSheetRef } from '@/components/AppBottomSheet';
import BeaconDisclosureBottomSheet from '@/components/Settings/BeaconDisclosureBottomSheet';
import useSettingsStore from '@/stores/settings';

// Resolves true once the user accepted the background location disclosure (required by Google Play).
// `force` shows it again even once accepted, to read it.
type Disclose = (options?: { force?: boolean }) => Promise<boolean>;
const BeaconDisclosureContext = createContext<Disclose>(() => Promise.resolve(false));

export const useBeaconDisclosure = () => {
  return useContext(BeaconDisclosureContext);
};

export const BeaconDisclosureProvider = ({ children }: { children: React.ReactNode }) => {
  const bottomSheetRef = useRef<AppBottomSheetRef>(null);
  const resolveRef = useRef<((accepted: boolean) => void) | null>(null);
  const [playKey, setPlayKey] = useState(0);

  const settle = useCallback((accepted: boolean) => {
    resolveRef.current?.(accepted);
    resolveRef.current = null;
  }, []);

  const disclose = useCallback<Disclose>(
    (options) => {
      if (!options?.force && useSettingsStore.getState().hasAcceptedBeaconDisclosure) {
        return Promise.resolve(true);
      }
      settle(false);
      return new Promise<boolean>((resolve) => {
        resolveRef.current = resolve;
        setPlayKey((key) => key + 1);
        bottomSheetRef.current?.open();
      });
    },
    [settle],
  );

  return (
    <BeaconDisclosureContext.Provider value={disclose}>
      {children}
      <BeaconDisclosureBottomSheet
        ref={bottomSheetRef}
        playKey={playKey}
        onAccept={() => {
          useSettingsStore.setState({ hasAcceptedBeaconDisclosure: true });
          settle(true);
        }}
        onClose={() => settle(false)}
      />
    </BeaconDisclosureContext.Provider>
  );
};
