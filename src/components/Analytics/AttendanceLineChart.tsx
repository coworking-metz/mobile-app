import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Line,
  LinearGradient,
  Path,
  Rect,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import dayjs from 'dayjs';
import { range } from 'lodash';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  Easing,
  SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import tw from 'twrnc';
import { trailingTotalAt } from '@/components/Analytics/period';
import { DateRangeTimeline } from '@/components/DateRangeBottomSheet';
import ReanimatedText from '@/components/ReanimatedText';
import { theme } from '@/helpers/colors';
import { HapticFeedbackType, vibrate } from '@/helpers/haptics';

const HEIGHT = 300;
const PADDING_TOP = 88;
const PADDING_BOTTOM = 8;
const GRID_COLUMNS = 6;
const yOf = (value: number, max: number) => {
  'worklet';
  return PADDING_TOP + (1 - value / max) * (HEIGHT - PADDING_TOP - PADDING_BOTTOM);
};
const MAX_BLEED = 96;
const END_RADIUS = 5;
const GRID_ROWS = 4;
const MAX_POINTS = 400;
const EDGE_WIDTH = 32;
const EDGE_SPEED = 0.5;

const DAY_MS = 24 * 60 * 60 * 1000;

const labelAt = (firstTime: number, months: string[], offset: number) => {
  'worklet';
  const date = new Date(firstTime + Math.round(offset) * DAY_MS);
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};

const DateLink = ({ label, onPress }: { label: SharedValue<string>; onPress: () => void }) => (
  <Pressable hitSlop={8} style={({ pressed }) => pressed && tw`opacity-60`} onPress={onPress}>
    <ReanimatedText style={tw`text-base font-normal leading-5 text-amber-500`} text={label} />
  </Pressable>
);

const AttendanceLineChart = ({
  cumulative,
  first,
  offset,
  length,
  firstDay,
  lastDay,
  pointedDay,
  availableWidth,
  onScrubStart,
  onScrubEnd,
  onDatesPress,
}: {
  cumulative: number[];
  first: string;
  offset: SharedValue<number>;
  length: number;
  firstDay: number;
  lastDay: number;
  pointedDay: SharedValue<number>;
  availableWidth: number;
  onScrubStart: () => void;
  onScrubEnd: (offset: number) => void;
  onDatesPress: () => void;
}) => {
  const [width, setWidth] = useState(0);
  const pointerIndex = useSharedValue(-1);
  const touchX = useSharedValue(0);
  const isTouching = useSharedValue(false);
  const isEdgeScrolling = useSharedValue(false);
  const firstTime = dayjs.utc(first).valueOf();
  const locale = dayjs.locale();
  const months = useMemo(
    () => range(12).map((month) => dayjs().locale(locale).month(month).format('MMM')),
    [locale],
  );

  const isDark = tw.prefixMatch('dark');
  const lineColor = (isDark ? tw.color('gray-200') : theme.charlestonGreen) as string;
  const previousColor = (isDark ? tw.color('zinc-500') : tw.color('gray-300')) as string;
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';
  const backgroundColor = (isDark ? tw.color('zinc-900') : tw.color('gray-50')) as string;
  const bleed = width ? clamp((availableWidth - width) / 2, 0, MAX_BLEED) : 0;

  const indices = useMemo(() => {
    const step = Math.ceil(length / MAX_POINTS);
    return range(length).filter(
      (index) => index === 0 || index % step === step - 1 || index === length - 1,
    );
  }, [length]);
  const span = Math.max(length - 1, 1);
  const bleedDays = useMemo(() => {
    const step = Math.ceil(length / MAX_POINTS);
    const extra = width ? Math.ceil((bleed / width) * span) : 0;
    return {
      before: [...range(-extra, 0, step), 0],
      after: [
        length - 1,
        ...range(length - 1 + step, length - 1 + extra, step),
        length - 1 + extra,
      ],
    };
  }, [length, width, bleed, span]);

  const geometry = useDerivedValue(() => {
    const start = offset.value;
    const previousStart = start - length;
    const current = indices.map((index) => trailingTotalAt(cumulative, start + index, length));
    const previous = indices.map((index) =>
      trailingTotalAt(cumulative, previousStart + index, length),
    );
    const isPastDay = (day: number) => start + day <= lastDay + 0.5;
    const before = bleedDays.before.map((day) => trailingTotalAt(cumulative, start + day, length));
    const previousBefore = bleedDays.before.map((day) =>
      trailingTotalAt(cumulative, previousStart + day, length),
    );
    const afterDays = bleedDays.after.filter(isPastDay);
    const after = afterDays.map((day) => trailingTotalAt(cumulative, start + day, length));
    const previousAfter = bleedDays.after.map((day) =>
      trailingTotalAt(cumulative, previousStart + day, length),
    );
    const futureDays = [
      ...indices.filter((day) => !isPastDay(day)),
      ...bleedDays.after.filter((day) => !isPastDay(day)),
    ];
    const futureValues = futureDays.map((day) => trailingTotalAt(cumulative, start + day, length));
    let max = 1;
    current.forEach((value, point) => {
      max = Math.max(max, value, previous[point]);
    });
    [...before, ...after, ...previousBefore, ...previousAfter, ...futureValues].forEach(
      (value) => (max = Math.max(max, value)),
    );
    const dayX = (day: number) => (day / span) * width;
    const toX = (point: number) => dayX(indices[point]);
    const toY = (value: number) => yOf(value, max);

    const line = Skia.PathBuilder.Make();
    const area = Skia.PathBuilder.Make();
    const previousLine = Skia.PathBuilder.Make();
    let lastX = 0;
    let lastY = toY(current[0] ?? 0);
    current.forEach((value, point) => {
      const isPast = start + indices[point] <= lastDay + 0.5;
      if (point) {
        if (isPast) {
          line.lineTo(toX(point), toY(value));
          area.lineTo(toX(point), toY(value));
          lastX = toX(point);
          lastY = toY(value);
        }
        previousLine.lineTo(toX(point), toY(previous[point]));
      } else {
        line.moveTo(0, toY(value));
        area.moveTo(0, HEIGHT).lineTo(0, toY(value));
        previousLine.moveTo(0, toY(previous[point]));
      }
    });
    area.lineTo(lastX, HEIGHT).close();

    const faded = Skia.PathBuilder.Make();
    const previousFaded = Skia.PathBuilder.Make();
    const future = Skia.PathBuilder.Make();
    const trace = (
      path: ReturnType<typeof Skia.PathBuilder.Make>,
      days: number[],
      values: number[],
    ) =>
      days.forEach((day, point) => {
        if (point) path.lineTo(dayX(day), toY(values[point]));
        else path.moveTo(dayX(day), toY(values[point]));
      });
    trace(faded, bleedDays.before, before);
    trace(faded, afterDays, after);
    trace(previousFaded, bleedDays.before, previousBefore);
    trace(previousFaded, bleedDays.after, previousAfter);
    const lastPastDay = afterDays.length > 1 ? afterDays[afterDays.length - 1] : null;
    if (futureDays.length) {
      future.moveTo(
        lastPastDay !== null ? dayX(lastPastDay) : lastX,
        lastPastDay !== null ? toY(after[after.length - 1]) : lastY,
      );
      futureDays.forEach((day, point) => future.lineTo(dayX(day), toY(futureValues[point])));
    }

    return {
      faded: faded.detach(),
      previousFaded: previousFaded.detach(),
      future: future.detach(),
      line: line.detach(),
      area: area.detach(),
      previous: previousLine.detach(),
      max,
      lastX,
      lastY,
    };
  });
  const linePath = useDerivedValue(() => geometry.value.line);
  const areaPath = useDerivedValue(() => geometry.value.area);
  const previousPath = useDerivedValue(() => geometry.value.previous);
  const fadedPath = useDerivedValue(() => geometry.value.faded);
  const previousFadedPath = useDerivedValue(() => geometry.value.previousFaded);
  const futurePath = useDerivedValue(() => geometry.value.future);

  const pointerX = useDerivedValue(() => (Math.max(pointedDay.value, 0) / span) * width);
  const pointerTop = useDerivedValue(() => ({ x: pointerX.value, y: 0 }));
  const pointerBottom = useDerivedValue(() => ({ x: pointerX.value, y: HEIGHT }));
  const pointerY = useDerivedValue(() =>
    yOf(
      trailingTotalAt(cumulative, offset.value + Math.max(pointedDay.value, 0), length),
      geometry.value.max,
    ),
  );
  const previousPointerY = useDerivedValue(() =>
    yOf(
      trailingTotalAt(cumulative, offset.value - length + Math.max(pointedDay.value, 0), length),
      geometry.value.max,
    ),
  );
  const pointerOpacity = useDerivedValue(() => (pointerIndex.value >= 0 ? 1 : 0));
  const pointerLineOpacity = useDerivedValue(() => pointerOpacity.value * 0.4);
  const dotOpacity = useDerivedValue(() => (pointedDay.value >= 0 ? 1 : 0));
  const reveal = useSharedValue(0);
  useEffect(() => {
    reveal.value = 0;
    reveal.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [length, reveal]);
  const fadedOpacity = useDerivedValue(() => reveal.value * 0.3);
  const previousFadedOpacity = useDerivedValue(() => reveal.value * 0.5);
  const endOpacity = useDerivedValue(
    () => (1 - dotOpacity.value) * clamp((reveal.value - 0.8) / 0.2, 0, 1),
  );
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(
      withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [pulse, reduceMotion]);
  const pulseRadius = useDerivedValue(() => END_RADIUS + pulse.value * 12);
  const pulseOpacity = useDerivedValue(() => (1 - pulse.value) * 0.4 * endOpacity.value);
  const endX = useDerivedValue(() => geometry.value.lastX);
  const endY = useDerivedValue(() => geometry.value.lastY);
  const restDay = useDerivedValue(() => clamp(lastDay - offset.value, 0, length - 1));
  const previousEndX = useDerivedValue(() => (restDay.value / span) * width);
  const previousEndY = useDerivedValue(() =>
    yOf(
      trailingTotalAt(cumulative, offset.value - length + restDay.value, length),
      geometry.value.max,
    ),
  );
  const startLabel = useDerivedValue(() => labelAt(firstTime, months, offset.value));
  const endLabel = useDerivedValue(() => labelAt(firstTime, months, offset.value + length - 1));

  const below = useDerivedValue(() => pointerY.value > previousPointerY.value);
  const bubbleSize = useSharedValue({ width: 0, height: 0 });
  const bubbleLabel = useDerivedValue(() =>
    pointerIndex.value >= 0
      ? labelAt(firstTime, months, offset.value + indices[pointerIndex.value])
      : '',
  );
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: pointerOpacity.value,
    transform: [
      {
        translateX: clamp(
          pointerX.value - bubbleSize.value.width / 2,
          -bleed,
          Math.max(width + bleed - bubbleSize.value.width, -bleed),
        ),
      },
      {
        translateY: below.value
          ? Math.min(pointerY.value + 12, HEIGHT - bubbleSize.value.height)
          : Math.max(pointerY.value - bubbleSize.value.height - 12, 0),
      },
    ],
  }));

  const toPoint = (x: number) => {
    'worklet';
    const day = width ? (x / width) * span : 0;
    let nearest = 0;
    indices.forEach((index, point) => {
      if (Math.abs(index - day) < Math.abs(indices[nearest] - day)) nearest = point;
    });
    return nearest;
  };

  const gesture = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onBegin(({ x }) => {
      pointerIndex.value = toPoint(x);
      pointedDay.value = indices[pointerIndex.value];
      scheduleOnRN(vibrate, HapticFeedbackType.Light);
    })
    .onStart(({ x }) => {
      isTouching.value = true;
      touchX.value = x;
    })
    .onUpdate(({ x }) => {
      touchX.value = x;
      pointerIndex.value = toPoint(x);
      pointedDay.value = indices[pointerIndex.value];
    })
    .onFinalize(() => {
      isTouching.value = false;
      pointerIndex.value = -1;
      const start = offset.value;
      const target = !isEdgeScrolling.value
        ? start
        : start > lastDay
          ? lastDay - length + 1
          : start < firstDay
            ? firstDay
            : Math.round(start);
      const endDay = clamp(lastDay - target, 0, length - 1);
      pointedDay.value = withTiming(endDay, { duration: 350 }, (finished) => {
        if (finished) pointedDay.value = -1;
      });
      if (!isEdgeScrolling.value) return;
      isEdgeScrolling.value = false;
      offset.value = withTiming(target, { duration: target === Math.round(start) ? 120 : 300 });
      scheduleOnRN(onScrubEnd, target);
    });

  useFrameCallback(({ timeSincePreviousFrame }) => {
    const x = touchX.value;
    if (!isTouching.value || !width || !timeSincePreviousFrame) return;
    const depth =
      x < EDGE_WIDTH
        ? (x - EDGE_WIDTH) / EDGE_WIDTH
        : x > width - EDGE_WIDTH
          ? (x - width + EDGE_WIDTH) / EDGE_WIDTH
          : 0;
    if (!depth) return;
    const speed = Math.sign(depth) * Math.min(depth * depth, 1) * length * EDGE_SPEED;
    const next = clamp(
      offset.value + (speed * timeSincePreviousFrame) / 1000,
      firstDay - 2 * length,
      lastDay + 2 * length,
    );
    if (next === offset.value) return;
    if (!isEdgeScrolling.value) {
      isEdgeScrolling.value = true;
      scheduleOnRN(onScrubStart);
    }
    offset.value = next;
  });

  return (
    <View style={tw`flex w-full flex-col gap-2`}>
      <GestureDetector gesture={gesture}>
        <View
          style={[tw`relative w-full`, { height: HEIGHT }]}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
          {width > 0 && (
            <Canvas
              style={[
                tw`absolute top-0`,
                { left: -bleed, width: width + 2 * bleed, height: HEIGHT },
              ]}>
              <Group transform={[{ translateX: bleed }]}>
                {range(1, GRID_COLUMNS).map((column) => (
                  <Line
                    color={gridColor}
                    key={`column-${column}`}
                    p1={vec((column * width) / GRID_COLUMNS, 0)}
                    p2={vec((column * width) / GRID_COLUMNS, HEIGHT)}
                  />
                ))}
                {range(1, GRID_ROWS + 1).map((row) => (
                  <Line
                    color={gridColor}
                    key={`row-${row}`}
                    p1={vec(-bleed, (row * HEIGHT) / (GRID_ROWS + 1))}
                    p2={vec(width + bleed, (row * HEIGHT) / (GRID_ROWS + 1))}
                  />
                ))}
                <Path opacity={reveal} path={areaPath}>
                  <LinearGradient
                    colors={[`${lineColor}33`, `${lineColor}00`]}
                    end={vec(0, HEIGHT)}
                    start={vec(0, 0)}
                  />
                </Path>
                <Path
                  color={previousColor}
                  opacity={previousFadedOpacity}
                  path={previousFadedPath}
                  strokeWidth={2}
                  // eslint-disable-next-line tailwindcss/no-custom-classname
                  style="stroke"
                />
                <Path
                  color={lineColor}
                  opacity={fadedOpacity}
                  path={fadedPath}
                  strokeJoin="round"
                  strokeWidth={2.5}
                  // eslint-disable-next-line tailwindcss/no-custom-classname
                  style="stroke"
                />
                <Path
                  color={lineColor}
                  opacity={fadedOpacity}
                  path={futurePath}
                  strokeWidth={2}
                  // eslint-disable-next-line tailwindcss/no-custom-classname
                  style="stroke">
                  <DashPathEffect intervals={[4, 4]} />
                </Path>
                <Path
                  color={previousColor}
                  end={reveal}
                  path={previousPath}
                  strokeWidth={2}
                  // eslint-disable-next-line tailwindcss/no-custom-classname
                  style="stroke"
                />
                <Path
                  color={lineColor}
                  end={reveal}
                  path={linePath}
                  strokeJoin="round"
                  strokeWidth={2.5}
                  // eslint-disable-next-line tailwindcss/no-custom-classname
                  style="stroke"
                />
                <Line
                  color={lineColor}
                  opacity={pointerLineOpacity}
                  p1={pointerTop}
                  p2={pointerBottom}
                  strokeWidth={1}
                />
                <Circle
                  color={previousColor}
                  cx={previousEndX}
                  cy={previousEndY}
                  opacity={endOpacity}
                  r={4}
                  strokeWidth={2}
                  // eslint-disable-next-line tailwindcss/no-custom-classname
                  style="stroke"
                />
                <Circle
                  color={previousColor}
                  cx={pointerX}
                  cy={previousPointerY}
                  opacity={dotOpacity}
                  r={5}
                />
                <Circle
                  color={lineColor}
                  cx={endX}
                  cy={endY}
                  opacity={pulseOpacity}
                  r={pulseRadius}
                />
                <Circle color={lineColor} cx={endX} cy={endY} opacity={endOpacity} r={END_RADIUS} />
                <Circle color={lineColor} cx={pointerX} cy={pointerY} opacity={dotOpacity} r={6} />
              </Group>
              {bleed > END_RADIUS && (
                <>
                  <Rect height={HEIGHT} width={bleed - END_RADIUS} x={0} y={0}>
                    <LinearGradient
                      colors={[backgroundColor, `${backgroundColor}00`]}
                      end={vec(bleed - END_RADIUS, 0)}
                      start={vec(0, 0)}
                    />
                  </Rect>
                  <Rect
                    height={HEIGHT}
                    width={bleed - END_RADIUS}
                    x={width + bleed + END_RADIUS}
                    y={0}>
                    <LinearGradient
                      colors={[`${backgroundColor}00`, backgroundColor]}
                      end={vec(width + 2 * bleed, 0)}
                      start={vec(width + bleed + END_RADIUS, 0)}
                    />
                  </Rect>
                </>
              )}
            </Canvas>
          )}
          <Animated.View
            pointerEvents="none"
            style={[
              tw`absolute left-0 top-0 rounded-full bg-white px-3 py-1 shadow-md dark:bg-zinc-800`,
              bubbleStyle,
            ]}
            onLayout={({ nativeEvent: { layout } }) => {
              bubbleSize.value = { width: layout.width, height: layout.height };
            }}>
            <ReanimatedText
              style={tw`text-sm font-medium text-slate-900 dark:text-gray-200`}
              text={bubbleLabel}
            />
          </Animated.View>
        </View>
      </GestureDetector>
      <DateRangeTimeline
        days={length}
        end={<DateLink label={endLabel} onPress={onDatesPress} />}
        labelStyle={tw`bg-gray-50 dark:bg-zinc-900`}
        start={<DateLink label={startLabel} onPress={onDatesPress} />}
      />
    </View>
  );
};

export default AttendanceLineChart;
