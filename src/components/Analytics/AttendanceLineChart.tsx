import { mdiCheck, mdiChevronDown } from '@mdi/js';
import {
  Blur,
  Canvas,
  Circle,
  ColorMatrix,
  DashPathEffect,
  Group,
  Line,
  LinearGradient,
  matchFont,
  Paint,
  Path,
  Rect,
  RoundedRect,
  Shadow,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import dayjs from 'dayjs';
import { range } from 'lodash';
import { MorphIcon } from 'morphicons/react-native';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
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
  withSequence,
  withSpring,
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
const PULL_DISTANCE = 80;
const ARMED_PULL = 0.8;
const PULL_MIN_VELOCITY = 150;
const PULL_DIRECTION_RATIO = 2;
const GOOEY_MATRIX = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 18, -7];
const MIN_LENGTH = 7;
const YEAR_LABEL_Y = 14;

const CHEVRON_ICON = [
  ['path', { d: mdiChevronDown, fill: 'currentColor', stroke: 'none' }],
] as const;
const CHECK_ICON = [['path', { d: mdiCheck, fill: 'currentColor', stroke: 'none' }]] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

const labelAt = (firstTime: number, months: string[], offset: number) => {
  'worklet';
  const date = new Date(firstTime + Math.round(offset) * DAY_MS);
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};

const AttendanceLineChart = ({
  cumulative,
  first,
  offset,
  length,
  firstDay,
  lastDay,
  windowOffset,
  pointedDay,
  availableWidth,
  onScrubStart,
  onScrubEnd,
  onZoom,
  onDatesPress,
  renderHeader,
}: {
  cumulative: number[];
  first: string;
  offset: SharedValue<number>;
  length: number;
  firstDay: number;
  lastDay: number;
  windowOffset: number;
  pointedDay: SharedValue<number>;
  availableWidth: number;
  onScrubStart: () => void;
  onScrubEnd: (offset: number) => void;
  onZoom: (offset: number, length: number) => void;
  onDatesPress: () => void;
  renderHeader: () => ReactNode;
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

  const yearStarts = useMemo(
    () =>
      range(
        dayjs.utc(first).year(),
        dayjs
          .utc(first)
          .add(lastDay + 3 * length, 'day')
          .year() + 1,
      ).map((year) => ({ year, day: dayjs.utc(`${year}-01-01`).diff(dayjs.utc(first), 'day') })),
    [first, lastDay, length],
  );
  const yearFont = useMemo(() => matchFont({ fontSize: 11 }), []);

  const isDark = tw.prefixMatch('dark');
  const yearColor = (isDark ? tw.color('zinc-600') : tw.color('gray-400')) as string;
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

  const zoomLength = useSharedValue(length);
  const areaStart = useSharedValue(windowOffset);
  const areaLength = useSharedValue(length);
  useEffect(() => {
    areaStart.value = withSpring(windowOffset, { duration: 500, dampingRatio: 0.85 });
    areaLength.value = withSpring(length, { duration: 500, dampingRatio: 0.85 });
  }, [windowOffset, length, areaStart, areaLength]);

  const geometry = useDerivedValue(() => {
    const liveLength = zoomLength.value;
    const liveSpan = Math.max(liveLength - 1, 1);
    const step = Math.ceil(liveLength / MAX_POINTS);
    const points: number[] = [];
    for (let index = 0; index < liveLength; index++) {
      if (index === 0 || index % step === step - 1 || index === liveLength - 1) points.push(index);
    }
    const extra = width ? Math.ceil((bleed / width) * liveSpan) : 0;
    const bleedPoints = { before: [0], after: [liveLength - 1] };
    for (let day = -extra; day < 0; day += step) bleedPoints.before.splice(-1, 0, day);
    for (let day = liveLength - 1 + step; day < liveLength - 1 + extra; day += step) {
      bleedPoints.after.push(day);
    }
    bleedPoints.after.push(liveLength - 1 + extra);
    const start = offset.value;
    const previousStart = start - liveLength;
    const current = points.map((index) => trailingTotalAt(cumulative, start + index, liveLength));
    const previous = points.map((index) =>
      trailingTotalAt(cumulative, previousStart + index, liveLength),
    );
    const isPastDay = (day: number) => start + day <= lastDay + 0.5;
    const before = bleedPoints.before.map((day) =>
      trailingTotalAt(cumulative, start + day, liveLength),
    );
    const previousBefore = bleedPoints.before.map((day) =>
      trailingTotalAt(cumulative, previousStart + day, liveLength),
    );
    const afterDays = bleedPoints.after.filter(isPastDay);
    const after = afterDays.map((day) => trailingTotalAt(cumulative, start + day, liveLength));
    const previousAfter = bleedPoints.after.map((day) =>
      trailingTotalAt(cumulative, previousStart + day, liveLength),
    );
    const futureDays = [
      ...points.filter((day) => !isPastDay(day)),
      ...bleedPoints.after.filter((day) => !isPastDay(day)),
    ];
    const futureValues = futureDays.map((day) =>
      trailingTotalAt(cumulative, start + day, liveLength),
    );
    let max = 1;
    current.forEach((value, point) => {
      max = Math.max(max, value, previous[point]);
    });
    [...before, ...after, ...previousBefore, ...previousAfter, ...futureValues].forEach(
      (value) => (max = Math.max(max, value)),
    );
    const dayX = (day: number) => (day / liveSpan) * width;
    const toX = (point: number) => dayX(points[point]);
    const toY = (value: number) => yOf(value, max);

    const line = Skia.PathBuilder.Make();
    const area = Skia.PathBuilder.Make();
    const previousLine = Skia.PathBuilder.Make();
    let lastX = 0;
    let lastY = toY(current[0] ?? 0);
    current.forEach((value, point) => {
      const isPast = start + points[point] <= lastDay + 0.5;
      if (point) {
        if (isPast) {
          line.lineTo(toX(point), toY(value));
          lastX = toX(point);
          lastY = toY(value);
        }
        previousLine.lineTo(toX(point), toY(previous[point]));
      } else {
        line.moveTo(0, toY(value));
        previousLine.moveTo(0, toY(previous[point]));
      }
    });
    const areaFrom = Math.max(areaStart.value - start, -extra);
    const areaTo = Math.min(areaStart.value + areaLength.value - 1 - start, liveLength - 1 + extra);
    if (areaTo > areaFrom) {
      const areaY = (day: number) => toY(trailingTotalAt(cumulative, start + day, liveLength));
      area.moveTo(dayX(areaFrom), HEIGHT);
      for (let day = areaFrom; day < areaTo; day += step) area.lineTo(dayX(day), areaY(day));
      area.lineTo(dayX(areaTo), areaY(areaTo)).lineTo(dayX(areaTo), HEIGHT).close();
    }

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
    trace(faded, bleedPoints.before, before);
    trace(faded, afterDays, after);
    trace(previousFaded, bleedPoints.before, previousBefore);
    trace(previousFaded, bleedPoints.after, previousAfter);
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
  const yearMarkers = useDerivedValue(() => {
    const liveSpan = Math.max(zoomLength.value - 1, 1);
    const lines = Skia.PathBuilder.Make();
    const labels = Skia.PathBuilder.Make();
    yearStarts.forEach(({ year, day }) => {
      const x = ((day - offset.value) / liveSpan) * width;
      if (x < -bleed || x > width + bleed) return;
      lines.moveTo(x, YEAR_LABEL_Y + 6).lineTo(x, HEIGHT);
      const label = Skia.Path.MakeFromText(`${year}`, x + 4, YEAR_LABEL_Y, yearFont);
      if (label) labels.addPath(label);
    });
    return { lines: lines.detach(), labels: labels.detach() };
  });
  const yearLinesPath = useDerivedValue(() => yearMarkers.value.lines);
  const yearLabelsPath = useDerivedValue(() => yearMarkers.value.labels);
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
  const isPinching = useSharedValue(false);
  const pinchStart = useSharedValue({ length, offset: 0, ratio: 0 });
  const dotOpacity = useDerivedValue(() => (pointedDay.value >= 0 ? 1 : 0));
  const reveal = useSharedValue(0);
  useEffect(() => {
    if (zoomLength.value === length && reveal.value === 1) return;
    zoomLength.value = length;
    reveal.value = 0;
    reveal.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [length, reveal, zoomLength]);
  const fadedOpacity = useDerivedValue(() => reveal.value * 0.3);
  const previousFadedOpacity = useDerivedValue(() => reveal.value * 0.5);
  const endOpacity = useDerivedValue(
    () =>
      (isPinching.value ? 0 : 1) * (1 - dotOpacity.value) * clamp((reveal.value - 0.8) / 0.2, 0, 1),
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
  const endLabel = useDerivedValue(() =>
    labelAt(firstTime, months, offset.value + zoomLength.value - 1),
  );

  const below = useDerivedValue(() => pointerY.value > previousPointerY.value);
  const bubbleSize = useSharedValue({ width: 0, height: 0 });
  const bubbleLabel = useDerivedValue(() =>
    pointerIndex.value >= 0
      ? labelAt(firstTime, months, offset.value + indices[pointerIndex.value])
      : '',
  );
  const [isPullArmed, setPullArmed] = useState(false);
  const pull = useSharedValue(0);
  const pullOriginY = useSharedValue(-1);
  const detach = useSharedValue(0);
  const isArmed = useSharedValue(false);
  const iconPop = useSharedValue(1);
  const bubbleX = useDerivedValue(() =>
    clamp(
      pointerX.value - bubbleSize.value.width / 2,
      -bleed,
      Math.max(width + bleed - bubbleSize.value.width, -bleed),
    ),
  );
  const bubbleY = useDerivedValue(() =>
    below.value
      ? Math.min(pointerY.value + 12, HEIGHT - bubbleSize.value.height)
      : Math.max(pointerY.value - bubbleSize.value.height - 12, 0),
  );
  const bubbleRadius = useDerivedValue(() => bubbleSize.value.height / 2);
  const bubbleWidth = useDerivedValue(() => bubbleSize.value.width);
  const bubbleHeight = useDerivedValue(() => bubbleSize.value.height);
  const bubbleColor = (isDark ? tw.color('zinc-800') : tw.color('white')) as string;
  const dropRadius = useDerivedValue(() => 4 + 12 * pull.value);
  const dropX = useDerivedValue(() => bubbleX.value + bubbleSize.value.width / 2);
  const dropY = useDerivedValue(
    () =>
      bubbleY.value +
      bubbleSize.value.height / 2 +
      bubbleRadius.value +
      dropRadius.value +
      14 * pull.value -
      2 +
      detach.value,
  );
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: pointerOpacity.value,
    transform: [{ translateX: bubbleX.value }, { translateY: bubbleY.value }],
  }));
  const shiftIconStyle = useAnimatedStyle(() => ({
    opacity: pointerOpacity.value * clamp((pull.value - 0.4) / 0.4, 0, 1),
    transform: [
      { translateX: dropX.value - 8 },
      { translateY: dropY.value - 8 },
      { scale: clamp(pull.value / ARMED_PULL, 0, 1) * iconPop.value },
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

  const pinch = Gesture.Pinch()
    .onStart(({ focalX }) => {
      isPinching.value = true;
      pinchStart.value = {
        length: zoomLength.value,
        offset: offset.value,
        ratio: width ? clamp(focalX / width, 0, 1) : 1,
      };
      scheduleOnRN(onScrubStart);
    })
    .onUpdate(({ scale }) => {
      const { length: startLength, offset: startOffset, ratio } = pinchStart.value;
      const maxLength = Math.max(lastDay - firstDay + 1, MIN_LENGTH);
      const nextLength = clamp(Math.round(startLength / scale), MIN_LENGTH, maxLength);
      zoomLength.value = nextLength;
      offset.value = startOffset + ratio * (startLength - 1) - ratio * (nextLength - 1);
    })
    .onEnd(() => {
      const nextLength = zoomLength.value;
      const nextOffset = clamp(
        Math.round(offset.value),
        firstDay,
        Math.max(lastDay - nextLength + 1, firstDay),
      );
      offset.value = withTiming(nextOffset, { duration: 120 });
      scheduleOnRN(onZoom, nextOffset, nextLength);
    })
    .onFinalize(() => {
      isPinching.value = false;
    });

  const pan = Gesture.Pan()
    .maxPointers(1)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onBegin(({ x }) => {
      pull.value = 0;
      pullOriginY.value = -1;
      detach.value = 0;
      isArmed.value = false;
      pointerIndex.value = toPoint(x);
      pointedDay.value = indices[pointerIndex.value];
      scheduleOnRN(vibrate, HapticFeedbackType.Light);
    })
    .onStart(({ x }) => {
      isTouching.value = true;
      touchX.value = x;
    })
    .onUpdate(({ x, y, velocityX, velocityY }) => {
      if (
        pullOriginY.value < 0 &&
        velocityY > PULL_MIN_VELOCITY &&
        velocityY > PULL_DIRECTION_RATIO * Math.abs(velocityX)
      ) {
        pullOriginY.value = y;
      }
      if (pullOriginY.value >= 0 && y < pullOriginY.value) pullOriginY.value = -1;
      pull.value =
        pullOriginY.value < 0 ? 0 : 1 - Math.exp(-(y - pullOriginY.value) / PULL_DISTANCE);
      const armed = pull.value >= ARMED_PULL;
      if (armed !== isArmed.value) {
        isArmed.value = armed;
        scheduleOnRN(setPullArmed, armed);
        scheduleOnRN(vibrate, armed ? HapticFeedbackType.Medium : HapticFeedbackType.Light);
        detach.value = withSpring(armed ? 10 : 0, { damping: 8, stiffness: 260 });
        if (armed) iconPop.value = withSequence(withSpring(1.3), withSpring(1));
      }
      if (pullOriginY.value >= 0) return;
      touchX.value = x;
      const point = toPoint(x);
      if (point !== pointerIndex.value) scheduleOnRN(vibrate, HapticFeedbackType.Selection);
      pointerIndex.value = point;
      pointedDay.value = indices[pointerIndex.value];
    })
    .onFinalize(() => {
      const armed = isArmed.value;
      const day = pointerIndex.value >= 0 ? indices[pointerIndex.value] : -1;
      isArmed.value = false;
      scheduleOnRN(setPullArmed, false);
      pullOriginY.value = -1;
      pull.value = withSpring(0, { damping: 9, stiffness: 180 });
      detach.value = withSpring(0, { damping: 9, stiffness: 180 });
      isTouching.value = false;
      pointerIndex.value = -1;
      const start = offset.value;
      if (armed && day >= 0) {
        const wasEdgeScrolling = isEdgeScrolling.value;
        isEdgeScrolling.value = false;
        const shifted = Math.round(start) + day - length + 1;
        pointedDay.value = withTiming(length - 1, { duration: 300 }, (finished) => {
          if (finished) pointedDay.value = -1;
        });
        if (shifted === Math.round(start) && !wasEdgeScrolling) return;
        offset.value = withTiming(shifted, { duration: 300 });
        scheduleOnRN(onScrubEnd, shifted);
        return;
      }
      pointedDay.value = withTiming(
        clamp(lastDay - windowOffset, 0, length - 1),
        { duration: 350 },
        (finished) => {
          if (finished) pointedDay.value = -1;
        },
      );
      if (!isEdgeScrolling.value) return;
      isEdgeScrolling.value = false;
      offset.value = withTiming(windowOffset, { duration: 300 });
      scheduleOnRN(onScrubEnd, windowOffset);
    });

  useFrameCallback(({ timeSincePreviousFrame }) => {
    const x = touchX.value;
    if (!isTouching.value || pullOriginY.value >= 0 || !width || !timeSincePreviousFrame) return;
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
      <GestureDetector gesture={Gesture.Race(pinch, pan)}>
        <View
          style={[tw`relative w-full`, { height: HEIGHT }]}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
          <View style={tw`absolute inset-0`}>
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
                  <Path
                    color={yearColor}
                    path={yearLinesPath}
                    strokeWidth={1}
                    // eslint-disable-next-line tailwindcss/no-custom-classname
                    style="stroke">
                    <DashPathEffect intervals={[3, 3]} />
                  </Path>
                  <Path color={yearColor} path={yearLabelsPath} />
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
                  <Circle
                    color={lineColor}
                    cx={endX}
                    cy={endY}
                    opacity={endOpacity}
                    r={END_RADIUS}
                  />
                  <Circle
                    color={lineColor}
                    cx={pointerX}
                    cy={pointerY}
                    opacity={dotOpacity}
                    r={6}
                  />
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
          </View>
          {renderHeader()}
          {width > 0 && (
            <Canvas
              pointerEvents="none"
              style={[
                tw`absolute top-0`,
                { left: -bleed, width: width + 2 * bleed, height: HEIGHT + 64 },
              ]}>
              <Group
                layer={
                  <Paint>
                    <Shadow blur={6} color="rgba(0, 0, 0, 0.15)" dx={0} dy={2} />
                  </Paint>
                }
                opacity={pointerOpacity}
                transform={[{ translateX: bleed }]}>
                <Group
                  layer={
                    <Paint>
                      <Blur blur={5} />
                      <ColorMatrix matrix={GOOEY_MATRIX} />
                    </Paint>
                  }>
                  <RoundedRect
                    color={bubbleColor}
                    height={bubbleHeight}
                    r={bubbleRadius}
                    width={bubbleWidth}
                    x={bubbleX}
                    y={bubbleY}
                  />
                  <Circle color={bubbleColor} cx={dropX} cy={dropY} r={dropRadius} />
                </Group>
              </Group>
            </Canvas>
          )}
          <Animated.View
            pointerEvents="none"
            style={[tw`absolute left-0 top-0 px-3 py-1`, bubbleStyle]}
            onLayout={({ nativeEvent: { layout } }) => {
              bubbleSize.value = { width: layout.width, height: layout.height };
            }}>
            <ReanimatedText
              style={tw`text-sm font-medium text-slate-900 dark:text-gray-200`}
              text={bubbleLabel}
            />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[tw`absolute left-0 top-0`, shiftIconStyle]}>
            <MorphIcon
              color={(isDark ? tw.color('gray-200') : tw.color('slate-900')) as string}
              icon={isPullArmed ? CHECK_ICON : CHEVRON_ICON}
              size={16}
            />
          </Animated.View>
        </View>
      </GestureDetector>
      <DateRangeTimeline
        days={zoomLength}
        end={
          <ReanimatedText
            style={tw`text-base font-normal leading-5 text-slate-500 dark:text-neutral-400`}
            text={endLabel}
          />
        }
        start={
          <ReanimatedText
            style={tw`text-base font-normal leading-5 text-slate-500 dark:text-neutral-400`}
            text={startLabel}
          />
        }
        onPress={onDatesPress}
      />
    </View>
  );
};

export default AttendanceLineChart;
