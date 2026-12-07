import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleProp, View, ViewStyle } from 'react-native';
import tw from 'twrnc';
import { trendStyle } from '@/components/Analytics/AnalyticsCard';
import { CumulativeChart, formatNumber } from '@/components/Analytics/AttendanceCards';
import {
  cumulate,
  getPeriodDays,
  getPresetWindow,
  shiftPresetWindow,
} from '@/components/Analytics/period';
import AppSquircleView from '@/components/AppSquircleView';
import AppText from '@/components/AppText';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { DATE_FORMAT } from '@/helpers/date';
import { getMemberActivity, getMemberAttendanceAnalytics } from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';

export const RECENT_PRESET = '6M';

export const getRecentWindow = () =>
  getPresetWindow(RECENT_PRESET, dayjs().format(DATE_FORMAT), '');

const RecentAttendanceCard = ({
  memberId,
  style,
}: {
  memberId: string;
  style?: StyleProp<ViewStyle>;
}) => {
  const { t } = useTranslation();
  const window = getRecentWindow();
  const previousWindow = shiftPresetWindow(window, RECENT_PRESET, -1, '');
  const { data: current } = useQuery({
    queryKey: membersQueryKeys.attendanceAnalyticsById(memberId, window.from, window.to),
    queryFn: () => getMemberAttendanceAnalytics(memberId, { from: window.from, to: window.to }),
  });
  const { data: previous } = useQuery({
    queryKey: membersQueryKeys.attendanceAnalyticsById(
      memberId,
      previousWindow.from,
      previousWindow.to,
    ),
    queryFn: () =>
      getMemberAttendanceAnalytics(memberId, { from: previousWindow.from, to: previousWindow.to }),
  });
  const { data: activity } = useQuery({
    queryKey: membersQueryKeys.activityById(memberId),
    queryFn: () => getMemberActivity(memberId),
  });

  const cumulative = useMemo(() => {
    if (!activity) return undefined;
    const valueByDate = new Map(activity.map(({ date, value }) => [date, value]));
    const valuesOf = (days: string[]) => cumulate(days.map((day) => valueByDate.get(day) ?? 0));
    return {
      current: valuesOf(getPeriodDays(window)),
      previous: valuesOf(getPeriodDays(previousWindow)),
    };
  }, [activity, window.from, previousWindow.from]);

  const weeks = (dayjs(window.to).diff(window.from, 'day') + 1) / 7;
  const delta = current && previous?.visits ? current.visits - previous.visits : 0;

  return (
    <AppSquircleView
      style={[
        tw`flex w-80 flex-row items-center gap-3 rounded-2xl bg-gray-300/60 px-3 pb-4 pt-2 dark:bg-zinc-900/85`,
        style,
      ]}>
      <View style={tw`flex shrink-0 flex-col items-start gap-1 self-stretch`}>
        <AppText
          numberOfLines={1}
          style={tw`text-base font-normal text-slate-500 dark:text-neutral-500`}>
          {t('analytics.home.title')}
        </AppText>
        {current ? (
          <>
            <View style={tw`mt-auto flex flex-row items-baseline gap-1.5`}>
              <AppText style={tw`text-2xl font-normal text-slate-900 dark:text-gray-200`}>
                {t('analytics.attendance.visitsCount', { count: current.visits })}
              </AppText>
              {delta !== 0 && (
                <AppText style={[tw`text-sm font-medium`, trendStyle(delta)]}>
                  {delta > 0 ? '▲' : '▼'} {Math.abs(delta)}
                </AppText>
              )}
            </View>
            <AppText style={tw`text-sm text-slate-500 dark:text-neutral-400`}>
              {t('analytics.attendance.days')} · {formatNumber(current.days)}
            </AppText>
            <AppText style={tw`text-sm text-slate-500 dark:text-neutral-400`}>
              {t('analytics.attendance.perWeek')} · {formatNumber(current.visits / weeks)}
            </AppText>
          </>
        ) : (
          <View style={tw`mt-auto`}>
            <LoadingSkeleton height={28} width={96} />
          </View>
        )}
      </View>
      <View style={tw`grow basis-0`}>
        {current?.visits && cumulative ? (
          <CumulativeChart
            current={cumulative.current}
            previous={previous?.visits ? cumulative.previous : undefined}
          />
        ) : null}
      </View>
    </AppSquircleView>
  );
};

export default RecentAttendanceCard;
