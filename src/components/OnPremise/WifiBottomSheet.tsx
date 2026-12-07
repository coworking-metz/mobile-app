import { useTrueSheet } from '@lodev09/react-native-true-sheet';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { forwardRef, ForwardRefRenderFunction, useCallback, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOutDown } from 'react-native-reanimated';
import { RandomReveal } from 'react-random-reveal';
import tw from 'twrnc';
import WifiNetworkAnimation from '@/components/Animations/WifiNetworkAnimation';
import AppAlert from '@/components/AppAlert';
import AppBottomSheet, {
  AppBottomSheetProps,
  AppBottomSheetRef,
} from '@/components/AppBottomSheet';
import AppIconButton from '@/components/AppIconButton';
import AppRoundedButton from '@/components/AppRoundedButton';
import AppText from '@/components/AppText';
import AppTextLink from '@/components/AppTextLink';
import SectionTitle from '@/components/Layout/SectionTitle';
import { handleSilentError } from '@/helpers/error';
import { getWifiCredentials } from '@/services/api/services';
import { WORDPRESS_BASE_URL } from '@/services/environment';
import useAuthStore from '@/stores/auth';
import useNoticeStore from '@/stores/notice';
import useToastStore, { TOAST_SUCCESS_TIMEOUT } from '@/stores/toast';

const WifiBottomSheet: ForwardRefRenderFunction<AppBottomSheetRef, AppBottomSheetProps> = (
  { style, onClose },
  forwardedRef,
) => {
  const { t } = useTranslation();
  const trueSheet = useTrueSheet();
  const user = useAuthStore((s) => s.user);
  const noticeStore = useNoticeStore();
  const toastStore = useToastStore();
  const [ssid, setSSID] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);

  const onFetchPassword = useCallback(() => {
    setLoading(true);
    getWifiCredentials()
      .then(({ password: fetchedPassword, ssid: fetchedSSID }) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setPassword(fetchedPassword);
        setSSID(fetchedSSID);
      })
      .catch(handleSilentError)
      .catch((error) =>
        noticeStore.addError(error, { title: t('onPremise.wifi.credentials.onFetch.fail') }),
      )
      .finally(() => setLoading(false));
  }, [noticeStore]);

  const onCopy = useCallback(
    (text: string) => {
      Clipboard.setStringAsync(text)
        .then(() =>
          toastStore.add({
            message: t('onPremise.wifi.credentials.onCopy.success'),
            type: 'success',
            timeout: TOAST_SUCCESS_TIMEOUT,
          }),
        )
        .catch((error) =>
          noticeStore.addError(error, { title: t('onPremise.wifi.credentials.onCopy.fail') }),
        );
    },
    [toastStore, noticeStore, t],
  );

  return (
    <AppBottomSheet
      ref={forwardedRef}
      style={[tw`flex flex-col items-stretch p-6`, style]}
      onClose={onClose}>
      <View style={tw`mb-2 flex h-40 items-center justify-center overflow-visible`}>
        <WifiNetworkAnimation autoPlay loop={false} style={tw`size-full`} />
      </View>
      <AppText
        style={tw`text-center text-xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {t('onPremise.wifi.label')}
      </AppText>

      <Trans
        components={[
          <AppTextLink
            href={`/settings/devices`}
            key="add-device-link"
            style={tw`text-amber-500`}
            onPress={() => trueSheet.dismissAll()}
          />,
          <AppTextLink
            href={`${WORDPRESS_BASE_URL}/mon-compte/appareils`}
            key="add-device-through-website-link"
            style={tw`text-amber-500`}
            target="_blank"
          />,
        ]}
        defaults={t('onPremise.wifi.description')}
        parent={AppText}
        style={tw`mt-6 text-left text-base font-normal text-slate-500 dark:text-neutral-500`}
      />

      {ssid || password ? (
        <Animated.View entering={FadeIn.delay(100)} style={tw`my-3 flex flex-col`}>
          {ssid && (
            <>
              <SectionTitle title={t('onPremise.wifi.credentials.ssid.label')} />
              <View style={tw`flex flex-row items-center gap-2`}>
                <AppText
                  style={tw`flex-1 text-left text-2xl font-bold text-slate-900 dark:text-gray-200`}>
                  <RandomReveal isPlaying characters={ssid} duration={2} />
                </AppText>
                <AppIconButton
                  icon="content-copy"
                  iconSize={20}
                  style={tw`size-10 shrink-0`}
                  onPress={() => onCopy(ssid)}
                />
              </View>
            </>
          )}

          {password && (
            <>
              <SectionTitle
                style={tw`mt-3`}
                title={t('onPremise.wifi.credentials.password.label')}
              />
              <View style={tw`flex flex-row items-center gap-2`}>
                <AppText
                  style={tw`flex-1 text-left text-2xl font-bold text-slate-900 dark:text-gray-200`}>
                  <RandomReveal isPlaying characters={password} duration={2} />
                </AppText>
                <AppIconButton
                  icon="content-copy"
                  iconSize={20}
                  style={tw`size-10 shrink-0`}
                  onPress={() => onCopy(password)}
                />
              </View>
            </>
          )}
        </Animated.View>
      ) : (
        <Animated.View exiting={FadeOutDown} style={tw`mt-2 w-full`}>
          <AppRoundedButton
            disabled={!user?.capabilities?.includes('WIFI_CREDENTIALS_ACCESS')}
            label={t('onPremise.wifi.credentials.fetch')}
            loading={isLoading}
            style={tw`mt-3 w-full max-w-sm self-center`}
            onPress={onFetchPassword}
          />
        </Animated.View>
      )}

      {!user?.capabilities?.includes('WIFI_CREDENTIALS_ACCESS') && (
        <AppAlert
          description={t('onPremise.wifi.credentials.missingCapability')}
          style={tw`mt-3`}
          type="warning"
        />
      )}
    </AppBottomSheet>
  );
};

export default forwardRef(WifiBottomSheet);
