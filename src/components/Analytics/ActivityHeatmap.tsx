import dayjs from 'dayjs';
import { capitalize, range } from 'lodash';
import { ComponentRef, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useColorScheme } from 'react-native';
import tw from 'twrnc';
import { getPeriodStarts } from '@/components/Analytics/period';
import AppText from '@/components/AppText';
import {
  formatHeatmapMonth,
  getActivityColor,
  getEmptyActivityColor,
  SQUARE_GAP,
  SQUARE_SIZE,
} from '@/components/Settings/PresenceGraph';
import { DATE_FORMAT } from '@/helpers/date';
import { ApiAnalyticsPeriod, ApiMemberActivity } from '@/services/api/members';

const CELL = SQUARE_SIZE;
const GAP = SQUARE_GAP;
const COLUMN = CELL + GAP;
const DEFAULT_INSET = 16;
const MARGIN = COLUMN;
const LABELS_HEIGHT = 24;

export const HEATMAP_HEIGHT = LABELS_HEIGHT + 7 * CELL + 6 * GAP;

const HeatmapWeek = memo(function Week({
  start,
  highlightFrom,
  highlightTo,
  boundFrom,
  boundTo,
  activityByDate,
  onDayPress,
}: {
  start: string;
  highlightFrom: string | null;
  highlightTo: string | null;
  boundFrom: string | null;
  boundTo: string | null;
  activityByDate: Map<string, ApiMemberActivity>;
  onDayPress: (day: string) => void;
}) {
  const colorScheme = useColorScheme();
  const today = dayjs().format(DATE_FORMAT);
  const days = range(7).map((index) => dayjs(start).add(index, 'day').format(DATE_FORMAT));

  return (
    <Pressable
      style={{ gap: GAP }}
      onPress={({ nativeEvent }) => {
        const day = days[Math.min(6, Math.max(0, Math.floor(nativeEvent.locationY / COLUMN)))];
        if (day <= today) onDayPress(day);
      }}>
      {days.map((day) => {
        const isOutside =
          (boundTo === null && day > today) ||
          (boundFrom !== null && day < boundFrom) ||
          (boundTo !== null && day > boundTo);
        if (isOutside) return <View key={day} style={{ width: CELL, height: CELL }} />;
        const activity = activityByDate.get(day);
        const isHighlighted =
          highlightFrom !== null &&
          highlightTo !== null &&
          day >= highlightFrom &&
          day <= highlightTo;
        return (
          <View
            key={day}
            style={[
              { width: CELL, height: CELL },
              {
                backgroundColor: activity?.value
                  ? getActivityColor(activity)
                  : getEmptyActivityColor(colorScheme),
              },
              !isHighlighted && tw`opacity-30`,
            ]}
          />
        );
      })}
    </Pressable>
  );
});

const ActivityHeatmap = ({
  first,
  last,
  periods,
  index,
  activityByDate,
  inset = DEFAULT_INSET,
  onDayPress,
}: {
  first: string;
  last?: string;
  periods: ApiAnalyticsPeriod[];
  index: number;
  activityByDate: Map<string, ApiMemberActivity>;
  inset?: number;
  onDayPress: (day: string) => void;
}) => {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const previousIndex = useRef(index);
  const [viewport, setViewport] = useState(0);
  const [contentSize, setContentSize] = useState(0);
  const weeks = useMemo(() => {
    if (last) {
      return range(
        dayjs(last).startOf('isoWeek').diff(dayjs(first).startOf('isoWeek'), 'week') + 1,
      ).map((n) => dayjs(first).startOf('isoWeek').add(n, 'week'));
    }
    const starts = getPeriodStarts(first, 'week');
    const missing = Math.ceil((viewport - 2 * inset) / COLUMN) - starts.length;
    return missing > 0
      ? [...range(missing, 0, -1).map((n) => starts[0].subtract(n, 'week')), ...starts]
      : starts;
  }, [first, last, viewport, inset]);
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
    const period = periods[index];
    if (!period || !viewport || !contentSize || index === previousIndex.current) return;
    const forward = index > previousIndex.current;
    previousIndex.current = index;
    ref.current?.scrollTo({ x: getTarget(period, forward), animated: true });
  }, [index]);

  const highlight = periods[index];
  const months = weeks
    .map((week, column) => ({ column, firstDay: week.add(6, 'day').startOf('month') }))
    .filter(({ column, firstDay }) => columnOf(firstDay.format(DATE_FORMAT)) === column);

  return (
    <View
      style={tw`flex flex-col`}
      onLayout={({ nativeEvent }) => setViewport(nativeEvent.layout.width)}>
      {viewport > 0 && (
        <ScrollView
          ref={ref}
          horizontal
          contentContainerStyle={[
            tw`flex grow flex-row justify-end gap-1`,
            { paddingHorizontal: inset },
          ]}
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={(width) => {
            const isFirstLayout = !contentSize;
            setContentSize(width);
            const period = periods[index];
            if (isFirstLayout && period) {
              const x = getTarget(period, false, width);
              ref.current?.scrollTo({ x, animated: false });
            }
          }}>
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
            <View style={[tw`flex flex-row`, { gap: GAP }]}>
              {weeks.map((week) => {
                const start = week.format(DATE_FORMAT);
                const end = week.add(6, 'day').format(DATE_FORMAT);
                const overlaps = highlight && highlight.from <= end && highlight.to >= start;
                return (
                  <HeatmapWeek
                    activityByDate={activityByDate}
                    boundFrom={last ? first : null}
                    boundTo={last ?? null}
                    highlightFrom={overlaps ? highlight.from : null}
                    highlightTo={overlaps ? highlight.to : null}
                    key={start}
                    start={start}
                    onDayPress={onDayPress}
                  />
                );
              })}
            </View>
          </View>
          <View style={[tw`flex flex-col justify-end`, { gap: GAP }]}>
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
