import AnalyticsScreen from '@/components/Analytics/AnalyticsScreen';

/** /analytics/:memberId/years?from=YYYY-MM-DD&to=YYYY-MM-DD */
export default function YearsAnalytics() {
  return <AnalyticsScreen granularity="year" />;
}
