import React, { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import tw from 'twrnc';
import { theme } from '@/helpers/colors';

// Fill layer shrinks and fades out when the square empties, and back in when it refills.
const GaugeSquare = ({ isFilled, active }: { isFilled: boolean; active: boolean }) => {
  const reducedMotion = useReducedMotion();
  const fill = useSharedValue(isFilled ? 1 : 0);

  useEffect(() => {
    const target = isFilled ? 1 : 0;
    fill.value = reducedMotion
      ? target
      : withTiming(target, { duration: 300, easing: Easing.out(Easing.cubic) });
  }, [isFilled, reducedMotion]);

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fill.value,
    transform: [{ scale: fill.value }],
  }));

  return (
    <View style={tw`size-2 rounded-sm bg-gray-300 dark:bg-neutral-700`}>
      <Animated.View
        style={[
          tw`absolute inset-0 rounded-sm`,
          active ? { backgroundColor: theme.miramonYellow } : tw`bg-gray-700 dark:bg-neutral-300`,
          fillStyle,
        ]}
      />
    </View>
  );
};

const DurationGauge = ({
  count,
  filled,
  active,
  style,
}: {
  count: number;
  filled: number;
  active: boolean;
  style?: StyleProp<ViewStyle>;
}) => {
  return (
    <View style={[tw`flex flex-row items-center justify-center gap-1`, style]}>
      {Array.from({ length: count }, (_, i) => (
        <GaugeSquare active={active} isFilled={i < filled} key={i} />
      ))}
    </View>
  );
};

export default DurationGauge;
