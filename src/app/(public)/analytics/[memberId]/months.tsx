import AnalyticsScreen from '@/components/Analytics/AnalyticsScreen';

/** /analytics/:memberId/months?from=YYYY-MM-DD&to=YYYY-MM-DD */
export default function MonthsAnalytics() {
  return <AnalyticsScreen granularity="month" />;
}
