import dayjs from 'dayjs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { LineChart, PieChart } from 'react-native-gifted-charts';
import tw from 'twrnc';
import AnalyticsCard, { AnalyticsDelta, AnalyticsLine } from '@/components/Analytics/AnalyticsCard';
import PillBars, { PillBar } from '@/components/Analytics/PillBars';
import { percent } from '@/components/Analytics/period';
import AppText from '@/components/AppText';
import { theme } from '@/helpers/colors';
import { ApiMemberAttendanceAnalytics } from '@/services/api/members';

// Monday first, API weekdays go from 0 (Sunday) to 6 (Saturday)
const WEEKDAYS_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAYS_COLORS = [
  'amber-500',
  'sky-400',
  'emerald-500',
  'violet-400',
  'rose-400',
  'lime-500',
  'slate-400',
].map((color) => tw.color(color) as string);

export const formatNumber = (value: number, maximumFractionDigits = 1) =>
  value.toLocaleString(dayjs.locale(), { maximumFractionDigits });

/** Cumulative days spent over the period, compared with the previous one */
const CumulativeChart = ({ current, previous }: { current: number[]; previous?: number[] }) => {
  const [width, setWidth] = useState(0);
  const count = Math.max(current.length, previous?.length ?? 0, 2);
  const maxValue = Math.max(current.at(-1) ?? 0, previous?.at(-1) ?? 0, 1);
  const toData = (values: number[]) => values.map((value) => ({ value }));
  const lineColor = tw.prefixMatch('dark') ? tw.color('gray-200') : theme.charlestonGreen;

  return (
    <View
      style={tw`h-28 w-full`}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width > 0 && (
        <LineChart
          adjustToWidth
          areaChart
          disableScroll
          hideDataPoints
          hideRules
          hideYAxisText
          color1={lineColor}
          color2={tw.prefixMatch('dark') ? tw.color('zinc-500') : tw.color('gray-300')}
          data={toData(current)}
          data2={previous ? toData(previous) : undefined}
          endOpacity={0}
          height={104}
          initialSpacing={0}
          maxValue={maxValue}
          spacing={width / (count - 1)}
          startFillColor1={lineColor}
          startFillColor2="transparent"
          startOpacity={0.08}
          thickness1={2.5}
          thickness2={2}
          width={width}
          xAxisThickness={0}
          yAxisLabelWidth={0}
          yAxisThickness={0}
        />
      )}
    </View>
  );
};

export const AttendanceCard = ({
  title,
  onChartPress,
  analytics,
  previous,
  comparedTo,
  cumulative,
}: {
  title?: string;
  onChartPress?: () => void; // opens the detailed chart
  analytics: ApiMemberAttendanceAnalytics;
  previous?: ApiMemberAttendanceAnalytics;
  comparedTo: string;
  cumulative?: { current: number[]; previous?: number[] }; // days spent, day by day
}) => {
  const { t } = useTranslation();
  const weeks = (dayjs(analytics.to).diff(analytics.from, 'day') + 1) / 7;

  return (
    <AnalyticsCard
      aside={
        analytics.visits && cumulative ? (
          <Pressable
            disabled={!onChartPress}
            style={({ pressed }) => pressed && tw`opacity-60`}
            onPress={onChartPress}>
            <CumulativeChart
              current={cumulative.current}
              previous={previous?.visits ? cumulative.previous : undefined}
            />
          </Pressable>
        ) : undefined
      }
      asideStyle={tw`grow basis-0`}
      label={t('analytics.attendance.visits')}
      subtitle={
        previous?.visits ? (
          <AnalyticsDelta comparedTo={comparedTo} value={analytics.visits - previous.visits} />
        ) : undefined
      }
      title={title}
      value={analytics.visits}>
      {analytics.visits ? (
        <>
          <AnalyticsLine
            label={t('analytics.attendance.days')}
            value={formatNumber(analytics.days)}
          />
          {weeks >= 2 && (
            <AnalyticsLine
              label={t('analytics.attendance.perWeek')}
              value={formatNumber(analytics.visits / weeks)}
            />
          )}
        </>
      ) : (
        <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
          {t('analytics.attendance.empty')}
        </AppText>
      )}
    </AnalyticsCard>
  );
};

/** Visits (light) and days spent (strong) of each sub-period */
export const BreakdownCard = ({
  title,
  max,
  bars,
  analytics,
}: {
  title: string;
  max: number; // days in the longest sub-period
  bars: PillBar[];
  analytics: ApiMemberAttendanceAnalytics;
}) => {
  const { t } = useTranslation();
  if (!analytics.visits) return null;

  return (
    <View style={tw`flex flex-col gap-4 rounded-3xl bg-white p-5 dark:bg-zinc-800`}>
      <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>{title}</AppText>
      <PillBars bars={bars} max={max} />
      <View style={tw`flex flex-row gap-4`}>
        <AnalyticsLine
          color={tw.color('amber-200')}
          label={t('analytics.attendance.visits')}
          value={`${analytics.visits}`}
        />
        <AnalyticsLine
          color={tw.color('amber-500')}
          label={t('analytics.attendance.days')}
          value={formatNumber(analytics.days)}
        />
      </View>
    </View>
  );
};

/** Donut with the total below it, and each visited weekday with its share */
export const WeekdaysCard = ({ analytics }: { analytics: ApiMemberAttendanceAnalytics }) => {
  const { t } = useTranslation();
  const weekdays = WEEKDAYS_ORDER.map((weekday, index) => ({
    weekday,
    visits: analytics.byWeekday.find((w) => w.weekday === weekday)?.visits ?? 0,
    color: WEEKDAYS_COLORS[index],
  })).filter(({ visits }) => visits > 0);

  if (!analytics.visits) return null;

  return (
    <View style={tw`flex flex-col gap-4 rounded-3xl bg-white p-5 dark:bg-zinc-800`}>
      <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
        {t('analytics.attendance.byWeekday')}
      </AppText>
      <View style={tw`flex flex-row items-center gap-6`}>
        <View style={tw`flex flex-col items-center gap-2`}>
          <PieChart
            donut
            data={weekdays.map(({ visits, color }) => ({ value: visits, color }))}
            innerCircleColor={tw.prefixMatch('dark') ? tw.color('zinc-800') : '#fff'}
            innerRadius={38}
            radius={54}
          />
          <AppText style={tw`text-base font-medium text-slate-900 dark:text-gray-200`}>
            {t('analytics.attendance.visitsCount', { count: analytics.visits })}
          </AppText>
        </View>
        <View style={tw`flex grow basis-0 flex-col gap-3`}>
          {weekdays.map(({ weekday, visits, color }) => (
            <View key={`weekday-${weekday}`} style={tw`flex flex-col`}>
              <View style={tw`flex flex-row items-center gap-1.5`}>
                <View style={[tw`size-2 rounded-full`, { backgroundColor: color }]} />
                <AppText style={tw`text-sm capitalize text-slate-500 dark:text-neutral-400`}>
                  {dayjs().day(weekday).format('dddd')}
                </AppText>
              </View>
              <View style={tw`flex flex-row items-center gap-3`}>
                <AppText style={tw`w-8 text-base font-semibold text-slate-900 dark:text-gray-200`}>
                  {visits}
                </AppText>
                <View
                  style={tw`h-1 grow basis-0 overflow-hidden rounded-full bg-gray-100 dark:bg-zinc-700`}>
                  <View
                    style={[
                      tw`h-full rounded-full`,
                      { width: percent(visits / analytics.visits), backgroundColor: color },
                    ]}
                  />
                </View>
                <AppText style={tw`w-10 text-right text-sm text-slate-500 dark:text-neutral-400`}>
                  {percent(visits / analytics.visits)}
                </AppText>
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
};
