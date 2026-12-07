import { isNil } from 'lodash';
import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import tw from 'twrnc';
import WorkingGirlOnComputerAnimation from '@/components/Animations/WorkingGirlOnComputerAnimation';
import AppText from '@/components/AppText';
import { useIsWideIntroduction } from '@/components/Introduction/Step';
import ThemePicker from '@/components/Settings/ThemePicker';
import { useAppTheme } from '@/context/theme';

const IntroductionActivityStep = ({
  containerHeight,
}: {
  active: boolean;
  containerHeight?: number;
}) => {
  const { t } = useTranslation();
  const isWide = useIsWideIntroduction();
  const { selectTheme } = useAppTheme();
  const reduceMotion = useReducedMotion();

  return (
    <>
      <View
        style={tw.style(
          `relative flex w-[375px] flex-col items-center justify-end self-center overflow-visible`,
          !isNil(containerHeight) && {
            height: isWide ? containerHeight : containerHeight / 2,
          },
          isWide && `grow basis-0 justify-center`,
        )}>
        <WorkingGirlOnComputerAnimation
          loop
          autoPlay={!reduceMotion}
          progress={reduceMotion ? 1 : 0}
          style={tw`mb-6 size-full max-h-60`}
        />
      </View>

      <View
        style={tw.style(
          `mt-4 flex flex-col justify-start self-stretch`,
          isWide && `mt-0 grow basis-0`,
          // fixed offset so text starts at the same height on every step
          isWide && !isNil(containerHeight) && { paddingTop: containerHeight / 4 },
        )}>
        <AppText
          style={tw`mx-6 text-4xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
          {t('introduction.activity.title')}
        </AppText>
        <Trans
          components={[
            <AppText key="emphasis" style={tw`font-medium text-slate-900 dark:text-gray-200`} />,
          ]}
          defaults={t('introduction.activity.description')}
          parent={AppText}
          style={tw`mx-6 mt-4 text-left text-base font-normal text-slate-500 dark:text-neutral-500`}
        />
        <View style={tw`w-full`}>
          <ThemePicker style={tw`mx-3 px-3`} onPress={selectTheme} />
        </View>
      </View>
    </>
  );
};

export default IntroductionActivityStep;
