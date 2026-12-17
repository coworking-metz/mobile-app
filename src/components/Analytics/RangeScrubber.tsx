import { isLiquidGlassSupported } from '@callstack/liquid-glass';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { BlurTargetView } from 'expo-blur';
import { range } from 'lodash';
import { useMemo, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import tw from 'twrnc';
import { trailingTotalAt } from '@/components/Analytics/period';
import AppGlassView from '@/components/AppGlassView';

const MIN_THUMB_WIDTH = 56;
const HEIGHT = 40;
const PREVIEW_DAYS = 30;
const PREVIEW_INSET_Y = 8;

const Grip = () => <View style={tw`h-4 w-0.5 rounded-full bg-slate-500 dark:bg-gray-200`} />;

const RangeScrubber = ({
  total,
  length,
  cumulative,
  offset,
  onDragStart,
  onCommit,
}: {
  total: number;
  length: number;
  cumulative: number[];
  offset: SharedValue<number>;
  onDragStart: () => void;
  onCommit: (offset: number) => void;
}) => {
  const [width, setWidth] = useState(0);
  const blurTarget = useRef<ViewInstance | null>(null);
  const thumbWidth = Math.min(width, Math.max(MIN_THUMB_WIDTH, (width * length) / total));
  const travel = Math.max(width - thumbWidth, 0);
  const maxOffset = Math.max(total - length, 0);
  const startOffset = useSharedValue(0);

  const preview = useMemo(() => {
    const path = Skia.PathBuilder.Make();
    const points = Math.max(2, Math.round(width / 3));
    if (!width || total < 2) return path.detach();
    const values = range(points).map((index) =>
      trailingTotalAt(cumulative, Math.round((index / (points - 1)) * (total - 1)), PREVIEW_DAYS),
    );
    const max = Math.max(...values, 1);
    values.forEach((value, index) => {
      const x = (index / (points - 1)) * width;
      const y = HEIGHT - PREVIEW_INSET_Y - (value / max) * (HEIGHT - 2 * PREVIEW_INSET_Y);
      if (index) path.lineTo(x, y);
      else path.moveTo(x, y);
    });
    return path.detach();
  }, [cumulative, total, width]);

  const gesture = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      startOffset.value = offset.value;
      scheduleOnRN(onDragStart);
    })
    .onUpdate(({ translationX }) => {
      if (!travel) return;
      offset.value = clamp(startOffset.value + (translationX / travel) * maxOffset, 0, maxOffset);
    })
    .onFinalize(() => {
      const day = Math.round(offset.value);
      offset.value = withTiming(day, { duration: 120 });
      scheduleOnRN(onCommit, day);
    });

  const thumbX = useDerivedValue(() =>
    maxOffset ? (clamp(offset.value, 0, maxOffset) / maxOffset) * travel : 0,
  );
  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: thumbX.value }] }));

  return (
    <View
      style={tw`relative h-10 w-full`}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <BlurTargetView
        ref={blurTarget}
        pointerEvents="none"
        style={tw`absolute inset-0 overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800`}>
        {width > 0 && (
          <Canvas style={[tw`absolute inset-0`, { height: HEIGHT }]}>
            <Path
              color={
                (tw.prefixMatch('dark') ? tw.color('zinc-500') : tw.color('gray-400')) as string
              }
              path={preview}
              strokeJoin="round"
              strokeWidth={1.5}
              // eslint-disable-next-line tailwindcss/no-custom-classname
              style="stroke"
            />
          </Canvas>
        )}
      </BlurTargetView>
      {width > 0 && (
        <GestureDetector gesture={gesture}>
          <Animated.View
            hitSlop={{ top: 8, bottom: 8 }}
            style={[tw`absolute inset-y-0 left-0`, { width: thumbWidth }, thumbStyle]}>
            <AppGlassView
              interactive
              blurTarget={blurTarget}
              effect="clear"
              radius={isLiquidGlassSupported ? 20 : 90}
              style={[
                tw`flex size-full flex-row items-center justify-between rounded-full px-2`,
                !isLiquidGlassSupported &&
                  tw`overflow-hidden border-[0.5px] border-gray-300 dark:border-gray-700`,
              ]}>
              <Grip />
              <Grip />
            </AppGlassView>
          </Animated.View>
        </GestureDetector>
      )}
    </View>
  );
};

export default RangeScrubber;
