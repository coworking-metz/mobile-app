import * as Clipboard from 'expo-clipboard';
import React, {
  forwardRef,
  ForwardRefRenderFunction,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { type KeyboardTypeOptions } from 'react-native';
import tw from 'twrnc';
import AppBottomSheet, { AppBottomSheetRef } from '@/components/AppBottomSheet';
import AppRoundedButton from '@/components/AppRoundedButton';
import AppText from '@/components/AppText';
import AppTextButton from '@/components/AppTextButton';
import AppTextField from '@/components/AppTextField';
import useNoticeStore from '@/stores/notice';
import useToastStore, { TOAST_SUCCESS_TIMEOUT } from '@/stores/toast';

type TextFieldBottomSheetProps = {
  title: string;
  description: string;
  value: string | null;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  onConfirm: (value: string | null) => void;
};

const TextFieldBottomSheet: ForwardRefRenderFunction<
  AppBottomSheetRef,
  TextFieldBottomSheetProps
> = (
  { title, description, value, placeholder, keyboardType = 'default', onConfirm },
  forwardedRef,
) => {
  const { t } = useTranslation();
  const toastStore = useToastStore();
  const noticeStore = useNoticeStore();
  const bottomSheetRef = useRef<AppBottomSheetRef>(null);
  const [draft, setDraft] = useState('');

  useImperativeHandle(forwardedRef, () => ({
    open: () => {
      setDraft(value ?? '');
      bottomSheetRef.current?.open();
    },
    close: () => bottomSheetRef.current?.close(),
  }));

  return (
    <AppBottomSheet ref={bottomSheetRef} style={tw`flex flex-col p-6`}>
      <AppText
        style={tw`text-center text-xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {title}
      </AppText>
      <AppText
        style={tw`mt-4 w-full text-left text-base font-normal text-slate-500 dark:text-neutral-500`}>
        {description}
      </AppText>
      <AppTextField
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        containerStyle={tw`mt-4`}
        keyboardType={keyboardType}
        placeholder={placeholder}
        value={draft}
        onChangeText={setDraft}
      />
      <AppRoundedButton
        label={t('actions.apply')}
        style={tw`mt-2 w-full max-w-sm self-center`}
        suffixIcon="check"
        onPress={() => {
          onConfirm(draft.trim() || null);
          bottomSheetRef.current?.close();
        }}
      />
      <AppTextButton
        style={tw`mx-auto mt-4 w-full max-w-sm`}
        suffixIcon="content-copy"
        onPress={() =>
          Clipboard.setStringAsync(draft)
            .then(() => {
              toastStore.add({
                message: t('advanced.onCopyToClipboard.success'),
                type: 'success',
                timeout: TOAST_SUCCESS_TIMEOUT,
              });
            })
            .catch((error) =>
              noticeStore.addError(error, { title: t('advanced.onCopyToClipboard.fail') }),
            )
        }>
        <AppText style={tw`text-base font-medium text-slate-900 dark:text-gray-200`}>
          {t('actions.copy')}
        </AppText>
      </AppTextButton>
    </AppBottomSheet>
  );
};

export default forwardRef(TextFieldBottomSheet);
