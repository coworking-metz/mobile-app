import { FlashList, FlashListRef } from '@shopify/flash-list';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs, { Dayjs } from 'dayjs';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { compact } from 'lodash';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import tw, { useDeviceContext } from 'twrnc';
import ActivityHeatmap, { HEATMAP_HEIGHT } from '@/components/Analytics/ActivityHeatmap';
import AnalyticsPage, { PeriodAttendanceCard } from '@/components/Analytics/AnalyticsPage';
import {
  AnalyticsGranularity,
  getPeriod,
  getPeriodStarts,
  startOfPeriod,
} from '@/components/Analytics/period';
import CarouselPaginationDots from '@/components/CarouselPaginationDots';
import ServiceLayout from '@/components/Layout/ServiceLayout';
import useAppScreen from '@/helpers/screen';
import { getMemberActivity, getMemberProfile } from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';
import useAuthStore from '@/stores/auth';

const CARD_MAX_WIDTH = 544; // cards below: max-w-xl minus px-4
const CARD_INSET = 32; // room for the neighbors on narrow screens
const CARD_GAP = 12;

const AnimatedFlashList = Animated.createAnimatedComponent(FlashList<Dayjs>);
const CardGap = () => <View style={{ width: CARD_GAP }} />;

const PATHNAMES = {
  year: '/analytics/[memberId]/years',
  month: '/analytics/[memberId]/months',
  week: '/analytics/[memberId]/weeks',
} as const;

/** Link to the analytics of a member over a period: /analytics/:memberId/(years|months|weeks)?from=&to= */
export const getAnalyticsHref = (
  memberId: string,
  granularity: AnalyticsGranularity,
  start: Dayjs = dayjs(),
) => ({
  pathname: PATHNAMES[granularity],
  params: { memberId, ...getPeriod(startOfPeriod(start, granularity), granularity) },
});

/**
 * Analytics of a member over the periods of the given granularity, from their registration to today.
 * Only the visits cards are paginated horizontally, their neighbors peeking on the sides: the cards below show the selected one.
 * The initial page is the one containing the `from` query param, the current period by default.
 */
const AnalyticsScreen = ({ granularity }: { granularity: AnalyticsGranularity }) => {
  useDeviceContext(tw);
  const { t } = useTranslation();
  const { isWide } = useAppScreen();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { memberId, from } = useLocalSearchParams<{ memberId: string; from?: string }>();
  const userId = useAuthStore((state) => state.user?.id);
  const [screenWidth, setScreenWidth] = useState(0);
  const cardWidth = Math.min(screenWidth - 2 * CARD_INSET, CARD_MAX_WIDTH);
  const interval = cardWidth + CARD_GAP;
  const sidePadding = (screenWidth - cardWidth) / 2;
  const offset = useSharedValue(0);

  const { data: profile, isPending: isPendingProfile } = useQuery({
    queryKey: membersQueryKeys.profileById(memberId),
    queryFn: () => getMemberProfile(memberId),
  });

  const first = dayjs(profile?.created).format('YYYY-MM-DD'); // ISO datetime → day; today without profile
  const starts = useMemo(() => getPeriodStarts(first, granularity), [first, granularity]);
  const periods = useMemo(
    () => starts.map((start) => getPeriod(start, granularity)),
    [starts, granularity],
  );

  // whole history, shared with the pages
  const { data: activity } = useQuery({
    queryKey: membersQueryKeys.activityById(memberId),
    queryFn: () => getMemberActivity(memberId),
  });
  const activityByDate = useMemo(
    () => new Map((activity ?? []).map((day) => [day.date, day])),
    [activity],
  );
  const listRef = useRef<FlashListRef<Dayjs>>(null);

  // page of the period containing `from`, kept within the available periods
  const [initialIndex] = useState(() => {
    if (!from || !dayjs(from).isValid()) return null;
    return startOfPeriod(from, granularity);
  });
  const initialPage = useMemo(() => {
    const index = initialIndex ? starts.findIndex((start) => start.isSame(initialIndex)) : -1;
    return index >= 0 ? index : starts.length - 1;
  }, [starts, initialIndex]);
  const [pageIndex, setPageIndex] = useState<number | null>(null);

  // start on the initial page, before the pager reports its first scroll
  useEffect(() => {
    if (pageIndex === null) offset.value = initialPage;
  }, [initialPage, pageIndex, offset]);
  const currentIndex = pageIndex ?? initialPage;

  const onScroll = useAnimatedScrollHandler({
    onScroll: ({ contentOffset }) => {
      offset.value = interval > 0 ? contentOffset.x / interval : 0;
    },
  });

  /**
   * The only place selecting a page: on release (iOS gives the snap target, Android the nearest card,
   * corrected once the pager stops), or right away on a day press.
   * Never while scrolling, so an animated scroll across several pages does not select (and fetch) each of them.
   */
  // read through a ref: a stable onDayPress keeps the heatmap weeks memoized across page changes
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;
  const selectPage = useCallback(
    (index: number) => {
      if (!periods[index] || index === currentIndexRef.current) return;
      setPageIndex(index);
      // keep the URL in sync with the selected period, once idle: it re-renders the whole screen
      requestIdleCallback(() => router.setParams({ ...periods[index] }));
    },
    [periods, router],
  );

  // a day outside the visible period pages to the period holding it
  const onDayPress = useCallback(
    (day: string) => {
      const index = periods.findIndex((period) => day >= period.from && day <= period.to);
      if (index < 0) return;
      selectPage(index);
      listRef.current?.scrollToIndex({ index, animated: true, viewOffset: -sidePadding });
    },
    [periods, selectPage, sidePadding],
  );

  const onNavigate = useCallback(
    (target: AnalyticsGranularity, start: Dayjs) =>
      router.push(getAnalyticsHref(memberId, target, start)),
    [router, memberId],
  );

  const onRefresh = useCallback(() => {
    const { from: periodFrom, to } = periods[currentIndex];
    return Promise.all([
      queryClient.invalidateQueries({
        queryKey: membersQueryKeys.attendanceAnalyticsById(memberId, periodFrom, to),
      }),
      queryClient.invalidateQueries({
        queryKey: membersQueryKeys.usageAnalyticsById(memberId, periodFrom, to),
      }),
      queryClient.invalidateQueries({ queryKey: membersQueryKeys.activityById(memberId) }),
    ]);
  }, [queryClient, memberId, periods, currentIndex]);

  return (
    <ServiceLayout
      contentStyle={tw`pb-12 pt-2`}
      description={
        // managers browsing someone else's analytics
        memberId !== userId && profile
          ? compact([profile.firstName, profile.lastName]).join(' ')
          : undefined
      }
      title={t('analytics.title')}
      withBackButton={!isWide}
      onRefresh={onRefresh}>
      {/* full width, outside the max-w container; same height while loading so the pager does not move */}
      <View style={[tw`mb-4 w-full`, { height: HEATMAP_HEIGHT }]}>
        {!isPendingProfile && (
          <ActivityHeatmap
            activityByDate={activityByDate}
            first={first}
            index={currentIndex}
            periods={periods}
            onDayPress={onDayPress}
          />
        )}
      </View>
      <View
        style={tw`mb-4 w-full`}
        onLayout={({ nativeEvent }) => setScreenWidth(nativeEvent.layout.width)}>
        {/* drawn ahead (every year, two cards on each side otherwise) so paging never shows a card mounting; FlashList adds the padding to item offsets, hence -sidePadding to center */}
        {!isPendingProfile && cardWidth > 0 && (
          <AnimatedFlashList
            ref={listRef}
            disableIntervalMomentum
            horizontal
            contentContainerStyle={{ paddingHorizontal: sidePadding }}
            data={starts}
            decelerationRate="fast"
            drawDistance={granularity === 'year' ? interval * starts.length : interval * 2}
            initialScrollIndex={initialPage}
            initialScrollIndexParams={{ viewOffset: -sidePadding }}
            ItemSeparatorComponent={CardGap}
            keyExtractor={(start) => start.format('YYYY-MM-DD')}
            renderItem={({ item: start }) => (
              <View style={{ width: cardWidth }}>
                <PeriodAttendanceCard
                  activityByDate={activityByDate}
                  granularity={granularity}
                  memberId={memberId}
                  start={start}
                />
              </View>
            )}
            scrollEventThrottle={16}
            showsHorizontalScrollIndicator={false}
            snapToInterval={interval}
            onMomentumScrollEnd={({ nativeEvent }) =>
              selectPage(Math.round(nativeEvent.contentOffset.x / interval))
            }
            onScroll={onScroll}
            onScrollEndDrag={({ nativeEvent }) =>
              selectPage(
                Math.round(
                  (nativeEvent.targetContentOffset ?? nativeEvent.contentOffset).x / interval,
                ),
              )
            }
          />
        )}
      </View>

      {starts.length > 1 && (
        <CarouselPaginationDots
          count={starts.length}
          offset={offset}
          style={tw`mb-4 grow-0 self-center`}
        />
      )}

      <View style={tw`mx-auto flex w-full max-w-xl flex-col gap-4`}>
        {!isPendingProfile && starts[currentIndex] && (
          <AnalyticsPage
            granularity={granularity}
            memberId={memberId}
            start={starts[currentIndex]}
            onNavigate={onNavigate}
          />
        )}
      </View>
    </ServiceLayout>
  );
};

export default AnalyticsScreen;
