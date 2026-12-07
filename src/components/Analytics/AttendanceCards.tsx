import dayjs from 'dayjs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';
import tw from 'twrnc';
import { AnalyticsLine } from '@/components/Analytics/AnalyticsCard';
import PillBars, { PillBar } from '@/components/Analytics/PillBars';
import AppText from '@/components/AppText';
import { theme } from '@/helpers/colors';
import { ApiMemberAttendanceAnalytics } from '@/services/api/members';

export const WEEKDAYS_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const formatNumber = (value: number, maximumFractionDigits = 1) =>
  value.toLocaleString(dayjs.locale(), { maximumFractionDigits });

export const CumulativeChart = ({
  current,
  previous,
}: {
  current: number[];
  previous?: number[];
}) => {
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

export const BreakdownCard = ({
  title,
  max,
  bars,
  analytics,
}: {
  title: string;
  max: number;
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
