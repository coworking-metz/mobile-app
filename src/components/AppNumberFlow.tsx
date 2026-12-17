import { NumberFlow } from 'number-flow-react-native';
import { ComponentProps, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import tw from 'twrnc';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { withAppFontFamily } from '@/helpers/text';

const AppNumberFlow = ({
  loading = false,
  style,
  prefix,
  suffix,
  ...props
}: ComponentProps<typeof NumberFlow> & { loading?: boolean }) => {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const numberStyle = StyleSheet.flatten(withAppFontFamily(style)) ?? undefined;
  const numberWidth = size.width;

  return (
    <View style={[tw`relative flex flex-row items-center`, { minHeight: numberStyle?.lineHeight }]}>
      <View onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}>
        <NumberFlow prefix={prefix} style={numberStyle} suffix={suffix} {...props} />
      </View>
      {loading && numberWidth > 0 && (
        <Animated.View
          entering={FadeIn}
          exiting={FadeOut}
          pointerEvents="none"
          style={[tw`absolute inset-y-0 justify-center`, { left: 0, width: numberWidth }]}>
          <LoadingSkeleton height={size.height} radius={6} width={numberWidth} />
        </Animated.View>
      )}
    </View>
  );
};

export default AppNumberFlow;
