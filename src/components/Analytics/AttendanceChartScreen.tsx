import { mdiTrendingDown, mdiTrendingNeutral, mdiTrendingUp } from '@mdi/js';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Color from 'color';
import dayjs from 'dayjs';
import { BlurTargetView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  capitalize,
  compact,
  groupBy,
  isNil,
  maxBy,
  mean,
  range,
  round,
  sortBy,
  sumBy,
} from 'lodash';
import { MorphIcon } from 'morphicons/react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { View, type ViewInstance } from 'react-native';
import AnimatedProgressWheel from 'react-native-progress-wheel';
import Animated, {
  CSSTransitionProperties,
  Easing,
  SharedValue,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import tw, { useDeviceContext } from 'twrnc';
import ActivityHeatmap from '@/components/Analytics/ActivityHeatmap';
import AttendanceLineChart from '@/components/Analytics/AttendanceLineChart';
import PillBars, { barColors, PillBar } from '@/components/Analytics/PillBars';
import RangeScrubber from '@/components/Analytics/RangeScrubber';
import {
  CHART_PRESETS,
  ChartPreset,
  cumulate,
  DEFAULT_PRESET,
  getPresetWindow,
  getWindowAt,
  shiftPresetWindow,
  trailingTotalAt,
} from '@/components/Analytics/period';
import AppIcon from '@/components/AppIcon';
import AppIconButton from '@/components/AppIconButton';
import AppNumberFlow from '@/components/AppNumberFlow';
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
import { useAppPresence } from '@/context/presence';
import { trendStyle } from '@/helpers/analytics';
import { theme } from '@/helpers/colors';
import { AMOUNT_FORMAT_OPTIONS, fractionAmount } from '@/helpers/currency';
import { DATE_FORMAT } from '@/helpers/date';
import { HapticFeedbackType, vibrate } from '@/helpers/haptics';
import { formatNumber } from '@/helpers/numeric';
import {
  ApiAnalyticsPeriod,
  getMemberActivity,
  getMemberAttendanceAnalytics,
  getMemberProfile,
  getMemberUsageAnalytics,
} from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';
import useAuthStore from '@/stores/auth';

const SHEET_PRESET: Partial<Record<DateRangePreset, ChartPreset>> = {
  thisMonth: '1M',
  last3Months: '3M',
  last6Months: '6M',
  thisYear: '1Y',
};

const isPreset = (value?: string): value is ChartPreset =>
  CHART_PRESETS.includes(value as ChartPreset);

const CONTRIBUTION_TICKS = 40;
const CONTRIBUTION_COLORS = {
  tickets: theme.blueCrayola,
  subscriptions: theme.meatBrown,
  debt: tw.color('red-500') as string,
};

const PERCENT_FORMAT: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 0 };
const FLEX_TRANSITION: CSSTransitionProperties = {
  transitionProperty: 'flexGrow',
  transitionDuration: 400,
  transitionTimingFunction: 'ease-out',
};
const WEEKDAYS_ORDER = [1, 2, 3, 4, 5, 6, 0];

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
  loading,
}: {
  byWeekday: { weekday: number; attendanceCount: number }[];
  total: number;
  loading: boolean;
}) => {
  const { t, i18n } = useTranslation();
  const weekdays = WEEKDAYS_ORDER.map((weekday, index) => ({
    key: String(weekday),
    label: capitalize(dayjs().day(weekday).format('ddd').replace(/\.$/, '')),
    attendance: byWeekday.find((day) => day.weekday === weekday)?.attendanceCount ?? 0,
    color: WEEKDAY_SHADES[index],
  })).filter(({ attendance }) => attendance > 0);
  const others = sumBy(
    weekdays.filter(({ attendance }) => attendance / total < 0.1),
    'attendance',
  );
  const segments = [
    ...weekdays.filter(({ attendance }) => attendance / total >= 0.1),
    ...(others
      ? [
          {
            key: 'others',
            label: t('analytics.chart.otherWeekdays'),
            attendance: others,
            color: tw.color('gray-400') ?? 'gray',
          },
        ]
      : []),
  ];
  const favorite = maxBy(weekdays, 'attendance')?.key;
  const shown = sumBy(segments, 'attendance');

  return (
    <View style={tw`flex flex-col gap-1.5`}>
      <View
        style={[
          tw`flex h-7 flex-row gap-0.5 overflow-hidden rounded-full`,
          !segments.length && tw`bg-gray-200 dark:bg-neutral-700`,
        ]}>
        {segments.map(({ key, attendance, color }) => (
          <Animated.View
            key={key}
            style={[
              tw`items-center justify-center overflow-hidden`,
              { flexGrow: attendance / shown, flexBasis: 0, backgroundColor: color },
              FLEX_TRANSITION,
            ]}>
            <AppNumberFlow
              format={PERCENT_FORMAT}
              loading={loading}
              locales={[i18n.language]}
              style={tw`text-xs font-semibold text-white`}
              value={attendance / total}
            />
          </Animated.View>
        ))}
      </View>
      <View style={tw`flex flex-row gap-0.5`}>
        {segments.map(({ key, label, attendance }) => (
          <Animated.View
            key={key}
            style={[
              tw`items-center`,
              { flexGrow: attendance / shown, flexBasis: 0 },
              FLEX_TRANSITION,
            ]}>
            {key === 'others' ? (
              <View style={tw`relative h-5 self-stretch`}>
                <View style={tw`absolute -inset-x-12 inset-y-0 items-center`}>
                  <AppText style={tw`text-center text-sm text-slate-500 dark:text-neutral-400`}>
                    {label}
                  </AppText>
                </View>
              </View>
            ) : (
              <View style={tw`flex flex-row items-center gap-0.5`}>
                {key === favorite && (
                  <AppIcon color={tw.color('amber-500')} icon="star" size={12} />
                )}
                <AppText
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                  numberOfLines={1}
                  style={tw`shrink text-center text-sm text-slate-500 dark:text-neutral-400`}>
                  {label}
                </AppText>
              </View>
            )}
            <AppNumberFlow
              loading={loading}
              locales={[i18n.language]}
              style={tw`text-xs text-slate-400 dark:text-neutral-500`}
              suffix={t('analytics.chart.suffixes.weekdayDays')}
              value={attendance}
            />
          </Animated.View>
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
  const [displayedTotal, setDisplayedTotal] = useState(0);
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
  const totalText = useDerivedValue(() => formatDays(totals.value.total, decimalSeparator));
  const previousText = useDerivedValue(
    () => `${formatDays(totals.value.previous, decimalSeparator)} ${previously}`,
  );
  const deltaText = useDerivedValue(() => {
    const { delta } = totals.value;
    return delta ? `${delta > 0 ? '+' : '−'}${formatDays(Math.abs(delta), decimalSeparator)}` : '';
  });
  useAnimatedReaction(
    () => Math.round(totals.value.total * 10) / 10,
    (value, previousValue) => {
      if (value !== previousValue) scheduleOnRN(setDisplayedTotal, value);
    },
  );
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
    <LinearGradient
      colors={
        tw.prefixMatch('dark')
          ? ['#18181bff', '#18181bcc', '#18181b00']
          : ['#f9fafbff', '#f9fafbcc', '#f9fafb00']
      }
      end={{ x: 0, y: 1 }}
      pointerEvents="none"
      start={{ x: 0, y: 0.5 }}
      style={tw`absolute left-0 top-0 flex min-w-64 flex-col pb-4 pr-3`}>
      <View style={tw`flex flex-row items-baseline`}>
        <ReanimatedText
          style={tw`text-4xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}
          text={totalText}
        />
        <AppText style={tw`ml-1.5 text-xl font-medium text-slate-500 dark:text-neutral-400`}>
          {t('analytics.chart.units.days', { count: displayedTotal })}
        </AppText>
        {hasPrevious && (
          <ReanimatedText
            style={[tw`ml-3 text-xl font-medium`, trendStyle(trend)]}
            text={deltaText}
          />
        )}
      </View>
      {hasPrevious && (
        <View style={tw`flex flex-row items-center gap-1`}>
          <MorphIcon
            color={tw.prefixMatch('dark') ? tw.color('neutral-400') : tw.color('slate-500')}
            icon={[
              [
                'path',
                {
                  d: trend > 0 ? mdiTrendingUp : trend < 0 ? mdiTrendingDown : mdiTrendingNeutral,
                  fill: 'currentColor',
                  stroke: 'none',
                },
              ],
            ]}
            size={18}
          />
          <ReanimatedText
            style={tw`text-base text-slate-500 dark:text-neutral-400`}
            text={previousText}
          />
        </View>
      )}
    </LinearGradient>
  );
};

const AttendanceChartScreen = () => {
  useDeviceContext(tw);
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { selectActivity } = useAppPresence();
  const authStore = useAuthStore();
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
    isFetching: isFetchingActivity,
    data: activity,
    error: activityError,
    errorUpdatedAt: activityErrorUpdatedAt,
    refetch: refetchActivity,
  } = useQuery({
    queryKey: membersQueryKeys.activityById(memberId),
    queryFn: () => getMemberActivity(memberId),
  });

  const hasRange = Boolean(
    params.from &&
    params.to &&
    dayjs(params.from).isValid() &&
    dayjs(params.to).isValid() &&
    params.from <= params.to,
  );
  const [preset, setPreset] = useState<ChartPreset | null>(() => {
    if (isPreset(params.preset)) return params.preset;
    return hasRange ? null : DEFAULT_PRESET;
  });
  const [isRangeSheetOpen, setRangeSheetOpen] = useState(false);
  const [window, setWindow] = useState<ApiAnalyticsPeriod>(() =>
    hasRange && params.from && params.to
      ? { from: params.from, to: params.to }
      : getPresetWindow(DEFAULT_PRESET, today, ''),
  );
  const [isDragging, setDragging] = useState(false);

  const created = profile ? dayjs(profile.created).format(DATE_FORMAT) : window.from;
  const first = window.from < created ? window.from : created;
  const visitsRange = useMemo(() => {
    const dates = sortBy((activity ?? []).filter(({ value }) => value > 0).map(({ date }) => date));
    return dates.length ? { from: dates[0], to: dates[dates.length - 1] } : undefined;
  }, [activity]);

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
  const navigationBlurTarget = useRef<ViewInstance | null>(null);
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

  const isSummaryLoading = useMemo(
    () => isDragging || isFetchingAttendance || isFetchingUsage,
    [isDragging, isFetchingAttendance, isFetchingUsage],
  );

  const summary = useMemo(() => {
    const contribution = usage?.contribution;
    const ticketAttendance = contribution
      ? contribution.tickets.count + (contribution.debt?.count ?? 0)
      : undefined;
    const totalAttendance = contribution
      ? contribution.subscriptions.attendanceCount + (ticketAttendance ?? 0)
      : 0;
    const ticketPrice = usage?.ticketPrice || null;
    const costPerDay = usage?.averageContributionPerDay ?? null;
    return {
      subscriptionsCount: usage?.orders.subscriptions.quantity,
      ticketsCount: usage?.orders.tickets.quantity,
      subscriptionAttendance: contribution?.subscriptions.attendanceCount,
      ticketAttendance,
      subscriptionShare: totalAttendance
        ? (contribution?.subscriptions.attendanceCount ?? 0) / totalAttendance
        : 0,
      ticketShare: totalAttendance ? (ticketAttendance ?? 0) / totalAttendance : 0,
      costPerDay,
      ticketPrice,
      costPerDayDelta: costPerDay !== null && ticketPrice ? costPerDay / ticketPrice - 1 : 0,
    };
  }, [usage]);

  const contribution = useMemo(() => {
    if (usage && !(usage.contribution.amount > 0 || usage.attendanceCount > 0)) return null;
    const receivedValue = usage?.receivedValue ?? 0;
    const subscriptions = usage?.contribution.subscriptions ?? { count: 0, amount: 0 };
    const tickets = usage?.contribution.tickets ?? { count: 0, amount: 0 };
    const debt = usage?.contribution.debt ?? { count: 0, amount: 0 };
    const amount = usage?.contribution.amount ?? 0;
    const saved = receivedValue - amount - debt.amount;
    const hasSavings = Math.round(saved) > 0;
    const max = hasSavings ? receivedValue : amount + debt.amount;
    const toTicks = (value: number) =>
      max > 0 ? Math.round((value / max) * CONTRIBUTION_TICKS) : 0;
    const contributionTicks = toTicks(amount);
    const subscriptionsTicks = Math.min(toTicks(subscriptions.amount), contributionTicks);
    const gray = tw.prefixMatch('dark')
      ? (tw.color('zinc-500') as string)
      : (tw.color('gray-400') as string);
    const toColors = (segments: { ticks: number; color: string }[]) =>
      segments.flatMap(({ ticks, color }) => Array<string>(ticks).fill(color));
    return {
      amount,
      saved,
      hasSavings,
      rows: [
        toColors([
          { ticks: subscriptionsTicks, color: CONTRIBUTION_COLORS.subscriptions },
          { ticks: contributionTicks - subscriptionsTicks, color: CONTRIBUTION_COLORS.tickets },
          { ticks: toTicks(debt.amount), color: CONTRIBUTION_COLORS.debt },
        ]),
        ...(hasSavings ? [toColors([{ ticks: toTicks(receivedValue), color: gray }])] : []),
      ],
      legend: compact([
        subscriptions.count > 0 && {
          key: 'subscriptions',
          color: CONTRIBUTION_COLORS.subscriptions,
          label: t('analytics.usage.subscriptionsOrdered', {
            count: subscriptions.count,
            value: formatNumber(subscriptions.count),
          }),
          amount: subscriptions.amount,
        },
        tickets.count > 0 && {
          key: 'tickets',
          color: CONTRIBUTION_COLORS.tickets,
          label: t('analytics.usage.ticketsConsumed', {
            count: tickets.count,
            value: formatNumber(tickets.count),
          }),
          amount: tickets.amount,
        },
        debt.count > 0 && {
          key: 'debt',
          color: CONTRIBUTION_COLORS.debt,
          label: t('analytics.usage.ticketsOwed', {
            count: debt.count,
            value: formatNumber(debt.count),
          }),
          amount: debt.amount,
        },

        hasSavings && {
          key: 'value',
          color: gray,
          label: t('analytics.usage.savings.ticketValue'),
          amount: receivedValue,
        },
      ]),
    };
  }, [usage, t]);

  const breakdown = useMemo(() => {
    const months = attendance?.byMonth ?? [];
    const end = dayjs(window.to).add(1, 'day');
    if (dayjs(window.from).add(3, 'month').isAfter(end)) return null;
    const byMonth = new Map(months.map((month) => [month.month, month]));
    const starts: dayjs.Dayjs[] = [];
    for (let m = dayjs(window.from).startOf('month'); m.isBefore(end); m = m.add(1, 'month')) {
      starts.push(m);
    }
    const contributionByMonth = new Map(
      usage?.contribution.byMonth.map((month) => [month.month, month]),
    );
    const toLabel = (start: dayjs.Dayjs) => start.format('MMMM');
    const toBar = (group: dayjs.Dayjs[]): PillBar => {
      const keys = group.map((start) => start.format('YYYY-MM'));
      const tickets = mean(keys.map((key) => contributionByMonth.get(key)?.tickets.count ?? 0));
      const debt = mean(keys.map((key) => contributionByMonth.get(key)?.debt?.count ?? 0));
      const subscriptionAttendance = mean(
        keys.map((key) => contributionByMonth.get(key)?.subscriptions.attendanceCount ?? 0),
      );
      const visits = mean(keys.map((key) => byMonth.get(key)?.visitsCount ?? 0));
      return {
        label: toLabel(group[0]),
        value: visits,
        innerValue: mean(keys.map((key) => byMonth.get(key)?.attendanceCount ?? 0)),
        details: compact([
          visits > 0 && {
            label: t('analytics.attendance.monthVisits', {
              count: visits,
              value: formatNumber(visits),
            }),
            color: barColors(tw.prefixMatch('dark')).outer,
          },
          subscriptionAttendance > 0 && {
            label: t('analytics.attendance.monthSubscriptionDays', {
              count: subscriptionAttendance,
              value: formatNumber(subscriptionAttendance),
            }),
            color: theme.meatBrown,
          },
          tickets > 0 && {
            label: t('analytics.attendance.monthTickets', {
              count: tickets,
              value: formatNumber(tickets),
            }),
            color: theme.blueCrayola,
          },
          debt > 0 && {
            label: t('analytics.usage.ticketsOwed', {
              count: debt,
              value: formatNumber(debt),
            }),
            color: CONTRIBUTION_COLORS.debt,
          },
        ]),
      };
    };
    if (dayjs(window.from).add(1, 'year').isBefore(end)) {
      const groups = sortBy(Object.values(groupBy(starts, (start) => start.month())), ([start]) =>
        start.month(),
      );
      return {
        title: t('analytics.attendance.byMonthAverage'),
        bars: groups.map(toBar),
      };
    }
    return {
      title: t('analytics.attendance.byMonth'),
      bars: starts.map((start) => ({
        ...toBar([start]),
        onPress: () =>
          router.push({
            pathname: '/analytics/attendance/[memberId]',
            params: {
              memberId,
              from: start.format(DATE_FORMAT),
              to: start.endOf('month').format(DATE_FORMAT),
            },
          }),
      })),
    };
  }, [attendance, usage, window.from, window.to, memberId, router, t]);

  const fetchErrors: FetchError[] = [
    {
      title: t('analytics.onFetchAttendance.fail'),
      error: attendanceError,
      updatedAt: attendanceErrorUpdatedAt,
      onRetry: refetchAttendance,
    },
    {
      title: t('analytics.onFetchUsage.fail'),
      error: usageError,
      updatedAt: usageErrorUpdatedAt,
      onRetry: refetchUsage,
    },
    {
      title: t('analytics.onFetchActivity.fail'),
      error: activityError,
      updatedAt: activityErrorUpdatedAt,
      onRetry: refetchActivity,
    },
  ];

  const visitsCount = attendance?.visitsCount ?? 0;
  const attendanceCount = attendance?.attendanceCount;
  const elapsedDays = dayjs(window.to > today ? today : window.to).diff(window.from, 'day') + 1;
  const weeklyAverage = !isNil(attendanceCount)
    ? round(attendanceCount / (Math.max(elapsedDays, 1) / 7), 2)
    : null;
  const activityByDate = useMemo(
    () => new Map((activity ?? []).map((day) => [day.date, day])),
    [activity],
  );

  return (
    <ServiceLayout
      contentStyle={tw`pb-12 pt-6`}
      description={
        memberId !== authStore.user?.id
          ? compact([profile?.firstName, profile?.lastName]).join(' ') || undefined
          : undefined
      }
      title={t('analytics.chart.title')}>
      <View onLayout={({ nativeEvent }) => setAvailableWidth(nativeEvent.layout.width)}>
        <View style={tw`mx-auto flex w-full max-w-xl flex-col px-3`}>
          <View style={tw`relative mx-3`}>
            <AttendanceLineChart
              availableWidth={availableWidth}
              cumulative={history.cumulative}
              first={first}
              firstDay={dayjs(created).diff(first, 'day')}
              lastDay={todayOffset}
              length={windowLength}
              offset={offset}
              pointedDay={pointedDay}
              renderHeader={() => (
                <WindowHeader
                  cumulative={history.cumulative}
                  lastDay={todayOffset}
                  length={windowLength}
                  offset={offset}
                  pointedDay={pointedDay}
                />
              )}
              windowOffset={windowOffset}
              onDatesPress={() => setRangeSheetOpen(true)}
              onScrubEnd={onScrubEnd}
              onScrubStart={() => setDragging(true)}
              onZoom={(day, length) =>
                day === windowOffset && length === windowLength
                  ? setDragging(false)
                  : commit(getWindowAt(first, day, length), null)
              }
            />
          </View>

          <View style={tw`relative mx-3 mt-6 flex flex-row items-center gap-3`}>
            <BlurTargetView
              ref={navigationBlurTarget}
              style={tw`absolute inset-0 bg-gray-50 dark:bg-zinc-900`}
            />
            <AppIconButton
              blurTarget={navigationBlurTarget}
              disabled={window.from <= created}
              icon="chevron-left"
              onPress={() => commit(shiftWindow(-1))}
            />
            <View style={tw`grow basis-0`}>
              <RangeScrubber
                cumulative={history.cumulative}
                length={windowLength}
                offset={offset}
                total={historyLength}
                onCommit={onScrubEnd}
                onDragStart={() => setDragging(true)}
              />
            </View>
            <AppIconButton
              blurTarget={navigationBlurTarget}
              disabled={window.to >= today}
              icon="chevron-right"
              onPress={() => commit(shiftWindow(1))}
            />
          </View>

          <View style={tw`mt-12 flex flex-col gap-2`}>
            <SectionTitle
              loading={isFetchingAttendance || isFetchingUsage || isFetchingActivity}
              style={tw`mx-3`}
              title={t('analytics.chart.summary')}>
              <FetchBadge
                errors={fetchErrors}
                loading={isFetchingAttendance || isFetchingUsage || isFetchingActivity}
              />
            </SectionTitle>
            <View style={tw`relative flex flex-col`}>
              <ServiceRow
                label={t('analytics.chart.attendance')}
                prefixIcon="clock-outline"
                renderDescription={() =>
                  isSummaryLoading ? (
                    <View style={tw`mt-1.5`}>
                      <LoadingSkeleton height={14} width={64} />
                    </View>
                  ) : (
                    <AppText style={tw`text-sm font-normal text-slate-500 dark:text-neutral-500`}>
                      {t('analytics.chart.values.visits', { count: visitsCount })}
                    </AppText>
                  )
                }
                style={tw`px-3`}>
                {isSummaryLoading ? (
                  <LoadingSkeleton height={24} width={96} />
                ) : (
                  <Trans
                    components={[
                      <AppText
                        key="emphasis"
                        style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                      />,
                    ]}
                    defaults={t('analytics.chart.values.days', {
                      count: attendanceCount ?? 0,
                    })}
                    numberOfLines={1}
                    parent={AppText}
                    style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}
                  />
                )}
              </ServiceRow>
              <View style={tw`flex flex-col gap-4 px-3`}>
                <View style={{ marginHorizontal: -heatmapInset }}>
                  <ActivityHeatmap
                    activityByDate={activityByDate}
                    first={first}
                    inset={heatmapInset}
                    last={last}
                    loading={isFetchingActivity}
                    period={window}
                    onDayPress={(day) => {
                      const activityFound = activityByDate.get(day);
                      if (activityFound) {
                        vibrate(HapticFeedbackType.Light);
                        selectActivity(activityFound);
                      }
                    }}
                  />
                </View>
                <Divider />
              </View>
              <ServiceRow
                label={t('analytics.chart.weeklyAverage')}
                prefixIcon="calendar-week"
                style={tw`px-3`}>
                {isSummaryLoading ? (
                  <LoadingSkeleton height={24} width={96} />
                ) : (
                  <Trans
                    components={[
                      <AppText
                        key="emphasis"
                        style={tw`font-semibold text-slate-900 dark:text-gray-200`}
                      />,
                    ]}
                    defaults={t('analytics.chart.values.days', {
                      count: weeklyAverage ?? 0,
                    })}
                    numberOfLines={1}
                    parent={AppText}
                    style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}
                  />
                )}
              </ServiceRow>
              <View style={tw`px-3 pb-4`}>
                <WeekdaysBar
                  byWeekday={attendance?.byWeekday ?? []}
                  loading={isSummaryLoading}
                  total={attendanceCount ?? 0}
                />
              </View>
            </View>
          </View>

          <View style={tw`mt-6 flex flex-row gap-4`}>
            <View
              style={tw`relative flex grow basis-0 flex-col items-start gap-1 rounded-3xl bg-gray-200 py-4 pl-4 dark:bg-neutral-800/80`}>
              <AppIcon
                color={tw.prefixMatch('dark') ? tw.color('stone-400') : tw.color('gray-700')}
                icon="calendar-month"
                size={32}
              />
              <View style={tw`absolute right-3 top-3 items-center justify-center`}>
                <AnimatedProgressWheel
                  rounded
                  animateFromValue={0}
                  backgroundColor={
                    (tw.prefixMatch('dark') ? tw.color('zinc-700') : tw.color('gray-200')) as string
                  }
                  color={theme.meatBrown}
                  duration={1000}
                  easing={Easing.inOut(Easing.ease)}
                  max={100}
                  progress={Math.round(summary.subscriptionShare * 100)}
                  rotation={'-90deg'}
                  size={44}
                  width={4}
                />
                <View style={tw`absolute`}>
                  <AppNumberFlow
                    format={PERCENT_FORMAT}
                    loading={isSummaryLoading}
                    locales={[i18n.language]}
                    style={tw`text-xs font-normal text-slate-500 dark:text-neutral-400`}
                    value={summary.subscriptionShare}
                  />
                </View>
              </View>
              <AppNumberFlow
                loading={isSummaryLoading}
                locales={[i18n.language]}
                style={tw`text-base font-normal text-slate-500 dark:text-neutral-500`}
                suffix={t('analytics.usage.suffixes.subscriptions', {
                  count: summary.subscriptionsCount ?? 0,
                })}
                value={summary.subscriptionsCount ?? 0}
              />
              {isSummaryLoading ? (
                <LoadingSkeleton height={28} width={96} />
              ) : (
                <Trans
                  components={[
                    <AppText
                      key="emphasis"
                      numberOfLines={1}
                      style={tw`text-2xl font-semibold text-slate-900 dark:text-gray-200`}
                    />,
                  ]}
                  defaults={t('analytics.chart.values.days', {
                    count: summary.subscriptionAttendance ?? 0,
                  })}
                  numberOfLines={1}
                  parent={AppText}
                  style={tw`text-base font-normal text-slate-500 dark:text-neutral-500`}
                />
              )}
            </View>
            <View
              style={tw`relative flex grow basis-0 flex-col items-start gap-1 rounded-3xl bg-gray-200 py-4 pl-4 dark:bg-neutral-800/80`}>
              <AppIcon
                color={tw.prefixMatch('dark') ? tw.color('stone-400') : tw.color('gray-700')}
                icon="ticket"
                size={32}
              />
              <View style={tw`absolute right-3 top-3 items-center justify-center`}>
                <AnimatedProgressWheel
                  rounded
                  animateFromValue={0}
                  backgroundColor={
                    (tw.prefixMatch('dark') ? tw.color('zinc-700') : tw.color('gray-200')) as string
                  }
                  color={theme.blueCrayola}
                  duration={1000}
                  easing={Easing.inOut(Easing.ease)}
                  max={100}
                  progress={Math.round(summary.ticketShare * 100)}
                  rotation={'-90deg'}
                  size={44}
                  width={4}
                />
                <View style={tw`absolute`}>
                  <AppNumberFlow
                    format={PERCENT_FORMAT}
                    loading={isSummaryLoading}
                    locales={[i18n.language]}
                    style={tw`text-xs font-normal text-slate-500 dark:text-neutral-400`}
                    value={summary.ticketShare}
                  />
                </View>
              </View>
              <AppNumberFlow
                loading={isSummaryLoading}
                locales={[i18n.language]}
                style={tw`text-base font-normal text-slate-500 dark:text-neutral-500`}
                suffix={t('analytics.usage.suffixes.ticketsOrdered', {
                  count: summary.ticketsCount ?? 0,
                })}
                value={summary.ticketsCount ?? 0}
              />
              {isSummaryLoading ? (
                <LoadingSkeleton height={28} width={96} />
              ) : (
                <Trans
                  components={[
                    <AppText
                      key="emphasis"
                      numberOfLines={1}
                      style={tw`text-2xl font-semibold text-slate-900 dark:text-gray-200`}
                    />,
                  ]}
                  defaults={t('analytics.chart.values.consumed', {
                    count: summary.ticketAttendance ?? 0,
                  })}
                  numberOfLines={1}
                  parent={AppText}
                  style={tw`text-base font-normal text-slate-500 dark:text-neutral-500`}
                />
              )}
            </View>
          </View>

          {contribution && (
            <View
              style={tw`mt-4 flex flex-col gap-5 rounded-3xl bg-gray-200 p-4 dark:bg-neutral-800/80`}>
              <View style={tw`flex flex-row gap-4`}>
                <View style={tw`flex grow basis-0 flex-col`}>
                  <AppIcon
                    color={tw.prefixMatch('dark') ? tw.color('stone-400') : tw.color('gray-700')}
                    icon="hand-coin-outline"
                    size={32}
                  />
                  <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
                    {t('analytics.usage.title')}
                  </AppText>
                  <View style={tw`self-start overflow-hidden`}>
                    <AppNumberFlow
                      format={AMOUNT_FORMAT_OPTIONS}
                      loading={isFetchingUsage}
                      locales={[i18n.language]}
                      style={tw`text-3xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}
                      value={contribution.amount}
                    />
                  </View>
                </View>
                {contribution.hasSavings && (
                  <View style={tw`flex grow basis-0 flex-col pl-4`}>
                    <AppIcon
                      color={tw.prefixMatch('dark') ? tw.color('stone-400') : tw.color('gray-700')}
                      icon="piggy-bank-outline"
                      size={32}
                    />
                    <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
                      {t('analytics.usage.savings.saved')}
                    </AppText>
                    <AppNumberFlow
                      format={AMOUNT_FORMAT_OPTIONS}
                      loading={isFetchingUsage}
                      locales={[i18n.language]}
                      style={tw`text-3xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}
                      value={contribution.saved}
                    />
                  </View>
                )}
              </View>
              <View style={tw`flex flex-col gap-3`}>
                {contribution.rows.map((colors, row) => (
                  <View key={`row-${row}`} style={tw`flex flex-row justify-between`}>
                    {Array.from({ length: CONTRIBUTION_TICKS }, (_, index) => (
                      <View
                        key={`tick-${index}`}
                        style={[
                          tw`h-7 w-[3px] rounded-full`,
                          {
                            backgroundColor:
                              colors[index] ??
                              (tw.prefixMatch('dark')
                                ? tw.color('zinc-700')
                                : tw.color('gray-200')),
                          },
                        ]}
                      />
                    ))}
                  </View>
                ))}
              </View>
              <View style={tw`flex flex-col gap-y-1`}>
                {contribution.legend.map(({ key, color, label, amount }) => (
                  <View key={key} style={tw`flex flex-row items-center gap-1.5`}>
                    <View style={[tw`size-2.5 rounded-full`, { backgroundColor: color }]} />
                    <AppText style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}>
                      {label}
                    </AppText>
                    <View style={tw`ml-auto`}>
                      <AppNumberFlow
                        format={{
                          ...AMOUNT_FORMAT_OPTIONS,
                          minimumFractionDigits: amount % 1 ? 2 : 0,
                        }}
                        loading={isFetchingUsage}
                        locales={[i18n.language]}
                        style={tw`text-base font-medium text-slate-900 dark:text-gray-200`}
                        value={amount}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
          {summary.costPerDay !== null &&
            !!summary.ticketPrice &&
            Math.round(summary.costPerDayDelta * 100) !== 0 && (
              <View
                style={tw`relative mt-4 flex flex-col items-start gap-1 rounded-3xl bg-gray-200 p-4 dark:bg-neutral-800/80`}>
                <AppIcon
                  color={tw.prefixMatch('dark') ? tw.color('stone-400') : tw.color('gray-700')}
                  icon="cash-clock"
                  size={32}
                />
                <AppText
                  numberOfLines={1}
                  style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}>
                  {t('analytics.usage.costPerDay')}
                </AppText>
                <View style={tw`flex w-full flex-row items-baseline gap-2`}>
                  <AppText
                    numberOfLines={1}
                    style={tw`text-3xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
                    {fractionAmount(summary.costPerDay, undefined, i18n.language)}
                  </AppText>
                  <AppText
                    numberOfLines={1}
                    style={tw`shrink text-sm font-normal text-slate-500 dark:text-neutral-500`}>
                    {t('analytics.usage.ticketPrice', {
                      amount: fractionAmount(summary.ticketPrice, undefined, i18n.language),
                    })}
                  </AppText>
                  <View
                    style={[
                      tw`ml-auto self-end rounded-full px-2.5 py-0.5`,
                      summary.costPerDayDelta < 0
                        ? tw`bg-green-100 dark:bg-green-900/80`
                        : tw`bg-red-100 dark:bg-red-900/80`,
                    ]}>
                    <AppNumberFlow
                      format={{ ...PERCENT_FORMAT, signDisplay: 'exceptZero' }}
                      loading={isFetchingUsage}
                      locales={[i18n.language]}
                      style={tw.style(
                        'text-base font-semibold leading-5',
                        summary.costPerDayDelta < 0
                          ? 'text-green-800 dark:text-green-200'
                          : 'text-red-800 dark:text-red-200',
                      )}
                      value={summary.costPerDayDelta}
                    />
                  </View>
                </View>
              </View>
            )}

          {attendance?.visitsCount !== 0 && breakdown && (
            <View style={tw`mt-12 flex flex-col gap-2`}>
              <SectionTitle style={tw`mx-3`} title={breakdown.title}>
                <FetchBadge
                  errors={fetchErrors}
                  loading={isFetchingAttendance || isFetchingUsage}
                />
              </SectionTitle>
              <View
                style={tw`relative overflow-hidden rounded-3xl bg-gray-200 p-4 dark:bg-neutral-800/80`}>
                {(isFetchingAttendance || isFetchingUsage) && (
                  <LoadingProgressBar style={tw`absolute inset-x-0 top-0`} />
                )}
                <PillBars
                  bars={breakdown.bars}
                  loading={isFetchingAttendance || isFetchingUsage}
                  max={31}
                />
              </View>
            </View>
          )}
        </View>
      </View>

      {isRangeSheetOpen && (
        <DateRangeBottomSheet
          initialRange={window}
          maximumDate={today}
          minimumDate={created}
          visitsRange={visitsRange}
          onClose={() => setRangeSheetOpen(false)}
          onSubmit={(next, key) => commit(next, key ? (SHEET_PRESET[key] ?? null) : null)}
        />
      )}
    </ServiceLayout>
  );
};

export default AttendanceChartScreen;
