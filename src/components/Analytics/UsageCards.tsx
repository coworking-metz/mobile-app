import { useTranslation } from 'react-i18next';
import { StyleProp, View, ViewStyle } from 'react-native';
import tw from 'twrnc';
import AnalyticsNumber from '@/components/Analytics/AnalyticsNumber';
import AppText from '@/components/AppText';
import { theme } from '@/helpers/colors';
import { fractionAmount } from '@/helpers/currency';
import { formatNumber } from '@/helpers/numeric';
import { ApiMemberUsageAnalytics } from '@/services/api/members';

const COLORS = {
  tickets: theme.blueCrayola,
  subscriptions: theme.meatBrown,
  debt: tw.color('red-500') as string,
};

const useFormatAmount = () => {
  const { i18n } = useTranslation();
  return (amount: number) => fractionAmount(amount, undefined, i18n.language);
};

const hasContribution = (analytics: ApiMemberUsageAnalytics) =>
  analytics.contribution.amount > 0 || analytics.attendanceCount > 0;

const TICKS = 40;

const Ticks = ({
  segments,
  emptyColor,
}: {
  segments: { ticks: number; color: string }[];
  emptyColor: string;
}) => {
  const colors = segments.flatMap(({ ticks, color }) => Array<string>(ticks).fill(color));
  return (
    <View style={tw`flex flex-row justify-between`}>
      {Array.from({ length: TICKS }, (_, index) => (
        <View
          key={`tick-${index}`}
          style={[tw`h-7 w-[3px] rounded-full`, { backgroundColor: colors[index] ?? emptyColor }]}
        />
      ))}
    </View>
  );
};

export const ContributionCard = ({
  analytics,
  style,
}: {
  analytics?: ApiMemberUsageAnalytics;
  style?: StyleProp<ViewStyle>;
}) => {
  const { t } = useTranslation();
  const formatAmount = useFormatAmount();
  if (analytics && !hasContribution(analytics)) return null;
  const contribution = analytics?.contribution;
  const receivedValue = analytics?.receivedValue ?? 0;
  const subscriptions = contribution?.subscriptions ?? { count: 0, amount: 0 };
  const tickets = contribution?.tickets ?? { count: 0, amount: 0 };
  const debt = contribution?.debt ?? { count: 0, amount: 0 };
  const contributionAmount = contribution?.amount ?? 0;
  const saved = receivedValue - contributionAmount - debt.amount;
  const hasSavings = Math.round(saved) > 0;
  const max = hasSavings ? receivedValue : contributionAmount + debt.amount;
  const toTicks = (amount: number) => (max > 0 ? Math.round((amount / max) * TICKS) : 0);
  const contributionTicks = toTicks(contributionAmount);
  const subscriptionsTicks = Math.min(toTicks(subscriptions.amount), contributionTicks);
  const muted = tw.prefixMatch('dark')
    ? (tw.color('zinc-700') as string)
    : (tw.color('gray-200') as string);
  const gray = tw.prefixMatch('dark')
    ? (tw.color('zinc-500') as string)
    : (tw.color('gray-400') as string);

  return (
    <View style={[tw`flex flex-col gap-5 rounded-3xl bg-white p-5 dark:bg-zinc-800`, style]}>
      <View style={tw`flex flex-row gap-4`}>
        <View style={tw`flex grow basis-0 flex-col`}>
          <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
            {t('analytics.usage.title')}
          </AppText>
          <AnalyticsNumber format="amount" value={contributionAmount} />
        </View>
        {hasSavings && (
          <View style={tw`flex grow basis-0 flex-col`}>
            <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
              {t('analytics.usage.savings.saved')}
            </AppText>
            <AnalyticsNumber format="amount" value={saved} />
          </View>
        )}
      </View>

      <View style={tw`flex flex-col gap-3`}>
        <Ticks
          emptyColor={muted}
          segments={[
            { ticks: subscriptionsTicks, color: COLORS.subscriptions },
            { ticks: contributionTicks - subscriptionsTicks, color: COLORS.tickets },
            { ticks: toTicks(debt.amount), color: COLORS.debt },
          ]}
        />
        {hasSavings && (
          <Ticks emptyColor={muted} segments={[{ ticks: toTicks(receivedValue), color: gray }]} />
        )}
      </View>
      <View style={tw`flex flex-row flex-wrap gap-x-4 gap-y-1`}>
        {[
          {
            key: 'subscriptions',
            color: COLORS.subscriptions,
            label: t('analytics.usage.subscriptionsOrdered', {
              count: subscriptions.count,
            }),
            amount: subscriptions.amount,
          },
          {
            key: 'tickets',
            color: COLORS.tickets,
            label: t('analytics.usage.ticketsConsumed', {
              count: tickets.count,
              value: formatNumber(tickets.count),
            }),
            amount: tickets.amount,
          },
          ...(debt.count > 0
            ? [
                {
                  key: 'debt',
                  color: COLORS.debt,
                  label: t('analytics.usage.ticketsOwed', {
                    count: debt.count,
                    value: formatNumber(debt.count),
                  }),
                  amount: debt.amount,
                },
              ]
            : []),
          ...(hasSavings
            ? [
                {
                  key: 'value',
                  color: gray,
                  label: t('analytics.usage.savings.ticketValue'),
                  amount: receivedValue,
                },
              ]
            : []),
        ].map(({ key, color, label, amount }) => (
          <View key={key} style={tw`flex flex-row items-center gap-1.5`}>
            <View style={[tw`size-2.5 rounded-full`, { backgroundColor: color }]} />
            <AppText style={tw`text-base text-slate-900 dark:text-gray-200`}>
              {label}
              <AppText style={tw`text-slate-500 dark:text-neutral-400`}>
                {' '}
                {formatAmount(Math.round(amount))}
              </AppText>
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
};
