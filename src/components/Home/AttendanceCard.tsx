import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { Trans, useTranslation } from 'react-i18next';
import { StyleProp, ViewStyle } from 'react-native';
import tw from 'twrnc';
import { DEFAULT_PRESET, getPresetWindow, shiftPresetWindow } from '@/components/Analytics/period';
import AppIcon from '@/components/AppIcon';
import AppSquircleView from '@/components/AppSquircleView';
import AppText from '@/components/AppText';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { DATE_FORMAT } from '@/helpers/date';
import { formatNumber } from '@/helpers/numeric';
import { getMemberAttendanceAnalytics } from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';

export const getRecentWindow = () =>
  getPresetWindow(DEFAULT_PRESET, dayjs().format(DATE_FORMAT), '');

const AttendanceCard = ({
  memberId,
  style,
}: {
  memberId: string;
  style?: StyleProp<ViewStyle>;
}) => {
  const { t } = useTranslation();
  const window = getRecentWindow();
  const { data: attendance, isLoading: isLoadingAttendance } = useQuery({
    queryKey: membersQueryKeys.attendanceAnalyticsById(memberId, window.from, window.to),
    queryFn: () => getMemberAttendanceAnalytics(memberId, { from: window.from, to: window.to }),
  });
  const previousWindow = shiftPresetWindow(window, DEFAULT_PRESET, -1, '');
  const { data: previousAttendance } = useQuery({
    queryKey: membersQueryKeys.attendanceAnalyticsById(
      memberId,
      previousWindow.from,
      previousWindow.to,
    ),
    queryFn: () =>
      getMemberAttendanceAnalytics(memberId, { from: previousWindow.from, to: previousWindow.to }),
  });

  return (
    <AppSquircleView
      style={[
        tw`relative flex flex-col items-start gap-1 rounded-2xl bg-gray-300/60 px-3 pb-4 pt-2 dark:bg-zinc-900/85`,
        style,
      ]}>
      <AppIcon
        color={tw.prefixMatch('dark') ? tw.color('neutral-400') : tw.color('gray-700')}
        icon="finance"
        size={40}
      />

      <AppText
        ellipsizeMode={'clip'}
        numberOfLines={2}
        style={tw`grow text-base font-normal text-slate-500 dark:text-neutral-500`}>
        {t('analytics.home.label')}
      </AppText>
      {isLoadingAttendance ? (
        <LoadingSkeleton height={28} width={96} />
      ) : attendance?.attendanceCount ? (
        <Trans
          components={[
            <AppText
              key="emphasis"
              numberOfLines={1}
              style={tw`text-2xl font-normal text-slate-900 dark:text-gray-200`}
            />,
          ]}
          defaults={t('analytics.home.days', {
            count: attendance.attendanceCount,
            value: formatNumber(attendance.attendanceCount),
          })}
          ellipsizeMode="clip"
          numberOfLines={1}
          parent={AppText}
          style={tw`ml-0.5 shrink text-sm font-normal leading-[1.625rem] text-slate-500 dark:text-neutral-500`}
        />
      ) : (
        <AppText
          ellipsizeMode={'clip'}
          numberOfLines={1}
          style={tw`w-full text-2xl font-normal text-gray-400 dark:text-neutral-700`}>
          {t('analytics.home.none')}
        </AppText>
      )}
      {attendance &&
        previousAttendance &&
        attendance.attendanceCount > previousAttendance.attendanceCount && (
          <AppIcon
            color={tw.prefixMatch('dark') ? tw.color('emerald-700') : tw.color('emerald-600')}
            icon="trending-up"
            size={20}
            style={tw`absolute right-3 top-3 z-10`}
          />
        )}
    </AppSquircleView>
  );
};

export default AttendanceCard;
