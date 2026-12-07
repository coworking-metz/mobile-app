import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import tw from 'twrnc';

const STROKE_WIDTH = 36;
const GAP = 6; // visible space between two segments, in points

/** Point of the top half circle at a fraction of it, from left (0) to right (1) */
const pointAt = (cx: number, cy: number, radius: number, fraction: number) => {
  const angle = Math.PI * (1 - fraction);
  return `${cx + radius * Math.cos(angle)} ${cy - radius * Math.sin(angle)}`;
};

/** Half donut whose segments have rounded ends, sized to the available width */
const HalfGauge = ({ segments }: { segments: { value: number; color: string }[] }) => {
  const [width, setWidth] = useState(0);
  const visible = segments.filter(({ value }) => value > 0);
  const total = visible.reduce((sum, { value }) => sum + value, 0);
  const radius = (width - STROKE_WIDTH) / 2;
  const cx = width / 2;
  const cy = radius + STROKE_WIDTH / 2;
  // round caps overflow each end by half the stroke: leave room for them and the gap
  const joinFraction = (STROKE_WIDTH + GAP) / (Math.PI * radius) / 2;

  let start = 0;
  const arcs = visible.map(({ value, color }, index) => {
    const end = start + value / total;
    const from = index === 0 ? 0 : start + joinFraction;
    const to = index === visible.length - 1 ? 1 : end - joinFraction;
    start = end;
    return {
      color,
      d: `M ${pointAt(cx, cy, radius, from)} A ${radius} ${radius} 0 0 1 ${pointAt(cx, cy, radius, Math.max(to, from))}`,
    };
  });

  return (
    <View
      style={[tw`w-full`, { height: width / 2 + STROKE_WIDTH / 2 }]}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg height={width / 2 + STROKE_WIDTH / 2} width={width}>
          {arcs.length ? (
            arcs.map(({ d, color }, index) => (
              <Path
                d={d}
                fill="none"
                key={`arc-${index}`}
                stroke={color}
                strokeLinecap="round"
                strokeWidth={STROKE_WIDTH}
              />
            ))
          ) : (
            <Path
              d={`M ${pointAt(cx, cy, radius, 0)} A ${radius} ${radius} 0 0 1 ${pointAt(cx, cy, radius, 1)}`}
              fill="none"
              stroke={tw.prefixMatch('dark') ? tw.color('zinc-700') : tw.color('gray-100')}
              strokeLinecap="round"
              strokeWidth={STROKE_WIDTH}
            />
          )}
        </Svg>
      )}
    </View>
  );
};

export default HalfGauge;
