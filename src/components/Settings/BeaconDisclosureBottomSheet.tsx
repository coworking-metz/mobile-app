import { TrueSheet } from '@lodev09/react-native-true-sheet';
import * as Notifications from 'expo-notifications';
import React, {
  forwardRef,
  ForwardRefRenderFunction,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Trans, useTranslation } from 'react-i18next';
import tw from 'twrnc';
import BackgroundLocationAnimation from '@/components/Animations/BackgroundLocationAnimation';
import AppBottomSheet, {
  AppBottomSheetProps,
  AppBottomSheetRef,
} from '@/components/AppBottomSheet';
import AppRoundedButton from '@/components/AppRoundedButton';
import AppText from '@/components/AppText';
import AppTextButton from '@/components/AppTextButton';
import AppTextLink from '@/components/AppTextLink';
import useSettingsStore from '@/stores/settings';

const BeaconDisclosureBottomSheet: ForwardRefRenderFunction<
  AppBottomSheetRef,
  AppBottomSheetProps & { onAccept: () => void; playKey: number }
> = ({ style, onClose, onAccept, playKey }, forwardedRef) => {
  const { t } = useTranslation();
  const bottomSheetRef = useRef<AppBottomSheetRef>(null);

  const withUnlockNotification = useSettingsStore(
    (state) => state.withGateUnlockOnApproachNotification,
  );
  const [isNotificationGranted, setNotificationGranted] = useState(false);

  useImperativeHandle(forwardedRef, () => bottomSheetRef.current as AppBottomSheetRef);

  // Checked on each opening: the user may have changed it in the system settings meanwhile.
  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then(({ granted }) => setNotificationGranted(granted))
      .catch(() => setNotificationGranted(false));
  }, [playKey]);

  return (
    <AppBottomSheet ref={bottomSheetRef} style={[tw`flex flex-col p-6`, style]} onClose={onClose}>
      {/* Content stays mounted between openings: the key replays the animation each time. */}
      <BackgroundLocationAnimation
        accessibilityLabel={t('settings.home.unlockGateOptions.beacon.disclosure.title')}
        key={playKey}
        withNotification={isNotificationGranted && withUnlockNotification}
      />
      <AppText
        style={tw`mt-6 text-center text-xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {t('settings.home.unlockGateOptions.beacon.disclosure.title')}
      </AppText>
      <Trans
        components={[
          <AppTextLink
            href={`/settings/privacy`}
            key="privacy-link"
            style={tw`text-amber-500`}
            // Also closes the unlock options sheet stacked underneath.
            onPress={() => void TrueSheet.dismissAll()}
          />,
        ]}
        defaults={t('settings.home.unlockGateOptions.beacon.disclosure.description')}
        parent={AppText}
        style={tw`mt-4 w-full text-left text-base font-normal text-slate-500 dark:text-neutral-500`}
      />
      <AppRoundedButton
        label={t('settings.home.unlockGateOptions.beacon.disclosure.accept')}
        style={tw`mt-6 w-full max-w-sm self-center`}
        onPress={() => {
          onAccept();
          bottomSheetRef.current?.close();
        }}
      />
      {/* Explicit refusal: Play policy doesn't count dismissing as a choice. */}
      <AppTextButton
        style={tw`mx-auto mt-4 w-full max-w-sm`}
        onPress={() => bottomSheetRef.current?.close()}>
        <AppText style={tw`text-base font-medium text-slate-900 dark:text-gray-200`}>
          {t('settings.home.unlockGateOptions.beacon.disclosure.decline')}
        </AppText>
      </AppTextButton>
    </AppBottomSheet>
  );
};

export default forwardRef(BeaconDisclosureBottomSheet);
