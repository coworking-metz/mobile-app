import { keepPreviousData, useQuery } from '@tanstack/react-query';
import dayjs, { Dayjs } from 'dayjs';
import { useRouter } from 'expo-router';
import { TFunction } from 'i18next';
import { range } from 'lodash';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import tw from 'twrnc';
import {
  AttendanceCard,
  BreakdownCard,
  WeekdaysCard,
} from '@/components/Analytics/AttendanceCards';
import { PillBar } from '@/components/Analytics/PillBars';
import { ContributionCard, ContributionSplitCard } from '@/components/Analytics/UsageCards';
import {
  AnalyticsGranularity,
  cumulate,
  DATE_FORMAT,
  getPeriod,
  getPeriodDays,
  getPreviousPeriod,
  GRANULARITY_PRESET,
} from '@/components/Analytics/period';
import ErrorState from '@/components/ErrorState';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { isSilentError } from '@/helpers/error';
import {
  ApiAnalyticsPeriod,
  ApiMemberActivity,
  ApiMemberAttendanceAnalytics,
  getMemberActivity,
  getMemberAttendanceAnalytics,
  getMemberUsageAnalytics,
} from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';

/**
 * Analytics of a period. While another period loads, the previous one stays displayed,
 * so figures animate from the old values to the new ones instead of blinking through a skeleton.
 */
const getAttendanceQuery = (memberId: string, { from, to }: ApiAnalyticsPeriod) => ({
  queryKey: membersQueryKeys.attendanceAnalyticsById(memberId, from, to),
  queryFn: () => getMemberAttendanceAnalytics(memberId, { from, to }),
});

export const useMemberAnalytics = (memberId: string, { from, to }: ApiAnalyticsPeriod) => {
  const attendance = useQuery({
    ...getAttendanceQuery(memberId, { from, to }),
    placeholderData: keepPreviousData,
  });
  const usage = useQuery({
    queryKey: membersQueryKeys.usageAnalyticsById(memberId, from, to),
    queryFn: () => getMemberUsageAnalytics(memberId, { from, to }),
    placeholderData: keepPreviousData,
  });
  return { attendance, usage };
};

/** Title of a period: its year, its month, or the dates of its week */
export const formatPeriodTitle = (start: Dayjs, granularity: AnalyticsGranularity) => {
  switch (granularity) {
    case 'year':
      return start.format('YYYY');
    case 'month':
      return start.format('MMMM YYYY');
    default:
      return `${start.format('D MMM')} – ${start.endOf('isoWeek').format('D MMM YYYY')}`;
  }
};

/** Name of the previous period in "vs …" deltas */
const getComparedTo = (start: Dayjs, granularity: AnalyticsGranularity, t: TFunction) => {
  const previousStart = dayjs(getPreviousPeriod(start, granularity).from);
  if (granularity === 'year') return previousStart.format('YYYY');
  if (granularity === 'month') return previousStart.format('MMMM');
  return t('analytics.delta.previousWeek');
};

/** Dates of a week, the month only once when it does not change: "11 - 17 Apr", "28 Mar - 3 Apr" */
const formatWeekRange = (weekStart: Dayjs) => {
  const weekEnd = weekStart.endOf('isoWeek');
  const startFormat = weekStart.isSame(weekEnd, 'month') ? 'D' : 'D MMM';
  // without the abbreviation dot, as the month names of the yearly bars
  return `${weekStart.format(startFormat)} - ${weekEnd.format('D MMM')}`.replace(/\./g, '');
};

const weekKey = (day: Dayjs) => `${day.isoWeekYear()}-W${String(day.isoWeek()).padStart(2, '0')}`;

const CardSkeleton = () => (
  <View style={tw`h-44 w-full overflow-hidden rounded-3xl bg-white dark:bg-zinc-800`}>
    <LoadingSkeleton height="100%" width="100%" />
  </View>
);

/** Visits of a period compared with the previous one, titled with the period: one page of the pager */
export const PeriodAttendanceCard = memo(function PeriodCard({
  memberId,
  granularity,
  start,
  activityByDate,
}: {
  memberId: string;
  granularity: AnalyticsGranularity;
  start: Dayjs;
  activityByDate: Map<string, ApiMemberActivity>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const period = getPeriod(start, granularity);
  const previousPeriod = getPreviousPeriod(start, granularity);
  const { data: current } = useQuery(getAttendanceQuery(memberId, period));
  const { data: previous } = useQuery(getAttendanceQuery(memberId, previousPeriod));

  const cumulative = useMemo(() => {
    if (!activityByDate.size) return undefined;
    // one point per week over a year: same curve, far fewer SVG points
    const step = granularity === 'year' ? 7 : 1;
    const valuesOf = (days: string[]) =>
      cumulate(days.map((day) => activityByDate.get(day)?.value ?? 0)).filter(
        (_, index, all) => index % step === step - 1 || index === all.length - 1,
      );
    return {
      current: valuesOf(getPeriodDays(period)),
      previous: valuesOf(getPeriodDays(previousPeriod)),
    };
  }, [activityByDate, granularity, period.from, previousPeriod.from]);

  if (!current) return <CardSkeleton />;
  return (
    <AttendanceCard
      analytics={current}
      comparedTo={getComparedTo(start, granularity, t)}
      cumulative={cumulative}
      previous={previous}
      title={formatPeriodTitle(start, granularity)}
      onChartPress={() =>
        router.push({
          pathname: '/analytics/[memberId]/chart',
          params: { memberId, ...period, preset: GRANULARITY_PRESET[granularity] },
        })
      }
    />
  );
});

/**
 * Analytics cards of a period (a year, a month or a week), below the visits pager.
 * A single instance: changing period only changes its data.
 */
const AnalyticsPage = ({
  memberId,
  granularity,
  start,
  onNavigate,
}: {
  memberId: string;
  granularity: AnalyticsGranularity;
  start: Dayjs;
  onNavigate: (granularity: AnalyticsGranularity, start: Dayjs) => void;
}) => {
  const { t } = useTranslation();
  const period = getPeriod(start, granularity);
  const previousPeriod = getPreviousPeriod(start, granularity);
  const current = useMemberAnalytics(memberId, period);
  const previous = useMemberAnalytics(memberId, previousPeriod);
  // whole history, shared by every page
  const { data: activity } = useQuery({
    queryKey: membersQueryKeys.activityById(memberId),
    queryFn: () => getMemberActivity(memberId),
  });

  const valueByDate = useMemo(
    () => new Map((activity ?? []).map(({ date, value }) => [date, value])),
    [activity],
  );

  const comparedTo = getComparedTo(start, granularity, t);

  const getBreakdown = (
    analytics: ApiMemberAttendanceAnalytics,
  ): { title: string; max: number; bars: PillBar[] } => {
    switch (granularity) {
      case 'year':
        return {
          title: t('analytics.attendance.byMonth'),
          max: 31, // days in the longest month
          bars: analytics.byMonth.map(({ month, visits, days }) => ({
            // short month name, without the abbreviation dot to fit 12 bars ("janv." → "janv")
            label: dayjs(`${month}-01`).format('MMM').replace(/\.$/, ''),
            value: visits,
            innerValue: days,
            onPress: () => onNavigate('month', dayjs(`${month}-01`)),
          })),
        };
      case 'month': {
        const days = getPeriodDays(period).map((day) => dayjs(day));
        return {
          title: t('analytics.attendance.byWeek'),
          max: 7,
          bars: analytics.byWeek.map(({ week, visits, days: spent }) => {
            const weekStart = days.find((day) => weekKey(day) === week)?.startOf('isoWeek');
            return {
              label: weekStart
                ? formatWeekRange(weekStart)
                : t('analytics.attendance.weekShort', { week: Number(week.slice(6)) }),
              value: visits,
              innerValue: spent,
              onPress: weekStart ? () => onNavigate('week', weekStart) : undefined,
            };
          }),
        };
      }
      default:
        return {
          title: t('analytics.attendance.byDay'),
          max: 1,
          bars: range(7).map((index) => {
            const day = start.add(index, 'day');
            const value = valueByDate.get(day.format(DATE_FORMAT)) ?? 0;
            return {
              label: day.format('dd').charAt(0),
              value: value > 0 ? 1 : 0,
              innerValue: value,
            };
          }),
        };
    }
  };

  const error = [current.attendance.error, current.usage.error].find((e) => e && !isSilentError(e));

  return (
    <View style={tw`flex flex-col gap-4 px-4`}>
      {error ? <ErrorState error={error} title={t('analytics.onFetch.fail')} /> : null}

      {current.attendance.data ? (
        <BreakdownCard
          analytics={current.attendance.data}
          {...getBreakdown(current.attendance.data)}
        />
      ) : (
        !error && <CardSkeleton />
      )}

      {current.usage.data ? (
        <>
          <ContributionSplitCard analytics={current.usage.data} />
          <ContributionCard
            analytics={current.usage.data}
            comparedTo={comparedTo}
            previous={previous.usage.data}
          />
        </>
      ) : (
        !error && <CardSkeleton />
      )}

      {current.attendance.data && <WeekdaysCard analytics={current.attendance.data} />}
    </View>
  );
};

export default AnalyticsPage;
