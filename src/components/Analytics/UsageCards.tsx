import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import tw from 'twrnc';
import { AnalyticsDelta } from '@/components/Analytics/AnalyticsCard';
import AnalyticsNumber from '@/components/Analytics/AnalyticsNumber';
import HalfGauge from '@/components/Analytics/HalfGauge';
import AppText from '@/components/AppText';
import { theme } from '@/helpers/colors';
import { fractionAmount } from '@/helpers/currency';
import { ApiMemberUsageAnalytics } from '@/services/api/members';

// same as PresenceGraph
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

/** A row of thin vertical ticks, the first `filled` ones in color */
const Ticks = ({
  segments,
  emptyColor,
}: {
  segments: { ticks: number; color: string }[]; // filled one after the other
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

/**
 * What the usage of the period was worth (subscription days and tickets consumed, the contribution)
 * against what the days of attendance are worth at ticket price, the difference being saved.
 * Both tick rows are scaled on the highest of the two.
 */
export const ContributionCard = ({
  analytics,
  previous,
  comparedTo,
}: {
  analytics: ApiMemberUsageAnalytics;
  previous?: ApiMemberUsageAnalytics;
  comparedTo: string;
}) => {
  const { t } = useTranslation();
  const formatAmount = useFormatAmount();
  if (!hasContribution(analytics)) return null;
  const { contribution, receivedValue } = analytics;
  const saved = receivedValue - contribution.amount;
  // rounded as displayed, so a saving of a few cents does not show "0 €"
  const hasSavings = Math.round(saved) > 0;
  const max = hasSavings ? receivedValue : contribution.amount;
  const toTicks = (amount: number) => Math.round((amount / max) * TICKS);
  // rounded on the total, so the two segments always add up to it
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
          {previous?.contribution.amount ? (
            <AnalyticsDelta
              comparedTo={comparedTo}
              format={formatAmount}
              value={Math.round(contribution.amount - previous.contribution.amount)}
            />
          ) : null}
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

/** Share of the contribution coming from subscriptions and tickets, as a half gauge */
export const ContributionSplitCard = ({ analytics }: { analytics: ApiMemberUsageAnalytics }) => {
  const { t } = useTranslation();
  const formatAmount = useFormatAmount();
  if (!analytics.contribution.amount) return null;
  const { subscriptions, tickets } = analytics.contribution;
  const rows = [
    {
      key: 'subscriptions',
      label: t('analytics.usage.subscriptions'),
      detail: t('analytics.usage.subscriptionDays', { count: subscriptions.days }),
      color: COLORS.subscriptions,
      amount: subscriptions.amount,
    },
    {
      key: 'tickets',
      label: t('analytics.usage.tickets'),
      detail: t('analytics.usage.ticketsCount', { count: tickets.count }),
      color: COLORS.tickets,
      amount: tickets.amount,
    },
  ];

  return (
    <View style={tw`flex flex-col gap-4 rounded-3xl bg-white p-5 dark:bg-zinc-800`}>
      <AppText style={tw`text-base text-slate-500 dark:text-neutral-400`}>
        {t('analytics.usage.split')}
      </AppText>
      <View style={tw`w-full max-w-64 self-center`}>
        <HalfGauge segments={rows.map(({ amount, color }) => ({ value: amount, color }))} />
      </View>
      <View style={tw`flex flex-col`}>
        {rows.map(({ key, label, detail, color, amount }, index) => (
          <View
            key={key}
            style={[
              tw`flex flex-row items-center gap-2 py-3`,
              index > 0 && tw`border-t border-gray-100 dark:border-zinc-700`,
            ]}>
            <View style={[tw`size-3 rounded-full`, { backgroundColor: color }]} />
            <AppText style={tw`grow text-base text-slate-900 dark:text-gray-200`}>
              {label}
              <AppText style={tw`text-slate-500 dark:text-neutral-400`}> · {detail}</AppText>
            </AppText>
            <AppText style={tw`text-base font-semibold text-slate-900 dark:text-gray-200`}>
              {formatAmount(Math.round(amount))}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
};
