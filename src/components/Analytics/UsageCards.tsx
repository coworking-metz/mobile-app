import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import tw from 'twrnc';
import AnalyticsNumber from '@/components/Analytics/AnalyticsNumber';
import AppText from '@/components/AppText';
import { theme } from '@/helpers/colors';
import { fractionAmount } from '@/helpers/currency';
import { ApiMemberUsageAnalytics } from '@/services/api/members';

const COLORS = {
  tickets: theme.blueCrayola,
  subscriptions: theme.meatBrown,
};

const useFormatAmount = () => {
  const { i18n } = useTranslation();
  return (amount: number) => fractionAmount(amount, undefined, i18n.language);
};

const hasContribution = (analytics: ApiMemberUsageAnalytics) =>
  analytics.contribution.amount > 0 || analytics.days > 0;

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

export const ContributionCard = ({ analytics }: { analytics: ApiMemberUsageAnalytics }) => {
  const { t } = useTranslation();
  const formatAmount = useFormatAmount();
  if (!hasContribution(analytics)) return null;
  const { contribution, receivedValue } = analytics;
  const saved = receivedValue - contribution.amount;
  const hasSavings = Math.round(saved) > 0;
  const max = hasSavings ? receivedValue : contribution.amount;
  const toTicks = (amount: number) => Math.round((amount / max) * TICKS);
  const contributionTicks = toTicks(contribution.amount);
  const subscriptionsTicks = Math.min(
    toTicks(contribution.subscriptions.amount),
    contributionTicks,
  );
  const muted = tw.prefixMatch('dark')
    ? (tw.color('zinc-700') as string)
    : (tw.color('gray-200') as string);
  const gray = tw.prefixMatch('dark')
    ? (tw.color('zinc-500') as string)
    : (tw.color('gray-400') as string);

  return (
    <View style={tw`flex flex-col gap-5 rounded-3xl bg-white p-5 dark:bg-zinc-800`}>
      <View style={tw`flex flex-row gap-4`}>
        <View style={tw`flex grow basis-0 flex-col`}>
          <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
            {t('analytics.usage.title')}
          </AppText>
          <AnalyticsNumber format="amount" value={contribution.amount} />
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
      {max > 0 && (
        <>
          <View style={tw`flex flex-col gap-3`}>
            <Ticks
              emptyColor={muted}
              segments={[
                { ticks: subscriptionsTicks, color: COLORS.subscriptions },
                { ticks: contributionTicks - subscriptionsTicks, color: COLORS.tickets },
              ]}
            />
            {hasSavings && (
              <Ticks
                emptyColor={muted}
                segments={[{ ticks: toTicks(receivedValue), color: gray }]}
              />
            )}
          </View>
          <View style={tw`flex flex-row flex-wrap gap-x-4 gap-y-1`}>
            {[
              {
                key: 'subscriptions',
                color: COLORS.subscriptions,
                label: t('analytics.usage.subscriptions'),
                amount: contribution.subscriptions.amount,
              },
              {
                key: 'tickets',
                color: COLORS.tickets,
                label: t('analytics.usage.tickets'),
                amount: contribution.tickets.amount,
              },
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
        </>
      )}
      {analytics.averageContributionPerDay !== null && (
        <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
          {t('analytics.usage.averagePerDay', {
            amount: formatAmount(analytics.averageContributionPerDay),
          })}
        </AppText>
      )}
    </View>
  );
};
