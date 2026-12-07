import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Color from 'color';
import dayjs from 'dayjs';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { capitalize, groupBy, isNil, maxBy, mean, range, sortBy, sumBy } from 'lodash';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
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
import ActivityHeatmap from '@/components/Analytics/ActivityHeatmap';
import { trendStyle } from '@/components/Analytics/AnalyticsCard';
import {
  BreakdownCard,
  formatNumber,
  WEEKDAYS_ORDER,
} from '@/components/Analytics/AttendanceCards';
import AttendanceLineChart from '@/components/Analytics/AttendanceLineChart';
import { PillBar } from '@/components/Analytics/PillBars';
import RangeScrubber from '@/components/Analytics/RangeScrubber';
import { ContributionCard } from '@/components/Analytics/UsageCards';
import {
  CHART_PRESETS,
  ChartPreset,
  cumulate,
  getPresetWindow,
  getWindowAt,
  shiftPresetWindow,
  trailingTotalAt,
} from '@/components/Analytics/period';
import AppIcon, { MaterialCommunityIconsName } from '@/components/AppIcon';
import AppIconButton from '@/components/AppIconButton';
import AppText from '@/components/AppText';
import DateRangeBottomSheet, { DateRangePreset } from '@/components/DateRangeBottomSheet';
import Divider from '@/components/Divider';
import FetchBadge, { FetchError } from '@/components/FetchBadge';
import SectionTitle from '@/components/Layout/SectionTitle';
import ServiceLayout from '@/components/Layout/ServiceLayout';
import ServiceRow from '@/components/Layout/ServiceRow';
import LoadingProgressBar from '@/components/LoadingProgressBar';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import ReanimatedText from '@/components/ReanimatedText';
import { MEMBER_MINIMUM_SQUARES } from '@/components/Settings/PresenceGraph';
import { theme } from '@/helpers/colors';
import { DATE_FORMAT } from '@/helpers/date';
import {
  ApiAnalyticsPeriod,
  getMemberActivity,
  getMemberAttendanceAnalytics,
  getMemberProfile,
  getMemberUsageAnalytics,
} from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';

const SHEET_PRESET: Partial<Record<DateRangePreset, ChartPreset>> = {
  thisMonth: '1M',
  last3Months: '3M',
  last6Months: '6M',
  thisYear: '1Y',
};

const isPreset = (value?: string): value is ChartPreset =>
  CHART_PRESETS.includes(value as ChartPreset);

const PERCENT_FORMAT: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 0 };
const SummaryRow = ({
  icon,
  label,
  description,
  value,
  withBottomDivider = false,
  loading = false,
  children,
}: {
  icon: MaterialCommunityIconsName;
  label: string;
  description?: ReactNode;
  value: ReactNode;
  withBottomDivider?: boolean;
  loading?: boolean;
  children?: ReactNode;
}) => (
  <View style={tw`flex flex-col`}>
    <ServiceRow
      label={label}
      prefixIcon={icon}
      renderDescription={description ? () => description : undefined}
      style={tw`px-3`}
      withBottomDivider={withBottomDivider && !children}>
      {loading ? <LoadingSkeleton height={24} width={96} /> : value}
    </ServiceRow>
    {children ? (
      <View style={tw`flex flex-col gap-4 px-3 pb-4`}>
        {children}
        {withBottomDivider && <Divider />}
      </View>
    ) : null}
  </View>
);

const WEEKDAY_SHADES = WEEKDAYS_ORDER.map((_, index) => {
  const darkness = 0.45 - index * 0.1;
  const pine = Color(theme.parentolishedPine);
  return (
    darkness > 0 ? pine.mix(Color('black'), darkness) : pine.mix(Color('white'), -darkness)
  ).hex();
});

const WeekdaysBar = ({
  byWeekday,
  total,
}: {
  byWeekday: { weekday: number; days: number }[];
  total: number;
}) => {
  const { t, i18n } = useTranslation();
  if (!total) return null;
  const weekdays = WEEKDAYS_ORDER.map((weekday, index) => ({
    key: String(weekday),
    label: capitalize(dayjs().day(weekday).format('ddd').replace(/\.$/, '')),
    days: byWeekday.find((day) => day.weekday === weekday)?.days ?? 0,
    color: WEEKDAY_SHADES[index],
  })).filter(({ days }) => days > 0);
  const others = sumBy(
    weekdays.filter(({ days }) => days / total < 0.1),
    'days',
  );
  const segments = [
    ...weekdays.filter(({ days }) => days / total >= 0.1),
    ...(others
      ? [
          {
            key: 'others',
            label: t('analytics.chart.otherWeekdays'),
            days: others,
            color: tw.color('gray-400') ?? 'gray',
          },
        ]
      : []),
  ];
  if (!segments.length) return null;
  const favorite = maxBy(weekdays, 'days')?.key;
  const shown = sumBy(segments, 'days');

  return (
    <View style={tw`flex flex-col gap-1.5`}>
      <View style={tw`flex h-7 flex-row gap-0.5 overflow-hidden rounded-full`}>
        {segments.map(({ key, days, color }) => (
          <View
            key={key}
            style={[
              tw`items-center justify-center`,
              { flexGrow: days / shown, flexBasis: 0, backgroundColor: color },
            ]}>
            <AppText
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              numberOfLines={1}
              style={tw`px-0.5 text-xs font-semibold text-white`}>
              {(days / total).toLocaleString(i18n.language, PERCENT_FORMAT)}
            </AppText>
          </View>
        ))}
      </View>
      <View style={tw`flex flex-row gap-0.5`}>
        {segments.map(({ key, label, days }) => (
          <View key={key} style={[tw`items-center`, { flexGrow: days / shown, flexBasis: 0 }]}>
            <View style={tw`flex flex-row items-center gap-0.5`}>
              {key === favorite && <AppIcon color={tw.color('amber-500')} icon="star" size={12} />}
              <AppText
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                numberOfLines={1}
                style={tw`shrink text-center text-sm text-slate-500 dark:text-neutral-400`}>
                {label}
              </AppText>
            </View>
            <AppText
              numberOfLines={1}
              style={tw`text-center text-xs text-slate-400 dark:text-neutral-500`}>
              {days.toLocaleString(i18n.language)}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
};

const formatDays = (value: number, decimalSeparator: string) => {
  'worklet';
  return String(Math.round(value * 10) / 10).replace('.', decimalSeparator);
};

const WindowHeader = ({
  offset,
  length,
  cumulative,
  pointedDay,
  lastDay,
}: {
  offset: SharedValue<number>;
  length: number;
  cumulative: number[];
  pointedDay: SharedValue<number>;
  lastDay: number;
}) => {
  const { t, i18n } = useTranslation();
  const decimalSeparator = (1.5).toLocaleString(i18n.language).charAt(1);
  const dayOne = t('analytics.chart.units.days', { count: 1 });
  const dayOther = t('analytics.chart.units.days', { count: 2 });
  const isFrench = i18n.language.startsWith('fr');
  const [trend, setTrend] = useState(0);
  const [hasPrevious, setHasPrevious] = useState(false);
  const previously = t('analytics.chart.previously');

  const totals = useDerivedValue(() => {
    const start = offset.value;
    const day =
      pointedDay.value >= 0 ? pointedDay.value : Math.min(Math.max(lastDay - start, 0), length - 1);
    const total = trailingTotalAt(cumulative, start + day, length);
    const previous = trailingTotalAt(cumulative, start - length + day, length);
    return { total, previous, delta: Math.round((total - previous) * 10) / 10 };
  });
  const unitOf = (value: number) => {
    'worklet';
    return ` ${(isFrench ? value < 2 : value === 1) ? dayOne : dayOther}`;
  };
  const totalText = useDerivedValue(() => formatDays(totals.value.total, decimalSeparator));
  const unitText = useDerivedValue(() => unitOf(totals.value.total));
  const previousText = useDerivedValue(
    () => `${formatDays(totals.value.previous, decimalSeparator)} ${previously}`,
  );
  const deltaText = useDerivedValue(() => {
    const { delta } = totals.value;
    if (!delta) return '=';
    return `${delta > 0 ? '▲' : '▼'} ${formatDays(Math.abs(delta), decimalSeparator)}`;
  });
  useAnimatedReaction(
    () => totals.value.previous > 0,
    (has, hadPrevious) => {
      if (has !== hadPrevious) scheduleOnRN(setHasPrevious, has);
    },
  );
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
        {hasPrevious && (
          <ReanimatedText
            style={[tw`ml-3 text-xl font-medium`, trendStyle(trend)]}
            text={deltaText}
          />
        )}
      </View>
      {hasPrevious && (
        <View style={tw`flex flex-row items-center gap-2`}>
          <View style={tw`size-2.5 rounded-full bg-gray-300 dark:bg-zinc-500`} />
          <ReanimatedText
            style={tw`text-base text-slate-500 dark:text-neutral-400`}
            text={previousText}
          />
        </View>
      )}
    </View>
  );
};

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
  const {
    data: activity,
    error: activityError,
    errorUpdatedAt: activityErrorUpdatedAt,
    refetch: refetchActivity,
  } = useQuery({
    queryKey: membersQueryKeys.activityById(memberId),
    queryFn: () => getMemberActivity(memberId),
  });

  const hasRange = Boolean(
    params.from && params.to && dayjs(params.from).isValid() && dayjs(params.to).isValid(),
  );
  const [preset, setPreset] = useState<ChartPreset | null>(() => {
    if (isPreset(params.preset)) return params.preset;
    return hasRange ? null : '1Y';
  });
  const [isRangeSheetOpen, setRangeSheetOpen] = useState(false);
  const [window, setWindow] = useState<ApiAnalyticsPeriod>(() =>
    hasRange && params.from && params.to
      ? { from: params.from, to: params.to }
      : getPresetWindow('1Y', today, today),
  );
  const [isDragging, setDragging] = useState(false);

  const created = profile ? dayjs(profile.created).format(DATE_FORMAT) : window.from;
  const first = window.from < created ? window.from : created;

  const valueByDate = useMemo(
    () => new Map((activity ?? []).map(({ date, value }) => [date, value])),
    [activity],
  );

  const last = window.to > today ? window.to : today;
  const historyLength = dayjs(last).diff(first, 'day') + 1;
  const todayOffset = dayjs(today).diff(first, 'day');
  const windowLength = dayjs(window.to).diff(window.from, 'day') + 1;
  const windowOffset = dayjs(window.from).diff(first, 'day');

  const history = useMemo(() => {
    const days = range(historyLength).map((day) => dayjs(first).add(day, 'day'));
    const dates = days.map((day) => day.format(DATE_FORMAT));
    return {
      dates,
      cumulative: cumulate(dates.map((date) => valueByDate.get(date) ?? 0)),
    };
  }, [first, historyLength, valueByDate]);

  const offset = useSharedValue(windowOffset);
  const pointedDay = useSharedValue(-1);
  const [availableWidth, setAvailableWidth] = useState(0);
  const heatmapInset =
    Math.max(availableWidth - (tw`max-w-xl`.maxWidth as number), 0) / 2 + 12 + 12;
  const previousLength = useRef(windowLength);
  useEffect(() => {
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
    requestIdleCallback(() => router.setParams({ ...next, preset: nextPreset ?? undefined }));
  };

  const onScrubEnd = (day: number) =>
    day === windowOffset ? setDragging(false) : commit(getWindowAt(first, day, windowLength));

  const shiftWindow = (direction: -1 | 1) =>
    preset
      ? shiftPresetWindow(window, preset, direction, created, false)
      : getWindowAt(
          first,
          Math.max(
            Math.min(windowOffset + direction * windowLength, historyLength - windowLength),
            0,
          ),
          windowLength,
        );

  const {
    data: attendance,
    isFetching: isFetchingAttendance,
    error: attendanceError,
    errorUpdatedAt: attendanceErrorUpdatedAt,
    refetch: refetchAttendance,
  } = useQuery({
    queryKey: membersQueryKeys.attendanceAnalyticsById(memberId, window.from, window.to),
    queryFn: () => getMemberAttendanceAnalytics(memberId, { from: window.from, to: window.to }),
    placeholderData: keepPreviousData,
  });
  const {
    data: usage,
    isFetching: isFetchingUsage,
    error: usageError,
    errorUpdatedAt: usageErrorUpdatedAt,
    refetch: refetchUsage,
  } = useQuery({
    queryKey: membersQueryKeys.usageAnalyticsById(memberId, window.from, window.to),
    queryFn: () => getMemberUsageAnalytics(memberId, { from: window.from, to: window.to }),
    placeholderData: keepPreviousData,
  });
  const isSummaryLoading = isDragging || isFetchingAttendance || isFetchingUsage;

  const summary = useMemo(() => {
    const { orders, contribution } = usage ?? {};
    return {
      subscriptionsCount: orders?.subscriptions.quantity,
      ticketsCount: orders?.tickets.quantity,
      subscriptionDays: contribution?.subscriptions.attended,
      ticketDays: contribution?.tickets.count,
    };
  }, [usage]);

  const breakdown = useMemo(() => {
    const months = attendance?.byMonth;
    const end = dayjs(window.to).add(1, 'day');
    if (!months || dayjs(window.from).add(3, 'month').isAfter(end)) return null;
    const byMonth = new Map(months.map((month) => [month.month, month]));
    const starts: dayjs.Dayjs[] = [];
    for (let m = dayjs(window.from).startOf('month'); m.isBefore(end); m = m.add(1, 'month')) {
      starts.push(m);
    }
    const toLabel = (start: dayjs.Dayjs) => start.format('MMM').replace(/\.$/, '');
    if (dayjs(window.from).add(1, 'year').isBefore(end)) {
      const groups = sortBy(Object.values(groupBy(starts, (start) => start.month())), ([start]) =>
        start.month(),
      );
      return {
        title: t('analytics.attendance.byMonthAverage'),
        bars: groups.map<PillBar>((group) => ({
          label: toLabel(group[0]),
          value: mean(group.map((start) => byMonth.get(start.format('YYYY-MM'))?.visits ?? 0)),
          innerValue: mean(group.map((start) => byMonth.get(start.format('YYYY-MM'))?.days ?? 0)),
        })),
      };
    }
    return {
      title: t('analytics.attendance.byMonth'),
      bars: starts.map<PillBar>((start) => {
        const month = byMonth.get(start.format('YYYY-MM'));
        return {
          label: toLabel(start),
          value: month?.visits ?? 0,
          innerValue: month?.days ?? 0,
        };
      }),
    };
  }, [attendance, window.from, window.to, memberId, router, t]);

  const onRefresh = () =>
    Promise.all(
      [
        membersQueryKeys.attendanceAnalyticsById(memberId, window.from, window.to),
        membersQueryKeys.usageAnalyticsById(memberId, window.from, window.to),
        membersQueryKeys.activityById(memberId),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );

  const fetchErrors: FetchError[] = [
    {
      title: t('analytics.onFetch.fail'),
      error: attendanceError,
      updatedAt: attendanceErrorUpdatedAt,
      onRetry: refetchAttendance,
    },
    {
      title: t('analytics.onFetch.fail'),
      error: usageError,
      updatedAt: usageErrorUpdatedAt,
      onRetry: refetchUsage,
    },
    {
      title: t('analytics.onFetch.fail'),
      error: activityError,
      updatedAt: activityErrorUpdatedAt,
      onRetry: refetchActivity,
    },
  ];

  const visitsCount = attendance?.visits ?? 0;
  const daysCount = attendance?.days;
  const elapsedDays = dayjs(window.to > today ? today : window.to).diff(window.from, 'day') + 1;
  const weeklyAverage = !isNil(daysCount) ? daysCount / (Math.max(elapsedDays, 1) / 7) : null;
  const minimumFirst = dayjs(window.to)
    .subtract(MEMBER_MINIMUM_SQUARES - 1, 'day')
    .format(DATE_FORMAT);
  const heatmapFirst = window.from < minimumFirst ? window.from : minimumFirst;
  const activityByDate = useMemo(
    () => new Map((activity ?? []).map((day) => [day.date, day])),
    [activity],
  );

  return (
    <ServiceLayout
      contentStyle={tw`pb-12 pt-6`}
      title={t('analytics.chart.title')}
      onRefresh={onRefresh}>
      <View onLayout={({ nativeEvent }) => setAvailableWidth(nativeEvent.layout.width)}>
        <View style={tw`mx-auto flex w-full max-w-xl flex-col gap-6 px-3`}>
          <View style={tw`relative mx-3`}>
            <WindowHeader
              cumulative={history.cumulative}
              lastDay={todayOffset}
              length={windowLength}
              offset={offset}
              pointedDay={pointedDay}
            />
            <AttendanceLineChart
              availableWidth={availableWidth}
              cumulative={history.cumulative}
              first={first}
              firstDay={dayjs(created).diff(first, 'day')}
              lastDay={todayOffset}
              length={windowLength}
              offset={offset}
              pointedDay={pointedDay}
              onDatesPress={() => setRangeSheetOpen(true)}
              onScrubEnd={onScrubEnd}
              onScrubStart={() => setDragging(true)}
            />
          </View>

          {historyLength > windowLength && (
            <View style={tw`mx-3 flex flex-row items-center gap-3`}>
              <AppIconButton
                disabled={window.from <= created}
                icon="chevron-left"
                onPress={() => commit(shiftWindow(-1))}
              />
              <View style={tw`grow basis-0`}>
                <RangeScrubber
                  length={windowLength}
                  offset={offset}
                  total={historyLength}
                  onCommit={onScrubEnd}
                  onDragStart={() => setDragging(true)}
                />
              </View>
              <AppIconButton
                disabled={window.to >= today}
                icon="chevron-right"
                onPress={() => commit(shiftWindow(1))}
              />
            </View>
          )}

          {isRangeSheetOpen && (
            <DateRangeBottomSheet
              initialRange={window}
              maximumDate={today}
              minimumDate={created}
              onClose={() => setRangeSheetOpen(false)}
              onSubmit={(next, key) => commit(next, key ? (SHEET_PRESET[key] ?? null) : null)}
            />
          )}

          <View style={tw`flex flex-col gap-2`}>
            <SectionTitle style={tw`mx-3`} title={t('analytics.chart.summary')}>
              <FetchBadge errors={fetchErrors} />
            </SectionTitle>
            <View style={tw`relative flex flex-col`}>
              {(isFetchingAttendance || isFetchingUsage) && (
                <LoadingProgressBar style={tw`absolute inset-x-0 top-0`} />
              )}
              <SummaryRow
                withBottomDivider
                description={
                  <AppText style={tw`text-sm font-normal text-slate-500 dark:text-neutral-500`}>
                    {t('analytics.chart.values.visits', { count: visitsCount })}
                  </AppText>
                }
                icon="clock-outline"
                label={t('analytics.chart.attendance')}
                loading={isSummaryLoading}
                value={
                  !isNil(daysCount) && (
                    <Trans
                      components={[
                        <AppText
                          key="emphasis"
                          style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                        />,
                      ]}
                      defaults={t('analytics.chart.values.days', {
                        count: daysCount,
                        value: formatNumber(daysCount),
                      })}
                      numberOfLines={1}
                      parent={AppText}
                      style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}
                    />
                  )
                }>
                <View style={{ marginHorizontal: -heatmapInset }}>
                  <ActivityHeatmap
                    activityByDate={activityByDate}
                    first={heatmapFirst}
                    index={0}
                    inset={heatmapInset}
                    key={`${window.from}-${window.to}`}
                    last={window.to}
                    periods={[window]}
                    onDayPress={() => {}}
                  />
                </View>
              </SummaryRow>
              <SummaryRow
                withBottomDivider
                description={
                  summary.subscriptionsCount ? (
                    <AppText style={tw`text-sm font-normal text-slate-500 dark:text-neutral-500`}>
                      {t('analytics.chart.values.ordered', { count: summary.subscriptionsCount })}
                    </AppText>
                  ) : undefined
                }
                icon="calendar-month"
                label={t('analytics.chart.subscriptions')}
                loading={isSummaryLoading}
                value={
                  !isNil(summary.subscriptionDays) && (
                    <Trans
                      components={[
                        <AppText
                          key="emphasis"
                          style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                        />,
                      ]}
                      defaults={t('analytics.chart.values.days', {
                        count: summary.subscriptionDays,
                        value: formatNumber(summary.subscriptionDays),
                      })}
                      numberOfLines={1}
                      parent={AppText}
                      style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}
                    />
                  )
                }
              />
              <SummaryRow
                withBottomDivider
                description={
                  summary.ticketsCount ? (
                    <AppText style={tw`text-sm font-normal text-slate-500 dark:text-neutral-500`}>
                      {t('analytics.chart.values.ordered', { count: summary.ticketsCount })}
                    </AppText>
                  ) : undefined
                }
                icon="ticket"
                label={t('analytics.chart.tickets')}
                loading={isSummaryLoading}
                value={
                  !isNil(summary.ticketDays) && (
                    <Trans
                      components={[
                        <AppText
                          key="emphasis"
                          style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                        />,
                      ]}
                      defaults={t('analytics.chart.values.days', {
                        count: summary.ticketDays,
                        value: formatNumber(summary.ticketDays),
                      })}
                      numberOfLines={1}
                      parent={AppText}
                      style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}
                    />
                  )
                }
              />
              <SummaryRow
                icon="calendar-week"
                label={t('analytics.chart.weeklyAverage')}
                loading={isSummaryLoading}
                value={
                  !isNil(weeklyAverage) && (
                    <Trans
                      components={[
                        <AppText
                          key="emphasis"
                          style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                        />,
                      ]}
                      defaults={t('analytics.chart.values.days', {
                        count: weeklyAverage,
                        value: formatNumber(weeklyAverage),
                      })}
                      numberOfLines={1}
                      parent={AppText}
                      style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}
                    />
                  )
                }>
                <WeekdaysBar byWeekday={attendance?.byWeekday ?? []} total={daysCount ?? 0} />
              </SummaryRow>
            </View>
          </View>

          {usage && <ContributionCard analytics={usage} />}

          {attendance && breakdown && (
            <BreakdownCard analytics={attendance} max={31} {...breakdown} />
          )}
        </View>
      </View>
    </ServiceLayout>
  );
};

export default AttendanceChartScreen;
