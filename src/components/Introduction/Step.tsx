import { isNil } from 'lodash';
import { Children, cloneElement, type ReactNode, useMemo, useState } from 'react';
import { type LayoutChangeEvent, StyleProp, View, ViewStyle } from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import tw from 'twrnc';
import useAppScreen from '@/helpers/screen';

// a bit more than WIDE_SCREEN_WIDTH: two columns need more room than settings
const INTRODUCTION_WIDE_SCREEN_WIDTH = 688;

export const useIsWideIntroduction = () => useAppScreen().width >= INTRODUCTION_WIDE_SCREEN_WIDTH;

const Step = ({
  animationValue,
  children,
  actionHeight,
  contentContainerStyle,
}: {
  children: React.ReactNode;
  animationValue: SharedValue<number>;
  actionHeight?: number;
  contentContainerStyle?: StyleProp<ViewStyle>;
}) => {
  const isWide = useIsWideIntroduction();
  const [scrollContainerHeight, setScrollContainerHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);

  const maskStyle = useAnimatedStyle(() => {
    const zIndex = Math.round(interpolate(animationValue.value, [-1, 0, 1], [300, 0, -300]));

    const maskBackgroundColor = interpolateColor(
      animationValue.value,
      [-1, 0, 1],
      ['transparent', 'transparent', 'transparent'],
    );

    return {
      maskBackgroundColor,
      zIndex,
    };
  }, [animationValue]);

  const clonedChildren = useMemo(() => {
    if (!scrollContainerHeight) return null;
    return Children.map(children, (el: ReactNode) => {
      return cloneElement(el as never, {
        containerHeight: scrollContainerHeight - (actionHeight ?? 0),
      });
    });
  }, [children, scrollContainerHeight, actionHeight]);

  const paddingBottom = useMemo(() => {
    if (
      !actionHeight ||
      !contentHeight ||
      !scrollContainerHeight ||
      contentHeight <= scrollContainerHeight - actionHeight
    )
      return null;
    return Math.min(contentHeight - (scrollContainerHeight - actionHeight), actionHeight) + 16;
  }, [actionHeight, contentHeight, scrollContainerHeight]);

  return (
    <View style={tw`absolute size-full`}>
      <Animated.ScrollView
        contentContainerStyle={[
          tw`mx-auto w-full max-w-md pt-4`,
          // animation left, text right
          isWide && [
            tw`max-w-4xl flex-row`,
            { minHeight: scrollContainerHeight - (actionHeight ?? 0) },
          ],
          contentContainerStyle,
          !isNil(paddingBottom) ? { paddingBottom } : tw`pb-4`,
        ]}
        horizontal={false}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={(width, height) => {
          setContentHeight(height);
        }}
        onLayout={({ nativeEvent }: LayoutChangeEvent) =>
          setScrollContainerHeight(nativeEvent.layout.height)
        }>
        <Animated.View style={[maskStyle, tw`absolute size-full`]} />
        {clonedChildren}
      </Animated.ScrollView>
    </View>
  );
};

export default Step;
