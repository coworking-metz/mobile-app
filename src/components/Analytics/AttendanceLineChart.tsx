import { Canvas, Circle, Line, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia';
import dayjs from 'dayjs';
import { range } from 'lodash';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import tw from 'twrnc';
import { trendStyle } from '@/components/Analytics/AnalyticsCard';
import { formatNumber } from '@/components/Analytics/AttendanceCards';
import { DATE_FORMAT, totalAt } from '@/components/Analytics/period';
import AppText from '@/components/AppText';
import ReanimatedText from '@/components/ReanimatedText';
import { theme } from '@/helpers/colors';
import { HapticFeedbackType, vibrate } from '@/helpers/haptics';

const HEIGHT = 300;
const PADDING_TOP = 24;
const PADDING_BOTTOM = 8;
const GRID_COLUMNS = 6;
const GRID_ROWS = 4;
// up to a year, one point per day; beyond, one every few days
const MAX_POINTS = 400;
const EDGE_WIDTH = 32; // holding the pointer this close to an edge slides the window
const EDGE_SPEED = 0.5; // windows per second, deep into the edge

const formatDelta = (delta: number) =>
  delta ? `${delta > 0 ? '▲' : '▼'} ${formatNumber(Math.abs(delta))}` : '=';

/** Date of a history offset, also before or after it */
const dateAt = (dates: string[], first: string, offset: number) =>
  dates[offset] ?? dayjs(first).add(offset, 'day').format(DATE_FORMAT);

/** Label of a history offset from labels formatted once, worklet-safe */
export const labelAt = (labels: string[], offset: number) => {
  'worklet';
  return labels[Math.min(Math.max(Math.round(offset), 0), labels.length - 1)] ?? '';
};

/**
 * Cumulative days spent over a window of the history, the previous window in grey behind.
 * Drawn on the UI thread from `offset` (window start in days, fractional while sliding),
 * so moving the window never goes through React. Dragging horizontally shows a day's values.
 */
const AttendanceLineChart = ({
  cumulative,
  dates,
  labels,
  first,
  offset,
  length,
  lastDay,
  withPrevious,
  title,
  onScrubStart,
  onScrubEnd,
}: {
  cumulative: number[]; // cumulative days spent, one per day of the history
  dates: string[]; // YYYY-MM-DD, one per day of the history
  labels: string[]; // "D MMM YYYY", one per day of the history
  first: string; // first day of the history
  offset: SharedValue<number>;
  length: number; // days in the window
  lastDay: number; // history offset of today: the current line stops there, the window may go past it
  withPrevious: boolean;
  title: string;
  onScrubStart: () => void; // the pointer started moving the window, at an edge
  onScrubEnd: (offset: number) => void; // whole days, on release
}) => {
  const [width, setWidth] = useState(0);
  const pointerIndex = useSharedValue(-1);
  // x keeps updating outside the chart (negative past its left edge), hence a separate flag
  const touchX = useSharedValue(0);
  const isTouching = useSharedValue(false);
  const isEdgeScrolling = useSharedValue(false);
  const maxOffset = Math.max(cumulative.length - length, 0);

  const isDark = tw.prefixMatch('dark');
  const lineColor = (isDark ? tw.color('gray-200') : theme.charlestonGreen) as string;
  const previousColor = (isDark ? tw.color('zinc-500') : tw.color('gray-300')) as string;
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';

  // days of the window drawn as points
  const indices = useMemo(() => {
    const step = Math.ceil(length / MAX_POINTS);
    return range(length).filter(
      (index) => index === 0 || index % step === step - 1 || index === length - 1,
    );
  }, [length]);
  const span = Math.max(length - 1, 1);

  const geometry = useDerivedValue(() => {
    const start = offset.value;
    const previousStart = start - length;
    const base = totalAt(cumulative, start - 1);
    const previousBase = totalAt(cumulative, previousStart - 1);
    const current = indices.map((index) => totalAt(cumulative, start + index) - base);
    const previous = indices.map(
      (index) => totalAt(cumulative, previousStart + index) - previousBase,
    );
    const max = Math.max(
      current[current.length - 1] ?? 0,
      withPrevious ? (previous[previous.length - 1] ?? 0) : 0,
      1,
    );
    const toX = (point: number) => (indices[point] / span) * width;
    const toY = (value: number) =>
      PADDING_TOP + (1 - value / max) * (HEIGHT - PADDING_TOP - PADDING_BOTTOM);

    const line = Skia.PathBuilder.Make();
    const area = Skia.PathBuilder.Make();
    const previousLine = Skia.PathBuilder.Make();
    let lastX = 0;
    current.forEach((value, point) => {
      const isPast = start + indices[point] <= lastDay + 0.5;
      if (point) {
        if (isPast) {
          line.lineTo(toX(point), toY(value));
          area.lineTo(toX(point), toY(value));
          lastX = toX(point);
        }
        previousLine.lineTo(toX(point), toY(previous[point]));
      } else {
        line.moveTo(0, toY(value));
        area.moveTo(0, HEIGHT).lineTo(0, toY(value));
        previousLine.moveTo(0, toY(previous[point]));
      }
    });
    area.lineTo(lastX, HEIGHT).close();
    return {
      line: line.detach(),
      area: area.detach(),
      previous: previousLine.detach(),
      ys: current.map(toY),
    };
  });
  const linePath = useDerivedValue(() => geometry.value.line);
  const areaPath = useDerivedValue(() => geometry.value.area);
  const previousPath = useDerivedValue(() => geometry.value.previous);

  const pointerX = useDerivedValue(
    () => ((indices[Math.max(pointerIndex.value, 0)] ?? 0) / span) * width,
  );
  const pointerTop = useDerivedValue(() => ({ x: pointerX.value, y: 0 }));
  const pointerBottom = useDerivedValue(() => ({ x: pointerX.value, y: HEIGHT }));
  const pointerY = useDerivedValue(() => geometry.value.ys[Math.max(pointerIndex.value, 0)] ?? 0);
  const pointerOpacity = useDerivedValue(() => (pointerIndex.value >= 0 ? 1 : 0));
  const startLabel = useDerivedValue(() => labelAt(labels, offset.value));
  const endLabel = useDerivedValue(() => labelAt(labels, offset.value + length - 1));

  // nearest drawn point to a touch
  const toPoint = (x: number) => {
    'worklet';
    const day = width ? (x / width) * span : 0;
    let nearest = 0;
    indices.forEach((index, point) => {
      if (Math.abs(index - day) < Math.abs(indices[nearest] - day)) nearest = point;
    });
    return nearest;
  };

  // horizontal only, so the screen still scrolls vertically over the chart
  const gesture = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    // pointer and tooltip from the touch down; a vertical scroll fails the gesture and hides them
    .onBegin(({ x }) => {
      pointerIndex.value = toPoint(x);
      scheduleOnRN(vibrate, HapticFeedbackType.Light);
    })
    // edges slide the window only once dragging horizontally, not on a touch meant to scroll
    .onStart(({ x }) => {
      isTouching.value = true;
      touchX.value = x;
    })
    .onUpdate(({ x }) => {
      touchX.value = x;
      pointerIndex.value = toPoint(x);
    })
    .onFinalize(() => {
      isTouching.value = false;
      pointerIndex.value = -1;
      if (!isEdgeScrolling.value) return;
      // settle on a whole day, as the scrubber does
      isEdgeScrolling.value = false;
      const day = Math.round(offset.value);
      offset.value = withTiming(day, { duration: 120 });
      scheduleOnRN(onScrubEnd, day);
    });

  // holding the pointer near an edge (or past it, outside the chart) slides the window that way,
  // faster the deeper, up to EDGE_SPEED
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
    const next = clamp(offset.value + (speed * timeSincePreviousFrame) / 1000, 0, maxOffset);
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
            <Canvas style={{ width, height: HEIGHT }}>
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
                  p1={vec(0, (row * HEIGHT) / (GRID_ROWS + 1))}
                  p2={vec(width, (row * HEIGHT) / (GRID_ROWS + 1))}
                />
              ))}
              <Path path={areaPath}>
                <LinearGradient
                  colors={[`${lineColor}33`, `${lineColor}00`]}
                  end={vec(0, HEIGHT)}
                  start={vec(0, 0)}
                />
              </Path>
              {withPrevious && (
                <Path
                  color={previousColor}
                  path={previousPath}
                  strokeWidth={2}
                  // eslint-disable-next-line tailwindcss/no-custom-classname
                  style="stroke"
                />
              )}
              <Path
                color={lineColor}
                path={linePath}
                strokeJoin="round"
                strokeWidth={2.5}
                // eslint-disable-next-line tailwindcss/no-custom-classname
                style="stroke"
              />
              <Line
                color={lineColor}
                opacity={pointerOpacity}
                p1={pointerTop}
                p2={pointerBottom}
                strokeWidth={1}
              />
              <Circle
                color={lineColor}
                cx={pointerX}
                cy={pointerY}
                opacity={pointerOpacity}
                r={6}
              />
            </Canvas>
          )}
          <ChartTooltip
            cumulative={cumulative}
            dates={dates}
            first={first}
            indices={indices}
            length={length}
            offset={offset}
            pointerIndex={pointerIndex}
            pointerX={pointerX}
            title={title}
            width={width}
            withPrevious={withPrevious}
          />
        </View>
      </GestureDetector>
      <View style={tw`flex flex-row justify-between px-1`}>
        <ReanimatedText
          style={tw`text-sm text-slate-500 dark:text-neutral-400`}
          text={startLabel}
        />
        <ReanimatedText style={tw`text-sm text-slate-500 dark:text-neutral-400`} text={endLabel} />
      </View>
    </View>
  );
};

/**
 * Values of the pointed day, against the same day of the previous window.
 * Its own component: following the pointed day (and the window while it slides at an edge)
 * re-renders only the tooltip, not the chart.
 */
const ChartTooltip = ({
  pointerIndex,
  pointerX,
  offset,
  width,
  indices,
  cumulative,
  dates,
  first,
  length,
  title,
  withPrevious,
}: {
  pointerIndex: SharedValue<number>;
  pointerX: SharedValue<number>;
  offset: SharedValue<number>;
  width: number;
  indices: number[];
  cumulative: number[];
  dates: string[];
  first: string;
  length: number;
  title: string;
  withPrevious: boolean;
}) => {
  const [selected, setSelected] = useState<{ point: number; day: number } | null>(null);
  const tooltipWidth = useSharedValue(0);

  // the text changes with the pointed day only, not on every frame
  useAnimatedReaction(
    () => (pointerIndex.value >= 0 ? `${pointerIndex.value}:${Math.round(offset.value)}` : ''),
    (key, previousKey) => {
      if (key === previousKey) return;
      scheduleOnRN(
        setSelected,
        key ? { point: pointerIndex.value, day: Math.round(offset.value) } : null,
      );
    },
  );

  const tooltipStyle = useAnimatedStyle(() => ({
    opacity: pointerIndex.value >= 0 ? 1 : 0,
    transform: [
      {
        translateX: Math.min(
          Math.max(pointerX.value - tooltipWidth.value / 2, 0),
          Math.max(width - tooltipWidth.value, 0),
        ),
      },
    ],
  }));

  const tooltip = selected
    ? (() => {
        const index = indices[selected.point] ?? 0;
        const start = selected.day;
        const previousStart = start - length;
        return {
          date: dateAt(dates, first, start + index),
          value: totalAt(cumulative, start + index) - totalAt(cumulative, start - 1),
          previousDate: dateAt(dates, first, previousStart + index),
          previousValue:
            totalAt(cumulative, previousStart + index) - totalAt(cumulative, previousStart - 1),
        };
      })()
    : null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        tw`absolute left-0 top-0 flex min-w-40 flex-col gap-1 rounded-2xl bg-white px-4 py-3 shadow-md dark:bg-zinc-800`,
        tooltipStyle,
      ]}
      onLayout={({ nativeEvent }) => {
        tooltipWidth.value = nativeEvent.layout.width;
      }}>
      {tooltip && (
        <>
          <View style={tw`flex flex-row items-center justify-between gap-4`}>
            <AppText style={tw`text-base font-medium text-slate-900 dark:text-gray-200`}>
              {title}
            </AppText>
            {withPrevious && (
              <AppText
                style={[
                  tw`text-base font-medium`,
                  trendStyle(tooltip.value - tooltip.previousValue),
                ]}>
                {formatDelta(tooltip.value - tooltip.previousValue)}
              </AppText>
            )}
          </View>
          <TooltipLine date={tooltip.date} value={tooltip.value} />
          {withPrevious && (
            <TooltipLine date={tooltip.previousDate} value={tooltip.previousValue} />
          )}
        </>
      )}
    </Animated.View>
  );
};

const TooltipLine = ({ date, value }: { date: string; value: number }) => (
  <View style={tw`flex flex-row justify-between gap-4`}>
    <AppText style={tw`text-sm text-slate-500 dark:text-neutral-400`}>
      {dayjs(date).format('D MMM YYYY')}
    </AppText>
    <AppText style={tw`text-sm text-slate-500 dark:text-neutral-400`}>
      {formatNumber(value)}
    </AppText>
  </View>
);

export default AttendanceLineChart;
