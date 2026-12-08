import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { range } from 'lodash';
import { ComponentProps, memo, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import {
  SharedValue,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import tw, { useDeviceContext } from 'twrnc';
import { trendStyle } from '@/components/Analytics/AnalyticsCard';
import { useMemberAnalytics } from '@/components/Analytics/AnalyticsPage';
import AttendanceLineChart from '@/components/Analytics/AttendanceLineChart';
import RangeScrubber from '@/components/Analytics/RangeScrubber';
import {
  CHART_PRESETS,
  ChartPreset,
  cumulate,
  DATE_FORMAT,
  getPresetWindow,
  getWindowAt,
  shiftPresetWindow,
  totalAt,
} from '@/components/Analytics/period';
import AppIconButton from '@/components/AppIconButton';
import AppNumberFlow from '@/components/AppNumberFlow';
import AppSegmentedControl from '@/components/AppSegmentedControl';
import AppText from '@/components/AppText';
import DateRangeBottomSheet from '@/components/DateRangeBottomSheet';
import FetchBadge, { FetchError } from '@/components/FetchBadge';
import SectionTitle from '@/components/Layout/SectionTitle';
import ServiceLayout from '@/components/Layout/ServiceLayout';
import LoadingProgressBar from '@/components/LoadingProgressBar';
import ReanimatedText from '@/components/ReanimatedText';
import { DEFAULT_CURRENCY } from '@/helpers/currency';
import { ApiAnalyticsPeriod, getMemberActivity, getMemberProfile } from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';

const isPreset = (value?: string): value is ChartPreset =>
  CHART_PRESETS.includes(value as ChartPreset);

// share of the days attended
const PERCENT_FORMAT: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 0 };
const AMOUNT_FORMAT = {
  style: 'currency',
  currency: DEFAULT_CURRENCY,
  maximumFractionDigits: 0,
} satisfies Intl.NumberFormatOptions;
/** A summary figure, animated digit by digit as the window moves */
const SummaryNumber = memo(function Figure({
  value,
  format = { maximumFractionDigits: 1 },
  suffix,
  strong = false,
  loading = false,
}: {
  value: number;
  format?: Intl.NumberFormatOptions;
  suffix?: string;
  strong?: boolean;
  loading?: boolean; // skeleton while dragging and until the API answers
}) {
  const { i18n } = useTranslation();
  return (
    <AppNumberFlow
      format={format}
      loading={loading}
      locales={[i18n.language]}
      style={
        strong
          ? tw`text-lg font-medium text-slate-900 dark:text-gray-200`
          : tw`text-base text-slate-500 dark:text-neutral-400`
      }
      suffix={suffix}
      value={value}
    />
  );
});

const SummaryRow = ({
  icon,
  title,
  subtitle,
  value,
  detail,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  title: ReactNode;
  subtitle?: ReactNode;
  value: ReactNode;
  detail?: ReactNode; // under the value
}) => (
  <View style={tw`flex flex-row items-center gap-4`}>
    <View
      style={tw`flex size-12 items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-700`}>
      <MaterialCommunityIcons
        color={tw.prefixMatch('dark') ? tw.color('gray-200') : tw.color('slate-900')}
        name={icon}
        size={24}
      />
    </View>
    <View style={tw`flex shrink grow flex-col items-start`}>
      {typeof title === 'string' ? (
        <AppText style={tw`text-lg font-medium text-slate-900 dark:text-gray-200`}>{title}</AppText>
      ) : (
        title
      )}
      {subtitle}
    </View>
    <View style={tw`flex flex-col items-end`}>
      {value}
      {detail}
    </View>
  </View>
);

/** Days with one decimal at most, worklet-safe (Intl is not on the UI thread) */
const formatDays = (value: number, decimalSeparator: string) => {
  'worklet';
  return String(Math.round(value * 10) / 10).replace('.', decimalSeparator);
};

/**
 * Total, dates and delta of the window, over the chart's top left corner (always empty: a
 * cumulative curve only goes up). Computed on the UI thread from `offset`, frame by frame.
 */
const WindowHeader = ({
  offset,
  length,
  cumulative,
  withPrevious,
}: {
  offset: SharedValue<number>;
  length: number;
  cumulative: number[];
  withPrevious: boolean;
}) => {
  const { t, i18n } = useTranslation();
  const decimalSeparator = (1.5).toLocaleString(i18n.language).charAt(1);
  // plural forms resolved here: i18next is not on the UI thread
  const dayOne = t('analytics.chart.units.days', { count: 1 });
  const dayOther = t('analytics.chart.units.days', { count: 2 });
  const isFrench = i18n.language.startsWith('fr');
  const [trend, setTrend] = useState(0); // sign of the delta, for its color

  const totals = useDerivedValue(() => {
    const start = offset.value;
    const total = totalAt(cumulative, start + length - 1) - totalAt(cumulative, start - 1);
    const previous = totalAt(cumulative, start - 1) - totalAt(cumulative, start - length - 1);
    return { total, delta: Math.round((total - previous) * 10) / 10 };
  });
  const totalText = useDerivedValue(() => formatDays(totals.value.total, decimalSeparator));
  const unitText = useDerivedValue(() => {
    const { total } = totals.value;
    // French keeps the singular below 2 ("1,5 jour"), English only for exactly 1
    return ` ${(isFrench ? total < 2 : total === 1) ? dayOne : dayOther}`;
  });
  const deltaText = useDerivedValue(() => {
    const { delta } = totals.value;
    if (!delta) return '=';
    return `${delta > 0 ? '▲' : '▼'} ${formatDays(Math.abs(delta), decimalSeparator)}`;
  });
  // re-renders only when the trend flips, not per frame
  useAnimatedReaction(
    () => Math.sign(totals.value.delta),
    (sign, previousSign) => {
      if (sign !== previousSign) scheduleOnRN(setTrend, sign);
    },
  );

  return (
    <View pointerEvents="none" style={tw`absolute left-0 top-0 flex flex-col`}>
      <View style={tw`flex flex-row items-baseline`}>
        <ReanimatedText
          style={tw`text-4xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}
          text={totalText}
        />
        <ReanimatedText
          style={tw`text-xl font-medium text-slate-500 dark:text-neutral-400`}
          text={unitText}
        />
      </View>
      {withPrevious && (
        <View style={tw`flex flex-row`}>
          <ReanimatedText style={[tw`text-base font-medium`, trendStyle(trend)]} text={deltaText} />
          <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
            {` ${t('analytics.delta.comparedTo', { period: t('analytics.chart.previousPeriod') })}`}
          </AppText>
        </View>
      )}
    </View>
  );
};

/**
 * Detailed cumulative attendance over a window (Revolut-like): draggable chart, presets,
 * a scrubber to slide the window along the history, and a summary of the window.
 * Opened from a period card: /analytics/:memberId/chart?from=&to=&preset=
 */
const AttendanceChartScreen = () => {
  useDeviceContext(tw);
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    memberId: string;
    from?: string;
    to?: string;
    preset?: string;
  }>();
  const { memberId } = params;
  const today = dayjs().format(DATE_FORMAT);

  const { data: profile } = useQuery({
    queryKey: membersQueryKeys.profileById(memberId),
    queryFn: () => getMemberProfile(memberId),
  });
  const { data: activity, ...activityQuery } = useQuery({
    queryKey: membersQueryKeys.activityById(memberId),
    queryFn: () => getMemberActivity(memberId),
  });

  // null: custom range from the date range sheet
  const hasRange = Boolean(
    params.from && params.to && dayjs(params.from).isValid() && dayjs(params.to).isValid(),
  );
  const [preset, setPreset] = useState<ChartPreset | null>(() => {
    if (isPreset(params.preset)) return params.preset;
    return hasRange ? null : '1Y';
  });
  const [isRangeSheetOpen, setRangeSheetOpen] = useState(false);
  // the released window: the scrubber only moves `offset` until it is let go
  const [window, setWindow] = useState<ApiAnalyticsPeriod>(() =>
    hasRange && params.from && params.to
      ? { from: params.from, to: params.to }
      : getPresetWindow('1Y', today, today),
  );
  const [isDragging, setDragging] = useState(false);

  // a card period can start before the registration (its year, month or week)
  // an ISO datetime: compared with and sent as YYYY-MM-DD dates
  const created = profile ? dayjs(profile.created).format(DATE_FORMAT) : window.from;
  const first = window.from < created ? window.from : created;
  // nothing to compare with when the window starts with the history
  const withPrevious = window.from > created;

  const valueByDate = useMemo(
    () => new Map((activity ?? []).map(({ date, value }) => [date, value])),
    [activity],
  );

  // a window can end in the future ("this year"): the history then goes up to its end
  const last = window.to > today ? window.to : today;
  const historyLength = dayjs(last).diff(first, 'day') + 1;
  const todayOffset = dayjs(today).diff(first, 'day');
  const windowLength = dayjs(window.to).diff(window.from, 'day') + 1;
  const windowOffset = dayjs(window.from).diff(first, 'day');

  // computed once per history: sliding the window then only reads these arrays, on the UI thread
  const history = useMemo(() => {
    const days = range(historyLength).map((day) => dayjs(first).add(day, 'day'));
    const dates = days.map((day) => day.format(DATE_FORMAT));
    return {
      dates,
      cumulative: cumulate(dates.map((date) => valueByDate.get(date) ?? 0)),
      labels: days.map((day) => day.format('D MMM YYYY')),
    };
  }, [first, historyLength, valueByDate]);

  // window start in days from `first`, fractional while the scrubber slides it
  const offset = useSharedValue(windowOffset);
  const previousLength = useRef(windowLength);
  useEffect(() => {
    // slide to the new window (‹ ›, presets of the same length), jump when its length changes
    offset.value =
      previousLength.current === windowLength
        ? withTiming(windowOffset, { duration: 250 })
        : windowOffset;
    previousLength.current = windowLength;
  }, [offset, windowOffset, windowLength]);

  const commit = (next: ApiAnalyticsPeriod, nextPreset = preset) => {
    setDragging(false);
    setWindow(next);
    setPreset(nextPreset);
    // keep the URL in sync, once idle: it re-renders the whole screen
    requestIdleCallback(() => router.setParams({ ...next, preset: nextPreset ?? undefined }));
  };

  // the scrubber or the chart pointer at an edge let go of the window
  const onScrubEnd = (day: number) =>
    day === windowOffset ? setDragging(false) : commit(getWindowAt(first, day, windowLength));

  const onPresetChange = (index: number) => {
    const next = CHART_PRESETS[index];
    commit(getPresetWindow(next, window.to, created), next);
  };

  // presets move by their calendar duration, custom ranges by their number of days
  const shiftWindow = (direction: -1 | 1) =>
    preset
      ? shiftPresetWindow(window, preset, direction, created)
      : getWindowAt(
          first,
          Math.max(
            Math.min(windowOffset + direction * windowLength, historyLength - windowLength),
            0,
          ),
          windowLength,
        );

  // computed by the API (overrides, half days, ticket consumption), for the released window
  const { attendance, usage } = useMemberAnalytics(memberId, window);
  const isSummaryLoading =
    isDragging ||
    !attendance.data ||
    !usage.data ||
    attendance.isPlaceholderData ||
    usage.isPlaceholderData;

  const summary = useMemo(() => {
    const byWeekday = attendance.data?.byWeekday ?? [];
    const favorite = byWeekday.reduce<(typeof byWeekday)[number] | undefined>(
      (best, day) => (!best || day.days > best.days ? day : best),
      undefined,
    );
    const { orders, contribution } = usage.data ?? {};
    return {
      favoriteWeekday: favorite?.weekday ?? 0,
      favoriteWeekdayDays: favorite?.days ?? 0,
      // bought in the window: subscriptions and tickets in quantity, never orders
      subscriptionsCount: orders?.subscriptions.quantity ?? 0,
      subscriptionsAmount: orders?.subscriptions.amount ?? 0,
      ticketsCount: orders?.tickets.quantity ?? 0,
      ticketsAmount: orders?.tickets.amount ?? 0,
      subscriptionDays: contribution?.subscriptions.attended ?? 0,
    };
  }, [attendance.data, usage.data]);

  const onRefresh = () =>
    Promise.all(
      [
        membersQueryKeys.attendanceAnalyticsById(memberId, window.from, window.to),
        membersQueryKeys.usageAnalyticsById(memberId, window.from, window.to),
        membersQueryKeys.activityById(memberId),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );

  // the summary is built from these: their failures show next to its title
  const fetchErrors: FetchError[] = [attendance, usage, activityQuery].map(
    ({ error, errorUpdatedAt, refetch }) => ({
      title: t('analytics.onFetch.fail'),
      error,
      updatedAt: errorUpdatedAt,
      onRetry: refetch,
    }),
  );

  // "mardi" / "mardis", "Tuesday" / "Tuesdays": weekdays take an s in both languages
  const weekdayUnit = (weekday: number, count: number) =>
    `${dayjs().day(weekday).format('dddd')}${t('analytics.chart.units.weekdaySuffix', { count })}`;

  const visitsCount = attendance.data?.visits ?? 0;
  const daysCount = attendance.data?.days ?? 0;
  const ticketsConsumed = usage.data?.contribution.tickets.count ?? 0;

  const unit = (
    key: 'days' | 'visits' | 'tickets' | 'subscriptions' | 'attended' | 'consumed',
    count: number,
  ) => ` ${t(`analytics.chart.units.${key}`, { count })}`;

  return (
    <ServiceLayout
      contentStyle={tw`pb-12 pt-6`}
      title={t('analytics.chart.title')}
      onRefresh={onRefresh}>
      <View style={tw`mx-auto flex w-full max-w-xl flex-col gap-6 px-4`}>
        <View style={tw`relative`}>
          {/* over the chart's top left corner, always empty: a cumulative curve only goes up */}
          <WindowHeader
            cumulative={history.cumulative}
            length={windowLength}
            offset={offset}
            withPrevious={withPrevious}
          />
          {/* rendered after, so the tooltip shows above the header */}
          <AttendanceLineChart
            cumulative={history.cumulative}
            dates={history.dates}
            first={first}
            labels={history.labels}
            lastDay={todayOffset}
            length={windowLength}
            offset={offset}
            title={t('analytics.attendance.days')}
            withPrevious={withPrevious}
            onScrubEnd={onScrubEnd}
            onScrubStart={() => setDragging(true)}
          />
        </View>

        <View style={tw`flex flex-row items-center gap-3`}>
          <AppSegmentedControl
            style={tw`grow basis-0`}
            tabs={CHART_PRESETS.map((key) => t(`analytics.chart.presets.${key}`))}
            // -1: no tab highlighted for a custom range
            value={preset ? CHART_PRESETS.indexOf(preset) : -1}
            onChange={onPresetChange}
          />
          <AppIconButton
            active={!preset}
            icon="calendar-range"
            iconSize={24}
            onPress={() => setRangeSheetOpen(true)}
          />
        </View>

        <View style={tw`flex flex-row items-center gap-3`}>
          <AppIconButton
            disabled={window.from <= created}
            icon="chevron-left"
            onPress={() => commit(shiftWindow(-1))}
          />
          <View style={tw`grow basis-0`}>
            {historyLength > windowLength && (
              <RangeScrubber
                length={windowLength}
                offset={offset}
                total={historyLength}
                onCommit={onScrubEnd}
                onDragStart={() => setDragging(true)}
              />
            )}
          </View>
          <AppIconButton
            disabled={window.to >= today}
            icon="chevron-right"
            onPress={() => commit(shiftWindow(1))}
          />
        </View>

        {isRangeSheetOpen && (
          <DateRangeBottomSheet
            initialRange={window}
            maximumDate={today}
            minimumDate={created}
            onClose={() => setRangeSheetOpen(false)}
            onSubmit={(customRange) => commit(customRange, null)}
          />
        )}

        <View style={tw`flex flex-col gap-2`}>
          <SectionTitle style={tw`mx-3`} title={t('analytics.chart.summary')}>
            <FetchBadge errors={fetchErrors} style={tw`ml-auto`} />
          </SectionTitle>
          <View
            style={tw`relative flex flex-col gap-6 overflow-hidden rounded-3xl bg-white p-5 dark:bg-zinc-800`}>
            {/* this card holds the API figures: its own progress while they load */}
            {(attendance.isFetching || usage.isFetching) && (
              <LoadingProgressBar style={tw`absolute inset-x-0 top-0`} />
            )}
            <SummaryRow
              icon="clock-outline"
              subtitle={
                <SummaryNumber
                  loading={isSummaryLoading}
                  suffix={unit('visits', visitsCount)}
                  value={visitsCount}
                />
              }
              title={t('analytics.chart.attendance')}
              value={
                <SummaryNumber
                  strong
                  loading={isSummaryLoading}
                  suffix={unit('days', daysCount)}
                  value={daysCount}
                />
              }
            />
            <SummaryRow
              detail={
                <SummaryNumber
                  format={PERCENT_FORMAT}
                  loading={isSummaryLoading}
                  value={daysCount ? summary.subscriptionDays / daysCount : 0}
                />
              }
              icon="calendar-month"
              subtitle={
                <SummaryNumber
                  format={AMOUNT_FORMAT}
                  loading={isSummaryLoading}
                  value={summary.subscriptionsAmount}
                />
              }
              title={
                <SummaryNumber
                  strong
                  loading={isSummaryLoading}
                  suffix={unit('subscriptions', summary.subscriptionsCount)}
                  value={summary.subscriptionsCount}
                />
              }
              value={
                <SummaryNumber
                  strong
                  loading={isSummaryLoading}
                  suffix={unit('attended', summary.subscriptionDays)}
                  value={summary.subscriptionDays}
                />
              }
            />
            <SummaryRow
              detail={
                <SummaryNumber
                  format={PERCENT_FORMAT}
                  loading={isSummaryLoading}
                  value={daysCount ? ticketsConsumed / daysCount : 0}
                />
              }
              icon="ticket"
              subtitle={
                <SummaryNumber
                  format={AMOUNT_FORMAT}
                  loading={isSummaryLoading}
                  value={summary.ticketsAmount}
                />
              }
              title={
                <SummaryNumber
                  strong
                  loading={isSummaryLoading}
                  suffix={unit('tickets', summary.ticketsCount)}
                  value={summary.ticketsCount}
                />
              }
              value={
                <SummaryNumber
                  strong
                  loading={isSummaryLoading}
                  suffix={unit('consumed', ticketsConsumed)}
                  value={ticketsConsumed}
                />
              }
            />
            {/* no favourite without any day attended */}
            {summary.favoriteWeekdayDays > 0 && (
              <SummaryRow
                detail={
                  <SummaryNumber
                    format={PERCENT_FORMAT}
                    loading={isSummaryLoading}
                    value={daysCount ? summary.favoriteWeekdayDays / daysCount : 0}
                  />
                }
                icon="calendar-star"
                title={t('analytics.chart.favoriteWeekday')}
                value={
                  <SummaryNumber
                    strong
                    loading={isSummaryLoading}
                    suffix={` ${weekdayUnit(summary.favoriteWeekday, summary.favoriteWeekdayDays)}`}
                    value={summary.favoriteWeekdayDays}
                  />
                }
              />
            )}
          </View>
        </View>
      </View>
    </ServiceLayout>
  );
};

export default AttendanceChartScreen;
