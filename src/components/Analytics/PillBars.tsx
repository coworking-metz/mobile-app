import Color from 'color';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import Animated, { CSSTransitionProperties } from 'react-native-reanimated';
import tw from 'twrnc';
import AppIcon from '@/components/AppIcon';
import AppNumberFlow from '@/components/AppNumberFlow';
import AppText from '@/components/AppText';
import { theme } from '@/helpers/colors';

export type PillBar = {
  label: string;
  value: number;
  innerValue?: number;
  details?: { label: string; color: string }[];
  onPress?: () => void;
};

const WIDTH_TRANSITION: CSSTransitionProperties = {
  transitionProperty: 'width',
  transitionDuration: 400,
  transitionTimingFunction: 'ease-out',
};

export const barColors = (dark: boolean) => ({
  outer: (dark ? tw.color('zinc-500') : tw.color('gray-300')) as string,
  inner: dark
    ? Color(tw.color('gray-200'))
        .mix(Color(tw.color('zinc-800')), 0.25)
        .hex()
    : Color(theme.charlestonGreen).mix(Color('white'), 0.25).hex(),
});

const PILL_HEIGHT = 24;

const pillWidth = (value: number, max: number, trackWidth: number) =>
  value > 0 ? Math.max(PILL_HEIGHT, Math.min(1, value / max) * trackWidth) : 0;

const PillBars = ({
  bars,
  loading = false,
  max = Math.max(...bars.map(({ value }) => value), 0),
}: {
  bars: PillBar[];
  loading?: boolean;
  max?: number;
}) => {
  const { i18n } = useTranslation();
  const [trackWidth, setTrackWidth] = useState(0);
  const [labelWidth, setLabelWidth] = useState(0);
  const colors = barColors(tw.prefixMatch('dark'));
  const maxInnerValue = Math.max(...bars.map(({ innerValue = 0 }) => innerValue), 0);
  const starredIndex =
    maxInnerValue > 0 ? bars.findIndex(({ innerValue }) => innerValue === maxInnerValue) : -1;

  return (
    <View style={tw`flex flex-col gap-3`}>
      {bars.map(({ label, value, innerValue = 0, details, onPress }, index) => {
        const outerWidth = pillWidth(value, max, trackWidth);
        const innerWidth = trackWidth
          ? Math.max(PILL_HEIGHT, pillWidth(innerValue, max, trackWidth))
          : 0;
        return (
          <Pressable
            disabled={!onPress}
            key={`bar-${index}`}
            style={({ pressed }) => [
              tw`flex flex-row items-start gap-2`,
              pressed && tw`opacity-60`,
            ]}
            onPress={onPress}>
            <AppText
              numberOfLines={1}
              style={[
                tw`h-6 text-sm capitalize leading-6 text-slate-500 dark:text-neutral-400`,
                { minWidth: labelWidth },
              ]}
              onLayout={({ nativeEvent }) =>
                setLabelWidth((width) => Math.max(width, Math.ceil(nativeEvent.layout.width)))
              }>
              {label}
            </AppText>
            <View style={tw`flex grow basis-0 flex-col gap-1`}>
              <View
                style={tw`relative h-6 overflow-hidden rounded-full bg-gray-100 dark:bg-zinc-700`}
                onLayout={
                  index === 0
                    ? ({ nativeEvent }) => setTrackWidth(nativeEvent.layout.width)
                    : undefined
                }>
                <Animated.View
                  style={[
                    tw`absolute inset-y-0 left-0 items-end justify-center rounded-full pr-2`,
                    { width: outerWidth, backgroundColor: colors.outer },
                    WIDTH_TRANSITION,
                  ]}
                />
                <Animated.View
                  style={[
                    tw`absolute inset-y-0 left-0 items-end justify-center rounded-full pr-2`,
                    { width: innerWidth, backgroundColor: colors.inner },
                    WIDTH_TRANSITION,
                  ]}>
                  <AppNumberFlow
                    loading={loading}
                    locales={[i18n.language]}
                    style={tw`text-[10px] font-semibold text-white dark:text-zinc-900`}
                    value={Math.round(innerValue)}
                  />
                </Animated.View>
                {index === starredIndex && (
                  <AppIcon
                    color={tw.color('amber-500')}
                    icon="star"
                    size={14}
                    style={tw`absolute right-2 top-[5px]`}
                  />
                )}
              </View>
              {details?.length ? (
                <View style={tw`flex flex-row flex-wrap gap-x-3 gap-y-0.5 px-3`}>
                  {details.map((detail) => (
                    <View key={detail.label} style={tw`flex flex-row items-center gap-1.5`}>
                      <View style={[tw`size-2 rounded-full`, { backgroundColor: detail.color }]} />
                      <AppText style={tw`text-xs text-slate-500 dark:text-neutral-400`}>
                        {detail.label}
                      </AppText>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
};

export default PillBars;
