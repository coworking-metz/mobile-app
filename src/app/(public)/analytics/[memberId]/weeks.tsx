import AnalyticsScreen from '@/components/Analytics/AnalyticsScreen';

/** /analytics/:memberId/weeks?from=YYYY-MM-DD&to=YYYY-MM-DD */
export default function WeeksAnalytics() {
  return <AnalyticsScreen granularity="week" />;
}
