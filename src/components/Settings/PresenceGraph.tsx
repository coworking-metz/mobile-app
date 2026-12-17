import dayjs from 'dayjs';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { StyleProp, View, ViewStyle, useColorScheme } from 'react-native';
import tw from 'twrnc';
import ActivityHeatmap, { SQUARE_GAP, SQUARE_SIZE } from '@/components/Analytics/ActivityHeatmap';
import AppIconButton from '@/components/AppIconButton';
import AppText from '@/components/AppText';
import { DATE_FORMAT } from '@/helpers/date';
import { HapticFeedbackType, vibrate } from '@/helpers/haptics';
import { type ApiMemberActivity } from '@/services/api/members';

const MINIMUM_SQUARES = 180;
export const MEMBER_MINIMUM_SQUARES = 45;

const PresenceGraph = ({
  selectedDate,
  loading = false,
  activity = [],
  activityCount = 0,
  minimumSquares = MINIMUM_SQUARES,
  withDescription = false,
  style,
  contentStyle,
  onDateSelect,
}: {
  selectedDate?: string;
  loading?: boolean;
  activity?: ApiMemberActivity[];
  activityCount?: number;
  minimumSquares?: number;
  withDescription?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  onDateSelect?: (date: string) => void;
}) => {
  const { t } = useTranslation();
  const colorScheme = useColorScheme();
  const sixMonthsAgo = dayjs().subtract(6, 'months').startOf('day');
  const [areAllDatesVisible, setAllDatesVisible] = useState(false);
  const firstActivityDate = activity[0]?.date;

  const hasActivityBeforeSixMonths = useMemo(
    () => activity.some(({ date }) => sixMonthsAgo.isAfter(date)),
    [activity, sixMonthsAgo],
  );

  const earliestDate = useMemo(() => {
    if (areAllDatesVisible) return firstActivityDate;
    if (hasActivityBeforeSixMonths) return sixMonthsAgo.format(DATE_FORMAT);
    return activity.find(({ date }) => sixMonthsAgo.isBefore(date))?.date;
  }, [activity, areAllDatesVisible, hasActivityBeforeSixMonths, firstActivityDate]);

  const today = dayjs().format(DATE_FORMAT);
  const minimumFirst = dayjs()
    .subtract(minimumSquares - 1, 'day')
    .format(DATE_FORMAT);
  const first = earliestDate && earliestDate < minimumFirst ? earliestDate : minimumFirst;

  const activityByDate = useMemo(() => new Map(activity.map((day) => [day.date, day])), [activity]);

  return (
    <ActivityHeatmap
      activityByDate={activityByDate}
      contentStyle={contentStyle}
      first={first}
      inset={24}
      key={areAllDatesVisible ? 'all' : '6months'}
      last={today}
      leading={
        activityCount && !areAllDatesVisible && hasActivityBeforeSixMonths ? (
          <LinearGradient
            colors={
              colorScheme === 'dark'
                ? ['#18181bff', '#18181bcc', '#18181b00']
                : ['#f9fafbff', '#f9fafbaa', '#f9fafb00']
            }
            end={{ x: 1, y: 0 }}
            start={{ x: 0.1, y: 0 }}
            style={[
              tw`absolute bottom-6 left-0 z-10 w-64`,
              { height: (SQUARE_SIZE + SQUARE_GAP) * 7 - SQUARE_GAP },
            ]}>
            <View style={tw`my-auto ml-9 w-12`}>
              <AppIconButton icon="chevron-double-left" onPress={() => setAllDatesVisible(true)} />
            </View>
          </LinearGradient>
        ) : withDescription ? (
          <View style={tw`mr-3 flex flex-col self-center`}>
            <Trans
              components={[
                <AppText
                  key="activity-count"
                  style={tw`text-3xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}
                />,
              ]}
              defaults={t('settings.profile.presence.activity', {
                count: activityCount,
              })}
              parent={AppText}
              style={tw`text-left text-sm font-normal leading-6 text-slate-500 dark:text-neutral-500`}
            />
            {firstActivityDate && (
              <AppText style={tw`text-sm font-normal text-slate-500 dark:text-neutral-500`}>
                {t('settings.profile.presence.since', {
                  date: dayjs(firstActivityDate).format('ll'),
                })}
              </AppText>
            )}
          </View>
        ) : null
      }
      loading={loading}
      scrollToStart={areAllDatesVisible}
      selectedDate={selectedDate}
      style={style}
      onDayPress={(day) => {
        if (activityByDate.get(day)?.value) {
          vibrate(HapticFeedbackType.Light);
          onDateSelect?.(day);
        }
      }}
    />
  );
};

export default PresenceGraph;
