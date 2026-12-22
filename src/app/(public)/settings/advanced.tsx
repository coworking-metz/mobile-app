import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { Image } from 'expo-image';
import { Link, useRouter } from 'expo-router';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import { isNil } from 'lodash';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';
import tw, { useDeviceContext } from 'twrnc';
import { AppBottomSheetRef } from '@/components/AppBottomSheet';
import AppSwitch from '@/components/AppSwitch';
import AppText from '@/components/AppText';
import AppTextField from '@/components/AppTextField';
import Divider from '@/components/Divider';
import SectionTitle from '@/components/Layout/SectionTitle';
import ServiceLayout, { useContentInsets } from '@/components/Layout/ServiceLayout';
import ServiceRow from '@/components/Layout/ServiceRow';
import TextFieldBottomSheet from '@/components/Settings/TextFieldBottomSheet';
import { log } from '@/helpers/logger';
import useAppScreen from '@/helpers/screen';
import { HTTP } from '@/services/http';
import useAuthStore from '@/stores/auth';
import useNoticeStore from '@/stores/notice';
import useNotificationStore from '@/stores/notification';
import useSettingsStore from '@/stores/settings';
import useToastStore, { TOAST_SUCCESS_TIMEOUT } from '@/stores/toast';

const advancedLogger = log.extend(`[advanced]`);

const Advanced = () => {
  useDeviceContext(tw);
  const { t } = useTranslation();
  const { isWide } = useAppScreen();
  const toastStore = useToastStore();
  const noticeStore = useNoticeStore();
  const authStore = useAuthStore();
  const settingsStore = useSettingsStore();
  // only devices with a vertical bar (iPhone Duo) report an edge
  const hasVerticalBar = useVerticalBarEdgeIOS() !== null;
  const notificationsStore = useNotificationStore();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [isClearingCache, setClearingCache] = useState(false);
  const [isResetting, setResetting] = useState(false);
  const apiBaseUrlBottomSheetRef = useRef<AppBottomSheetRef>(null);
  const pushNotificationsTokenBottomSheetRef = useRef<AppBottomSheetRef>(null);
  const accessTokenBottomSheetRef = useRef<AppBottomSheetRef>(null);
  const refreshTokenBottomSheetRef = useRef<AppBottomSheetRef>(null);

  const onSwitchAuthStorage = useCallback(
    async (value: boolean) => {
      if (value) {
        Alert.alert(
          t('advanced.support.switchTokensStorage.onWarn.title'),
          t('advanced.support.switchTokensStorage.onWarn.description'),
          [
            {
              text: t('actions.cancel'),
              style: 'cancel',
              isPreferred: true,
            },
            {
              text: t('actions.confirm'),
              style: 'destructive',
              onPress: async () => {
                advancedLogger.warn(`Clear tokens before switching storage`);
                await authStore.clear();
                advancedLogger.warn(`Switching tokens storage to AsyncStorage`);
                await useSettingsStore.setState({ areTokensInAsyncStorage: value });
                Updates.reloadAsync();
              },
            },
          ],
          { cancelable: true },
        );
      } else {
        advancedLogger.warn(`Clear tokens before switching storage`);
        await authStore.clear();
        advancedLogger.warn(`Switching tokens storage to SecureStorage}`);
        await useSettingsStore.setState({ areTokensInAsyncStorage: value });
        Updates.reloadAsync();
      }
    },
    [t],
  );

  const clearCache = useCallback(() => {
    setClearingCache(true);
    Promise.all([
      Image.clearDiskCache(),
      Image.clearMemoryCache(),
      (!!authStore.user ? authStore.refreshAccessToken() : Promise.resolve()).then(() =>
        queryClient.resetQueries(),
      ),
    ])
      .then(() => {
        toastStore.add({
          message: t('advanced.support.clearCache.onCleared.success'),
          type: 'success',
          timeout: TOAST_SUCCESS_TIMEOUT,
        });
      })
      .catch((error) =>
        noticeStore.addError(error, {
          title: t('advanced.support.clearCache.onCleared.fail'),
        }),
      )
      .finally(() => {
        setClearingCache(false);
      });
  }, [queryClient, toastStore, noticeStore]);

  const reset = useCallback(() => {
    setResetting(true);
    Promise.all([authStore.clear(), settingsStore.clear()])
      .then(() =>
        Promise.all([queryClient.clear(), Image.clearDiskCache(), Image.clearMemoryCache()]),
      )
      .then(() => {
        toastStore.add({
          message: t('advanced.support.reset.onReset.success'),
          type: 'success',
          timeout: TOAST_SUCCESS_TIMEOUT,
        });
        router.dismissTo('/');
      })
      .catch((error) =>
        noticeStore.addError(error, { title: t('advanced.support.reset.onReset.fail') }),
      )
      .finally(() => {
        setResetting(false);
      });
  }, [queryClient, authStore.clear, settingsStore.clear, toastStore, noticeStore]);

  const confirmReset = useCallback(() => {
    Alert.alert(
      t('advanced.support.reset.confirm.title'),
      t('advanced.support.reset.confirm.message'),
      [
        {
          text: t('actions.cancel'),
          style: 'cancel',
          isPreferred: true,
        },
        {
          text: t('actions.confirm'),
          style: 'destructive',
          onPress: reset,
        },
      ],
      { cancelable: true },
    );
  }, [t]);

  const contentInsets = useContentInsets(null, 12);

  return (
    <ServiceLayout
      contentStyle={[tw`px-3 pt-6`, contentInsets]}
      description={t('advanced.description')}
      title={t('advanced.title')}
      withBackButton={!isWide}>
      <View style={tw`mx-auto mb-6 w-full max-w-xl`}>
        <SectionTitle style={tw`mx-3`} title={t('advanced.support.title')} />

        <Link asChild href="/settings/logs/all-logs">
          <ServiceRow
            withBottomDivider
            label={t('advanced.logs.title')}
            style={tw`px-3`}
            suffixIcon="chevron-right"
          />
        </Link>
        <ServiceRow
          withBottomDivider
          description={t('advanced.support.clearCache.description')}
          label={t('advanced.support.clearCache.label')}
          loading={isClearingCache}
          style={tw`px-3`}
          suffixIcon="trash-can-outline"
          onPress={clearCache}
        />
        <ServiceRow
          withBottomDivider
          description={t('advanced.support.crash.description')}
          label={t('advanced.support.crash.label')}
          style={tw`px-3`}
          suffixIcon="bomb"
          onPress={() => {
            throw new Error("Don't worry, this is a test crash!");
          }}
        />
        <ServiceRow
          label={t('advanced.support.reset.label')}
          loading={isResetting}
          style={tw`px-3`}
          suffixIcon="nuke"
          onPress={confirmReset}
        />

        <SectionTitle style={tw`mx-3 mt-6`} title={t('advanced.settings.title')} />

        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.introduction.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={settingsStore.hasSeenIntroduction}
            onValueChange={(value) => useSettingsStore.setState({ hasSeenIntroduction: value })}
          />
        </ServiceRow>
        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.hasLearnPullToRefresh.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={settingsStore.hasLearnPullToRefresh}
            onValueChange={(value) => useSettingsStore.setState({ hasLearnPullToRefresh: value })}
          />
        </ServiceRow>
        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.withNativePullToRefresh.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={settingsStore.withNativePullToRefresh}
            onValueChange={(value) => useSettingsStore.setState({ withNativePullToRefresh: value })}
          />
        </ServiceRow>
        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.withBottomSheetFullHeight.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={settingsStore.withBottomSheetFullHeight}
            onValueChange={(value) =>
              useSettingsStore.setState({ withBottomSheetFullHeight: value })
            }
          />
        </ServiceRow>
        {(hasVerticalBar || !isNil(settingsStore.withVerticalStatusBar)) && (
          <ServiceRow
            withBottomDivider
            label={t('advanced.settings.withVerticalStatusBar.label')}
            style={tw`px-3`}>
            <AppSwitch
              value={settingsStore.withVerticalStatusBar ?? false}
              onValueChange={(value) => useSettingsStore.setState({ withVerticalStatusBar: value })}
            />
          </ServiceRow>
        )}
        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.hasSeenBirthdayPresentAt.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={!isNil(settingsStore.hasSeenBirthdayPresentAt)}
            onValueChange={(value) =>
              useSettingsStore.setState({
                hasSeenBirthdayPresentAt: value ? dayjs().toISOString() : null,
              })
            }
          />
        </ServiceRow>

        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.hasReadOnboardingInstructionsAt.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={!isNil(settingsStore.hasReadOnboardingInstructionsAt)}
            onValueChange={(value) =>
              useSettingsStore.setState({
                hasReadOnboardingInstructionsAt: value ? dayjs().toISOString() : null,
              })
            }
          />
        </ServiceRow>
        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.hidePushNotificationsAlert.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={settingsStore.hidePushNotificationsAlert}
            onValueChange={(value) =>
              useSettingsStore.setState({ hidePushNotificationsAlert: value })
            }
          />
        </ServiceRow>
        <ServiceRow
          withBottomDivider
          label={t('advanced.settings.hasBeenInvitedToReview.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={settingsStore.hasBeenInvitedToReview}
            onValueChange={(value) => useSettingsStore.setState({ hasBeenInvitedToReview: value })}
          />
        </ServiceRow>

        <AppText style={tw`mx-3 mt-3 text-base font-normal leading-5 dark:text-gray-200`}>
          {t('advanced.settings.apiBaseUrl.label')}
        </AppText>
        <AppText style={tw`mx-3 text-sm font-normal text-slate-500 dark:text-neutral-500`}>
          {t('advanced.settings.apiBaseUrl.description')}
        </AppText>
        <AppTextField
          readOnly
          containerStyle={tw`mx-3 mt-2`}
          placeholder={HTTP.defaults.baseURL}
          value={settingsStore.apiBaseUrl ?? ''}
          onPress={() => apiBaseUrlBottomSheetRef.current?.open()}
        />
        <AppText style={tw`mx-3 text-base font-normal leading-5 dark:text-gray-200`}>
          {t('advanced.settings.pushNotificationsToken.label')}
        </AppText>
        <AppText style={tw`mx-3 text-sm font-normal text-slate-500 dark:text-neutral-500`}>
          {t('advanced.settings.pushNotificationsToken.description')}
        </AppText>
        <AppTextField
          readOnly
          containerStyle={tw`mx-3 mt-2`}
          value={notificationsStore.expoPushToken ?? ''}
          onPress={() => pushNotificationsTokenBottomSheetRef.current?.open()}
        />
        <AppText style={tw`mx-3 text-base font-normal leading-5 dark:text-gray-200`}>
          {t('advanced.settings.accessToken.label')}
        </AppText>
        <AppText style={tw`mx-3 text-sm font-normal text-slate-500 dark:text-neutral-500`}>
          {t('advanced.settings.accessToken.description')}
        </AppText>
        <AppTextField
          readOnly
          containerStyle={tw`mx-3 mt-2`}
          value={authStore.accessToken ?? ''}
          onPress={() => accessTokenBottomSheetRef.current?.open()}
        />
        <AppText style={tw`mx-3 text-base font-normal leading-5 dark:text-gray-200`}>
          {t('advanced.settings.refreshToken.label')}
        </AppText>
        <AppText style={tw`mx-3 text-sm font-normal text-slate-500 dark:text-neutral-500`}>
          {t('advanced.settings.refreshToken.description')}
        </AppText>
        <AppTextField
          readOnly
          containerStyle={tw`mx-3 mt-2`}
          value={authStore.refreshToken ?? ''}
          onPress={() => refreshTokenBottomSheetRef.current?.open()}
        />
        <Divider style={tw`mx-3`} />
        <ServiceRow
          description={t('advanced.support.switchTokensStorage.description')}
          label={t('advanced.support.switchTokensStorage.label')}
          style={tw`px-3`}>
          <AppSwitch
            value={settingsStore.areTokensInAsyncStorage}

            onValueChange={onSwitchAuthStorage}
          />
        </ServiceRow>
      </View>
      <TextFieldBottomSheet
        ref={apiBaseUrlBottomSheetRef}
        description={t('advanced.settings.apiBaseUrl.description')}
        keyboardType="url"
        placeholder={HTTP.defaults.baseURL}
        title={t('advanced.settings.apiBaseUrl.label')}
        value={settingsStore.apiBaseUrl}
        onConfirm={(value) => useSettingsStore.setState({ apiBaseUrl: value })}
      />
      <TextFieldBottomSheet
        ref={pushNotificationsTokenBottomSheetRef}
        description={t('advanced.settings.pushNotificationsToken.description')}
        title={t('advanced.settings.pushNotificationsToken.label')}
        value={notificationsStore.expoPushToken}
        onConfirm={(value) => useNotificationStore.setState({ expoPushToken: value })}
      />
      <TextFieldBottomSheet
        ref={accessTokenBottomSheetRef}
        description={t('advanced.settings.accessToken.description')}
        title={t('advanced.settings.accessToken.label')}
        value={authStore.accessToken}
        onConfirm={(value) => useAuthStore.setState({ accessToken: value })}
      />
      <TextFieldBottomSheet
        ref={refreshTokenBottomSheetRef}
        description={t('advanced.settings.refreshToken.description')}
        title={t('advanced.settings.refreshToken.label')}
        value={authStore.refreshToken}
        onConfirm={(value) => useAuthStore.setState({ refreshToken: value })}
      />
    </ServiceLayout>
  );
};

export default Advanced;
