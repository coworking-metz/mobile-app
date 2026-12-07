import { isNil } from 'lodash';
import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInRight, FadeOutLeft, useReducedMotion } from 'react-native-reanimated';
import tw from 'twrnc';
import BikingIsCoolAnimation from '@/components/Animations/BikingIsCoolAnimation';
import RollingCarAnimation from '@/components/Animations/RollingCarAnimation';
import WalkingChickenAnimation from '@/components/Animations/WalkingChickenAnimation';
import AppAlert from '@/components/AppAlert';
import AppText from '@/components/AppText';
import CommutingModeSegmentedControl from '@/components/CommutingModeSegmentedControl';
import { useIsWideIntroduction } from '@/components/Introduction/Step';
import { CommutingMode } from '@/helpers/commute';
import useSettingsStore from '@/stores/settings';

const IntroductionServicesStep = ({
  containerHeight,
}: {
  active: boolean;
  containerHeight?: number;
}) => {
  const { t } = useTranslation();
  const isWide = useIsWideIntroduction();
  const reduceMotion = useReducedMotion();

  const settingsStore = useSettingsStore();

  return (
    <>
      <View
        style={tw.style(
          `relative flex w-full flex-col items-center justify-end self-center overflow-visible`,
          !isNil(containerHeight) && {
            height: isWide ? containerHeight : containerHeight / 2,
          },
          isWide && `grow basis-0 justify-center`,
        )}>
        {settingsStore.commutingMode === CommutingMode.ON_FOOT ? (
          <Animated.View
            entering={FadeInRight.duration(750)}
            exiting={FadeOutLeft.duration(300)}
            style={tw`-mb-8 h-64 w-full`}>
            <WalkingChickenAnimation
              loop
              autoPlay={!reduceMotion}
              progress={reduceMotion ? 1 : 0.5}
              style={tw`size-full`}
            />
          </Animated.View>
        ) : null}
        {settingsStore.commutingMode === CommutingMode.CYCLING ? (
          <Animated.View
            entering={FadeInRight.duration(750)}
            exiting={FadeOutLeft.duration(300)}
            style={tw`size-full max-h-[14.5rem]`}>
            <BikingIsCoolAnimation
              loop
              autoPlay={!reduceMotion}
              progress={reduceMotion ? 1 : 0.5}
              style={tw`size-full`}
            />
          </Animated.View>
        ) : null}
        {settingsStore.commutingMode === CommutingMode.DRIVING ? (
          <Animated.View
            entering={FadeInRight.duration(750)}
            exiting={FadeOutLeft.duration(300)}
            style={tw`-mb-32 h-96 w-full`}>
            <RollingCarAnimation
              loop
              autoPlay={!reduceMotion}
              progress={reduceMotion ? 1 : 0.5}
              style={tw`size-full -scale-x-100`}
            />
          </Animated.View>
        ) : null}
      </View>

      <View
        style={tw.style(
          `mt-4 flex flex-col justify-start self-stretch`,
          isWide && `mt-0 grow basis-0`,
          // fixed offset so text starts at the same height on every step
          isWide && !isNil(containerHeight) && { paddingTop: containerHeight / 4 },
        )}>
        <AppText
          style={tw`mx-6 text-left text-4xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
          {t('introduction.services.title')}
        </AppText>
        <AppText
          style={tw`mx-6 mt-4 text-left text-base font-normal text-slate-500 dark:text-neutral-500`}>
          {t('introduction.services.description')}
        </AppText>
        <View style={tw`mx-6 mt-4`}>
          <CommutingModeSegmentedControl />
        </View>

        <AppAlert style={tw`mx-6 mt-4`} type="info">
          <Trans
            components={[
              <AppText key="emphasis" style={tw`font-medium text-slate-900 dark:text-gray-200`} />,
            ]}
            defaults={t(
              `introduction.services.commute.byCommutingMode.${settingsStore.commutingMode}.description`,
            )}
            parent={AppText}
            style={tw`min-h-20 shrink grow basis-0 text-left text-base font-normal text-slate-500 dark:text-neutral-500`}
          />
        </AppAlert>
      </View>
    </>
  );
};

export default IntroductionServicesStep;
