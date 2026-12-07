import { NumberFlow } from 'number-flow-react-native';
import { useTranslation } from 'react-i18next';
import tw from 'twrnc';
import { DEFAULT_CURRENCY } from '@/helpers/currency';

const FORMATS = {
  number: { maximumFractionDigits: 1 },
  amount: { style: 'currency', currency: DEFAULT_CURRENCY, maximumFractionDigits: 0 },
} satisfies Record<string, Intl.NumberFormatOptions>;

/** Big figure of a card, animated digit by digit when it changes (from one period to another) */
const AnalyticsNumber = ({
  value,
  format = 'number',
  animated = true,
}: {
  value: number;
  format?: keyof typeof FORMATS;
  animated?: boolean;
}) => {
  const { i18n } = useTranslation();
  return (
    <NumberFlow
      animated={animated}
      format={FORMATS[format]}
      locales={[i18n.language]}
      style={tw`text-4xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}
      value={format === 'amount' ? Math.round(value) : value}
    />
  );
};

export default AnalyticsNumber;
