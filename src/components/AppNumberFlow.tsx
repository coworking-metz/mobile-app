import { NumberFlow } from 'number-flow-react-native';
import { ComponentProps, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import tw from 'twrnc';
import AppText from '@/components/AppText';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { withAppFontFamily } from '@/helpers/text';

/**
 * NumberFlow with a skeleton laid over the number only while loading: prefix and suffix stay readable.
 * Affixes are rendered by NumberFlow itself (same metrics as the digits, so they line up);
 * invisible copies measure them to know where the number sits.
 */
const AppNumberFlow = ({
  loading = false,
  style,
  prefix,
  suffix,
  ...props
}: ComponentProps<typeof NumberFlow> & { loading?: boolean }) => {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [prefixWidth, setPrefixWidth] = useState(0);
  const [suffixWidth, setSuffixWidth] = useState(0);
  const numberStyle = StyleSheet.flatten(withAppFontFamily(style)) ?? undefined;
  const measureStyle = [style, tw`absolute opacity-0`];
  const numberWidth = size.width - prefixWidth - suffixWidth;

  return (
    // as tall as an AppText line with the same style, so rows keep the spacing of plain texts
    <View style={[tw`relative flex flex-row items-center`, { minHeight: numberStyle?.lineHeight }]}>
      <View onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}>
        <NumberFlow prefix={prefix} style={numberStyle} suffix={suffix} {...props} />
      </View>
      {prefix ? (
        <AppText
          pointerEvents="none"
          style={measureStyle}
          onLayout={({ nativeEvent }) => setPrefixWidth(nativeEvent.layout.width)}>
          {prefix}
        </AppText>
      ) : null}
      {suffix ? (
        <AppText
          pointerEvents="none"
          style={measureStyle}
          onLayout={({ nativeEvent }) => setSuffixWidth(nativeEvent.layout.width)}>
          {suffix}
        </AppText>
      ) : null}
      {loading && numberWidth > 0 && (
        <Animated.View
          entering={FadeIn}
          exiting={FadeOut}
          pointerEvents="none"
          style={[
            tw`absolute inset-y-0 justify-center`,
            { left: prefixWidth, width: numberWidth },
          ]}>
          {/* the whole line: digits sit low in it, a shorter centered skeleton lets them show below */}
          <LoadingSkeleton height={size.height} radius={6} width={numberWidth} />
        </Animated.View>
      )}
    </View>
  );
};

export default AppNumberFlow;
