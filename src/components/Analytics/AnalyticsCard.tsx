import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleProp, View, ViewStyle } from 'react-native';
import tw from 'twrnc';
import AnalyticsNumber from '@/components/Analytics/AnalyticsNumber';
import AppText from '@/components/AppText';

/** Color of a trend against the previous period: success up, error down, neutral when equal */
export const trendStyle = (value: number) =>
  value > 0
    ? tw`text-emerald-600 dark:text-emerald-500`
    : value < 0
      ? tw`text-red-600 dark:text-red-500`
      : tw`text-slate-500 dark:text-neutral-400`;

/** Difference with the previous period */
export const AnalyticsDelta = ({
  value,
  format = String,
  comparedTo,
}: {
  value: number;
  format?: (value: number) => string;
  comparedTo: string;
}) => {
  const { t } = useTranslation();
  if (!value) {
    return (
      <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
        {t('analytics.delta.same', { period: comparedTo })}
      </AppText>
    );
  }
  return (
    <AppText numberOfLines={1} style={tw`text-base text-slate-500 dark:text-neutral-400`}>
      <AppText style={[tw`font-medium`, trendStyle(value)]}>
        {value > 0 ? '▲' : '▼'} {format(Math.abs(value))}
      </AppText>{' '}
      {t('analytics.delta.comparedTo', { period: comparedTo })}
    </AppText>
  );
};

/** Label · value line, as in a legend */
export const AnalyticsLine = ({
  label,
  value,
  color,
  compact = false,
}: {
  label: string;
  value: string;
  color?: string;
  compact?: boolean; // smaller text, for half-width cards
}) => (
  <View style={tw`flex flex-row items-center gap-2`}>
    {color ? <View style={[tw`size-2.5 rounded-full`, { backgroundColor: color }]} /> : null}
    <AppText
      adjustsFontSizeToFit={compact}
      minimumFontScale={0.8}
      numberOfLines={1}
      style={[tw`shrink text-slate-900 dark:text-gray-200`, compact ? tw`text-sm` : tw`text-base`]}>
      {label}
      <AppText style={tw`text-slate-500 dark:text-neutral-400`}> · {value}</AppText>
    </AppText>
  </View>
);

const AnalyticsCard = ({
  title,
  label,
  value,
  subtitle,
  children,
  aside,
  asideStyle,
  style,
}: {
  title?: string; // above the whole card, e.g. the period
  label: string;
  value: number;
  subtitle?: ReactNode;
  children?: ReactNode;
  aside?: ReactNode; // rendered on the right side, usually a chart
  asideStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}) => (
  <View
    style={[
      tw`flex min-h-44 flex-col gap-3 overflow-hidden rounded-3xl bg-white p-5 dark:bg-zinc-800`,
      style,
    ]}>
    {title ? (
      <AppText
        numberOfLines={1}
        style={tw`text-xl font-bold capitalize tracking-tight text-slate-900 dark:text-gray-200`}>
        {title}
      </AppText>
    ) : null}
    <View style={tw`flex grow flex-row gap-4`}>
      <View style={tw`flex shrink grow basis-0 flex-col justify-between gap-4`}>
        <View style={tw`flex flex-col`}>
          <AppText numberOfLines={1} style={tw`text-base text-slate-500 dark:text-neutral-400`}>
            {label}
          </AppText>
          <AnalyticsNumber value={value} />
          {subtitle}
        </View>
        {children ? <View style={tw`flex flex-col gap-1`}>{children}</View> : null}
      </View>
      {aside ? <View style={[tw`flex justify-end`, asideStyle]}>{aside}</View> : null}
    </View>
  </View>
);

export default AnalyticsCard;
