import { useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import tw from 'twrnc';
import AppGlassView from '@/components/AppGlassView';

const MIN_THUMB_WIDTH = 56; // still easy to grab on a long history

const Grip = () => <View style={tw`h-4 w-0.5 rounded-full bg-slate-500 dark:bg-gray-200`} />;

/**
 * Track of the whole history with a thumb for the window. Dragging writes the window start
 * straight into `offset` on the UI thread (React only hears about the start and the release).
 */
const RangeScrubber = ({
  total,
  length,
  offset,
  onDragStart,
  onCommit,
}: {
  total: number; // days in the history
  length: number; // days in the window
  offset: SharedValue<number>; // days between the history start and the window start
  onDragStart: () => void;
  onCommit: (offset: number) => void; // whole days, on release
}) => {
  const [width, setWidth] = useState(0);
  const thumbWidth = Math.min(width, Math.max(MIN_THUMB_WIDTH, (width * length) / total));
  const travel = Math.max(width - thumbWidth, 0);
  const maxOffset = Math.max(total - length, 0);
  const startOffset = useSharedValue(0);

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
      // settle on a whole day
      const day = Math.round(offset.value);
      offset.value = withTiming(day, { duration: 120 });
      scheduleOnRN(onCommit, day);
    });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: maxOffset ? (clamp(offset.value, 0, maxOffset) / maxOffset) * travel : 0 },
    ],
  }));

  return (
    <View
      style={tw`relative h-10 w-full rounded-full bg-gray-200 dark:bg-zinc-800`}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width > 0 && (
        <GestureDetector gesture={gesture}>
          <Animated.View
            hitSlop={{ top: 8, bottom: 8 }}
            style={[tw`absolute inset-y-0 left-0`, { width: thumbWidth }, thumbStyle]}>
            <AppGlassView
              interactive
              radius={20}
              style={tw`flex size-full flex-row items-center justify-between overflow-hidden rounded-full px-2`}>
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
