import { View } from 'react-native';
import tw from 'twrnc';
import AppText from '@/components/AppText';

export const trendStyle = (value: number) =>
  value > 0
    ? tw`text-emerald-600 dark:text-emerald-500`
    : value < 0
      ? tw`text-red-600 dark:text-red-500`
      : tw`text-slate-500 dark:text-neutral-400`;

export const AnalyticsLine = ({
  label,
  value,
  color,
  compact = false,
}: {
  label: string;
  value: string;
  color?: string;
  compact?: boolean;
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
