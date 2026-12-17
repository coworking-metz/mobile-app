import { Canvas, PaintStyle, Picture, Rect, Shader, Skia } from '@shopify/react-native-skia';
import dayjs, { type Dayjs } from 'dayjs';
import { capitalize, chunk, range } from 'lodash';
import { ComponentRef, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorSchemeName,
  Pressable,
  ScrollView,
  StyleProp,
  View,
  ViewStyle,
  useColorScheme,
} from 'react-native';
import {
  cancelAnimation,
  Easing,
  SharedValue,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import tw from 'twrnc';
import AppText from '@/components/AppText';
import { theme } from '@/helpers/colors';
import { DATE_FORMAT } from '@/helpers/date';
import { ApiAnalyticsPeriod, ApiMemberActivity } from '@/services/api/members';

export const SQUARE_SIZE = 20;
export const SQUARE_GAP = 1;

export const getActivityColor = ({
  value,
  type,
  coverage,
}: Pick<ApiMemberActivity, 'value' | 'type' | 'coverage'>) => {
  if (coverage?.debt?.value) {
    return coverage.debt.value > 0.5 ? `${tw.color('red-700')}` : `${tw.color('red-300')}`;
  }
  if (type === 'subscription') {
    return value >= 1 ? theme.meatBrown : theme.peachYellow;
  }
  return value >= 1 ? theme.blueCrayola : theme.babyBlueEyes;
};

export const formatHeatmapMonth = (date: dayjs.ConfigType) =>
  capitalize(dayjs(date).format('MMMM'));

export const getEmptyActivityColor = (colorScheme?: ColorSchemeName | null) =>
  colorScheme === 'dark' ? `rgba(255, 255, 255, 0.1)` : `rgba(128, 128, 128, 0.1)`;

const CELL = SQUARE_SIZE;
const GAP = SQUARE_GAP;
const COLUMN = CELL + GAP;
const DEFAULT_INSET = 16;
const MARGIN = COLUMN;
const WEEKS_PER_CANVAS = 53;
const YEAR_BORDER_WIDTH = 1;
const GRID_HEIGHT = 7 * CELL + 6 * GAP;

export const HEATMAP_HEIGHT = 48 + GRID_HEIGHT;

const PULSE = Skia.RuntimeEffect.Make(`
uniform float phase;
uniform float strength;
uniform float column;
uniform float offset;

half4 main(float2 position) {
  float2 cell = floor(position / column);
  float wave = 0.5 + 0.5 * cos(6.2831853 * (phase - (cell.x + offset + cell.y) * 0.04));
  return half4(1.0 - strength * 0.6 * wave);
}
`)!;

const HeatmapCanvas = ({
  weeks,
  last,
  period,
  selectedDate,
  activityByDate,
  offset,
  phase,
  strength,
  onDayPress,
}: {
  weeks: Dayjs[];
  last: string;
  period?: ApiAnalyticsPeriod;
  selectedDate?: string;
  activityByDate: Map<string, ApiMemberActivity>;
  offset: number;
  phase: SharedValue<number>;
  strength: SharedValue<number>;
  onDayPress: (day: string) => void;
}) => {
  const colorScheme = useColorScheme();
  const width = weeks.length * COLUMN - GAP;

  const picture = useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, GRID_HEIGHT));
    const paint = Skia.Paint();
    weeks.forEach((week, column) => {
      range(7).forEach((row) => {
        const day = week.add(row, 'day').format(DATE_FORMAT);
        if (day > last) return;
        const activity = activityByDate.get(day);
        const color = Skia.Color(
          day === selectedDate
            ? `${tw.color('amber-800')}`
            : activity?.value
              ? getActivityColor(activity)
              : getEmptyActivityColor(colorScheme),
        );
        const isDimmed = period && (day < period.from || day > period.to);
        paint.setColor(color);
        paint.setAlphaf(color[3] * (isDimmed ? 0.3 : 1));
        canvas.drawRect(Skia.XYWHRect(column * COLUMN, row * COLUMN, CELL, CELL), paint);
      });
    });
    const border = Skia.Paint();
    border.setStyle(PaintStyle.Stroke);
    border.setStrokeWidth(YEAR_BORDER_WIDTH);
    border.setPathEffect(Skia.PathEffect.MakeDash([3, 3], 0));
    border.setColor(
      Skia.Color(colorScheme === 'dark' ? `${tw.color('gray-200')}` : `${tw.color('slate-900')}`),
    );
    weeks.forEach((week, column) => {
      const row = range(7).find((index) => week.add(index, 'day').format('MM-DD') === '01-01');
      if (row === undefined) return;
      const left = Math.max(YEAR_BORDER_WIDTH / 2, column * COLUMN - GAP / 2);
      const right = (column + 1) * COLUMN - GAP / 2;
      const top = row * COLUMN - GAP / 2;
      const path = Skia.PathBuilder.Make();
      if (row > 0) {
        path.moveTo(right, 0);
        path.lineTo(right, top);
        path.lineTo(left, top);
      } else {
        path.moveTo(left, 0);
      }
      path.lineTo(left, GRID_HEIGHT);
      canvas.drawPath(path.detach(), border);
    });
    return recorder.finishRecordingAsPicture();
  }, [weeks, width, last, period?.from, period?.to, selectedDate, activityByDate, colorScheme]);

  const uniforms = useDerivedValue(() => ({
    phase: phase.value,
    strength: strength.value,
    column: COLUMN,
    offset,
  }));
  const pressedX = useSharedValue(0);
  const pressedY = useSharedValue(0);
  const pressedOpacity = useSharedValue(0);

  const getCell = (locationX: number, locationY: number) => {
    const column = Math.min(weeks.length - 1, Math.max(0, Math.floor(locationX / COLUMN)));
    const row = Math.min(6, Math.max(0, Math.floor(locationY / COLUMN)));
    return { column, row, day: weeks[column].add(row, 'day').format(DATE_FORMAT) };
  };

  return (
    <Pressable
      onPress={({ nativeEvent }) => {
        const { day } = getCell(nativeEvent.locationX, nativeEvent.locationY);
        if (activityByDate.get(day)?.value) onDayPress(day);
      }}
      onPressIn={({ nativeEvent }) => {
        const { column, row, day } = getCell(nativeEvent.locationX, nativeEvent.locationY);
        if (!activityByDate.get(day)?.value) return;
        pressedX.value = column * COLUMN;
        pressedY.value = row * COLUMN;
        pressedOpacity.value = withTiming(1, { duration: 100 });
      }}
      onPressOut={() => {
        pressedOpacity.value = withTiming(0, { duration: 250 });
      }}>
      <Canvas style={{ width, height: GRID_HEIGHT }}>
        <Picture picture={picture} />
        <Rect blendMode="dstIn" height={GRID_HEIGHT} width={width} x={0} y={0}>
          <Shader source={PULSE} uniforms={uniforms} />
        </Rect>
        <Rect
          color="rgba(0, 0, 0, 0.35)"
          height={CELL}
          opacity={pressedOpacity}
          width={CELL}
          x={pressedX}
          y={pressedY}
        />
      </Canvas>
    </Pressable>
  );
};

const ActivityHeatmap = ({
  first,
  last,
  period,
  selectedDate,
  activityByDate,
  loading = false,
  scrollToStart = false,
  inset = DEFAULT_INSET,
  leading,
  style,
  contentStyle,
  onDayPress,
}: {
  first: string;
  last: string;
  period?: ApiAnalyticsPeriod;
  selectedDate?: string;
  activityByDate: Map<string, ApiMemberActivity>;
  loading?: boolean;
  scrollToStart?: boolean;
  inset?: number;
  leading?: ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  onDayPress: (day: string) => void;
}) => {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const previousPeriod = useRef(period);
  const [viewport, setViewport] = useState(0);
  const [contentSize, setContentSize] = useState(0);
  const phase = useSharedValue(0);
  const strength = useSharedValue(0);

  useEffect(() => {
    if (loading) {
      phase.value = 0;
      phase.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.linear }), -1);
      strength.value = withTiming(1, { duration: 300 });
    } else {
      strength.value = withTiming(0, { duration: 300 }, (finished) => {
        if (finished) cancelAnimation(phase);
      });
    }
  }, [loading, phase, strength]);

  const weeks = useMemo(() => {
    const start = dayjs(first).startOf('isoWeek');
    const all = range(dayjs(last).startOf('isoWeek').diff(start, 'week') + 1).map((n) =>
      start.add(n, 'week'),
    );
    const missing = Math.ceil((viewport - 2 * inset) / COLUMN) - all.length;
    return missing > 0
      ? [...range(missing, 0, -1).map((n) => all[0].subtract(n, 'week')), ...all]
      : all;
  }, [first, last, viewport, inset]);
  const blocks = useMemo(() => chunk(weeks, WEEKS_PER_CANVAS), [weeks]);
  const contentWidth = weeks.length * COLUMN - GAP;

  const columnOf = (date: string) =>
    Math.round(dayjs(date).startOf('isoWeek').diff(weeks[0], 'day') / 7);

  const getTarget = ({ from, to }: ApiAnalyticsPeriod, forward: boolean, size = contentSize) => {
    const left = inset + columnOf(from) * COLUMN - MARGIN;
    const right = inset + (columnOf(to) + 1) * COLUMN - GAP + MARGIN;
    const x = forward ? left : right - viewport;
    return Math.min(Math.max(0, x), Math.max(0, size - viewport));
  };

  useEffect(() => {
    const previous = previousPeriod.current;
    previousPeriod.current = period;
    if (!period || !viewport || !contentSize) return;
    if (previous && previous.from === period.from && previous.to === period.to) return;
    const forward = !previous || period.from > previous.from;
    ref.current?.scrollTo({ x: getTarget(period, forward), animated: true });
  }, [period?.from, period?.to]);

  const months = weeks
    .map((week, column) => ({ column, firstDay: week.add(6, 'day').startOf('month') }))
    .filter(({ column, firstDay }) => columnOf(firstDay.format(DATE_FORMAT)) === column);
  const years = weeks
    .map((week, column) => ({ column, year: week.add(6, 'day').year() }))
    .filter(
      ({ column, year }) =>
        weeks[column].year() !== year || weeks[column].format('MM-DD') === '01-01',
    );

  return (
    <View
      style={[tw`flex flex-col`, { minHeight: HEATMAP_HEIGHT }, style]}
      onLayout={({ nativeEvent }) => setViewport(nativeEvent.layout.width)}>
      {viewport > 0 && (
        <ScrollView
          ref={ref}
          horizontal
          contentContainerStyle={[
            tw`flex grow flex-row justify-end gap-1`,
            { paddingHorizontal: inset },
            contentStyle,
          ]}
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={(width) => {
            const isFirstLayout = !contentSize;
            setContentSize(width);
            if (!isFirstLayout) return;
            if (period) {
              ref.current?.scrollTo({ x: getTarget(period, false, width), animated: false });
            } else {
              ref.current?.scrollToEnd({ animated: false });
              if (scrollToStart) {
                requestAnimationFrame(() => ref.current?.scrollTo({ x: 0, animated: true }));
              }
            }
          }}>
          {leading}
          <View style={tw`flex flex-col gap-1`}>
            <View style={[tw`relative h-5`, { width: contentWidth }]}>
              {months.map(({ column, firstDay }) => (
                <AppText
                  key={firstDay.format('YYYY-MM')}
                  numberOfLines={1}
                  style={[
                    tw`absolute text-sm font-normal capitalize text-slate-500 dark:text-neutral-500`,
                    { left: column * COLUMN },
                  ]}>
                  {formatHeatmapMonth(firstDay)}
                </AppText>
              ))}
            </View>
            <View style={[tw`mt-3 flex flex-row`, { gap: GAP }]}>
              {blocks.map((block, blockIndex) => (
                <HeatmapCanvas
                  activityByDate={activityByDate}
                  key={block[0].format(DATE_FORMAT)}
                  last={last}
                  offset={blockIndex * WEEKS_PER_CANVAS}
                  period={period}
                  phase={phase}
                  selectedDate={selectedDate}
                  strength={strength}
                  weeks={block}
                  onDayPress={onDayPress}
                />
              ))}
            </View>
            <View style={[tw`relative h-5`, { width: contentWidth }]}>
              {years.map(({ year, column }) => (
                <AppText
                  key={year}
                  numberOfLines={1}
                  style={[
                    tw`absolute w-12 text-center text-sm font-normal text-slate-900 dark:text-gray-200`,
                    { left: column * COLUMN - GAP / 2 - 24 },
                  ]}>
                  {year}
                </AppText>
              ))}
            </View>
          </View>
          <View style={[tw`ml-3 flex flex-col justify-end pb-6`, { gap: GAP }]}>
            {range(7).map((row) => (
              <AppText
                key={`weekday-${row}`}
                style={[
                  tw`text-center font-normal text-slate-500 dark:text-neutral-500`,
                  { height: CELL, lineHeight: CELL },
                ]}>
                {capitalize(
                  dayjs()
                    .day((row + 1) % 7)
                    .format('dd')
                    .slice(0, 1),
                )}
              </AppText>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
};

export default ActivityHeatmap;
