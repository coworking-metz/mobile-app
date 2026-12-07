import { Pressable, View } from 'react-native';
import Animated, { CSSTransitionProperties } from 'react-native-reanimated';
import tw from 'twrnc';
import { percent } from '@/components/Analytics/period';
import AppText from '@/components/AppText';

export type PillBar = {
  label: string;
  value: number; // light pill
  innerValue?: number; // strong pill drawn over the light one, expected <= value
  onPress?: () => void;
};

const HEIGHT_TRANSITION: CSSTransitionProperties = {
  transitionProperty: 'height',
  transitionDuration: 400,
  transitionTimingFunction: 'ease-out',
};

/** Height of a pill: kept at 0% when empty rather than unmounted, so it can grow from the bottom */
const pillHeight = (value: number, max: number) =>
  value > 0 ? percent(Math.min(1, value / max), 20) : '0%';

/**
 * Rounded bars (fixed radius, whatever their width) over a full-height track, all scaled on `max` (the highest value by default).
 * Empty values only show their track. Heights animate when the values change.
 */
const PillBars = ({
  bars,
  max = Math.max(...bars.map(({ value }) => value), 0),
}: {
  bars: PillBar[];
  max?: number;
}) => {
  return (
    <View style={tw`flex flex-row items-end gap-1.5`}>
      {bars.map(({ label, value, innerValue = 0, onPress }, index) => (
        <Pressable
          disabled={!onPress}
          key={`bar-${index}`}
          style={({ pressed }) => [
            tw`flex grow basis-0 flex-col items-center gap-1`,
            pressed && tw`opacity-60`,
          ]}
          onPress={onPress}>
          <View
            style={tw`relative h-24 w-full overflow-hidden rounded-3xl bg-gray-100 dark:bg-zinc-700`}>
            <Animated.View
              style={[
                tw`absolute inset-x-0 bottom-0 rounded-3xl bg-amber-200 dark:bg-amber-900`,
                { height: pillHeight(value, max) },
                HEIGHT_TRANSITION,
              ]}
            />
            <Animated.View
              style={[
                tw`absolute inset-x-0 bottom-0 rounded-3xl bg-amber-500`,
                { height: pillHeight(innerValue, max) },
                HEIGHT_TRANSITION,
              ]}
            />
          </View>
          <AppText
            numberOfLines={1}
            style={tw`text-[11px] capitalize text-slate-500 dark:text-neutral-400`}>
            {label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
};

export default PillBars;
