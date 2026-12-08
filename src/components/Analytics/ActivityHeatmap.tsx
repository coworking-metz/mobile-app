import dayjs from 'dayjs';
import { capitalize, range } from 'lodash';
import { ComponentRef, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useColorScheme } from 'react-native';
import tw from 'twrnc';
import { DATE_FORMAT, getPeriodStarts } from '@/components/Analytics/period';
import AppText from '@/components/AppText';
import {
  formatHeatmapMonth,
  getActivityColor,
  getEmptyActivityColor,
  SQUARE_GAP,
  SQUARE_SIZE,
} from '@/components/Settings/PresenceGraph';
import { ApiAnalyticsPeriod, ApiMemberActivity } from '@/services/api/members';

const CELL = SQUARE_SIZE;
const GAP = SQUARE_GAP;
const COLUMN = CELL + GAP;
const PADDING = 16; // px-4 around the weeks
const MARGIN = COLUMN; // one tile left visible beyond the period edge
const LABELS_HEIGHT = 24; // month names (h-5) and the gap below them (gap-1)

/** Height of the heatmap, to keep its place while loading */
export const HEATMAP_HEIGHT = LABELS_HEIGHT + 7 * CELL + 6 * GAP;

/**
 * One column: the 7 days of a week, Monday on top.
 * Memoized on primitive props so moving the highlight only re-renders the weeks it touches.
 * Days outside the highlighted period are dimmed.
 */
const HeatmapWeek = memo(function Week({
  start,
  highlightFrom,
  highlightTo,
  activityByDate,
  onDayPress,
}: {
  start: string;
  highlightFrom: string | null; // null: nothing highlighted in this week
  highlightTo: string | null;
  activityByDate: Map<string, ApiMemberActivity>;
  onDayPress: (day: string) => void;
}) {
  const colorScheme = useColorScheme();
  const today = dayjs().format(DATE_FORMAT);
  const days = range(7).map((index) => dayjs(start).add(index, 'day').format(DATE_FORMAT));

  return (
    // one touchable per week rather than per day: the touched day comes from the touch position
    <Pressable
      style={{ gap: GAP }}
      onPress={({ nativeEvent }) => {
        const day = days[Math.min(6, Math.max(0, Math.floor(nativeEvent.locationY / COLUMN)))];
        if (day <= today) onDayPress(day);
      }}>
      {days.map((day) => {
        if (day > today) return <View key={day} style={{ width: CELL, height: CELL }} />;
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

/**
 * Every day from the first date to today, one column per week, scrollable on its own.
 * Highlights the period of `index` and scrolls to it when it changes, from the side it comes from:
 * going back shows its end on the right, going forward its start on the left, one tile away from the edge.
 * Scrolling it does not move the pager.
 */
const ActivityHeatmap = ({
  first,
  periods,
  index,
  activityByDate,
  onDayPress,
}: {
  first: string;
  periods: ApiAnalyticsPeriod[]; // one per page
  index: number;
  activityByDate: Map<string, ApiMemberActivity>;
  onDayPress: (day: string) => void;
}) => {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const previousIndex = useRef(index);
  const [viewport, setViewport] = useState(0);
  const [contentSize, setContentSize] = useState(0);
  const weeks = useMemo(() => {
    const starts = getPeriodStarts(first, 'week');
    // empty weeks before the first date, so a short history still spans the whole width
    const missing = Math.ceil((viewport - 2 * PADDING) / COLUMN) - starts.length;
    return missing > 0
      ? [...range(missing, 0, -1).map((n) => starts[0].subtract(n, 'week')), ...starts]
      : starts;
  }, [first, viewport]);
  const contentWidth = weeks.length * COLUMN - GAP;

  const columnOf = (date: string) =>
    Math.round(dayjs(date).startOf('isoWeek').diff(weeks[0], 'day') / 7);

  /** Scroll position showing the period, given the paging direction */
  const getTarget = ({ from, to }: ApiAnalyticsPeriod, forward: boolean, size = contentSize) => {
    const left = PADDING + columnOf(from) * COLUMN - MARGIN;
    const right = PADDING + (columnOf(to) + 1) * COLUMN - GAP + MARGIN;
    // the side it comes from: its start on the left going forward, its end on the right going back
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
  // month names above the week holding their 1st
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
          contentContainerStyle={tw`flex flex-row gap-1 px-4`}
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={(width) => {
            const isFirstLayout = !contentSize;
            setContentSize(width);
            // initial position: the period's end on the right, as when coming from a later one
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
                {/* Monday first */}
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
