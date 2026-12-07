import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import dayjs from 'dayjs';
import {
  forwardRef,
  ForwardRefRenderFunction,
  ReactNode,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleProp, TextStyle, View } from 'react-native';
import tw from 'twrnc';
import AppBottomSheet, {
  AppBottomSheetProps,
  AppBottomSheetRef,
} from '@/components/AppBottomSheet';
import AppRoundedButton from '@/components/AppRoundedButton';
import AppText from '@/components/AppText';
import ServiceRow from '@/components/Layout/ServiceRow';
import { DATE_FORMAT } from '@/helpers/date';

export type DateRange = { from: string; to: string };

export type DateRangePreset = 'thisMonth' | 'last3Months' | 'last6Months' | 'thisYear' | 'allTime';

const getPresets = (today: string, minimumDate?: string) => {
  const month = dayjs(today).startOf('month');
  const endOfMonth = month.endOf('month');
  const presets = (
    [
      ['thisMonth', month, endOfMonth],
      ['last3Months', month.subtract(2, 'month'), endOfMonth],
      ['last6Months', month.subtract(5, 'month'), endOfMonth],
      ['thisYear', dayjs(today).startOf('year'), dayjs(today).endOf('year')],
    ] as const
  )
    .map(([key, from, to]) => ({
      key: key as DateRangePreset,
      range: { from: from.format(DATE_FORMAT), to: to.format(DATE_FORMAT) },
    }))
    .filter(({ range }) => !minimumDate || range.from >= minimumDate);
  return minimumDate
    ? [...presets, { key: 'allTime' as DateRangePreset, range: { from: minimumDate, to: today } }]
    : presets;
};

export const DateRangeTimeline = ({
  days,
  start,
  end,
  labelStyle = tw`bg-white dark:bg-zinc-900`,
}: {
  days: number;
  start: ReactNode;
  end: ReactNode;
  labelStyle?: StyleProp<TextStyle>;
}) => {
  const { t } = useTranslation();
  return (
    <View style={tw`relative flex flex-row items-center gap-3`}>
      {start}
      <View style={tw`relative h-5 grow basis-0 justify-center`}>
        <View style={tw`absolute inset-x-0 h-px bg-gray-300 dark:bg-zinc-600`} />
        <View style={tw`absolute left-0 size-2 rounded-full bg-gray-300 dark:bg-zinc-600`} />
        <View style={tw`absolute right-0 size-2 rounded-full bg-gray-300 dark:bg-zinc-600`} />
      </View>
      {end}
      <View pointerEvents="none" style={tw`absolute inset-0 items-center justify-center`}>
        <AppText
          numberOfLines={1}
          style={[tw`px-2 text-sm text-slate-500 dark:text-neutral-400`, labelStyle]}>
          {t('dateRange.duration', { count: days })}
        </AppText>
      </View>
    </View>
  );
};

const DateField = ({
  label,
  value,
  minimumDate,
  maximumDate,
  onChange,
}: {
  label: string;
  value: string;
  minimumDate?: string;
  maximumDate?: string;
  onChange: (date: string) => void;
}) => {
  const { i18n } = useTranslation();
  const [isDialogOpen, setDialogOpen] = useState(false);
  const picker = (
    <DateTimePicker
      accentColor={tw.color('amber-500')}
      display={Platform.OS === 'ios' ? 'compact' : 'default'}
      locale={i18n.language}
      maximumDate={maximumDate ? dayjs(maximumDate).toDate() : undefined}
      minimumDate={minimumDate ? dayjs(minimumDate).toDate() : undefined}
      mode="date"
      themeVariant={tw.prefixMatch('dark') ? 'dark' : 'light'}
      value={dayjs(value).toDate()}
      onDismiss={() => setDialogOpen(false)}
      onValueChange={(_, date) => {
        setDialogOpen(false);
        onChange(dayjs(date).format(DATE_FORMAT));
      }}
    />
  );

  return Platform.OS === 'ios' ? (
    picker
  ) : (
    <>
      <Pressable
        accessibilityLabel={label}
        style={tw`rounded-xl bg-gray-100 px-3 py-2 dark:bg-zinc-800`}
        onPress={() => setDialogOpen(true)}>
        <AppText style={tw`text-base text-slate-900 dark:text-gray-200`}>
          {dayjs(value).format('D MMM YYYY')}
        </AppText>
      </Pressable>
      {isDialogOpen && picker}
    </>
  );
};

const DateRangeBottomSheet: ForwardRefRenderFunction<
  AppBottomSheetRef,
  AppBottomSheetProps & {
    title?: string;
    initialRange: DateRange;
    minimumDate?: string;
    maximumDate?: string;
    onSubmit: (range: DateRange, preset?: DateRangePreset) => void;
  }
> = ({ title, initialRange, minimumDate, maximumDate, onSubmit, style, onClose }, forwardedRef) => {
  const { t } = useTranslation();
  const bottomSheetRef = useRef<AppBottomSheetRef | null>(null);
  useImperativeHandle(forwardedRef, () => bottomSheetRef.current as AppBottomSheetRef);
  const [range, setRange] = useState(initialRange);
  const days = dayjs(range.to).diff(range.from, 'day') + 1;
  const presets = getPresets(maximumDate ?? dayjs().format(DATE_FORMAT), minimumDate);
  const apply = (next: DateRange, preset?: DateRangePreset) => {
    onSubmit(next, preset);
    bottomSheetRef.current?.close();
  };

  return (
    <AppBottomSheet
      ref={bottomSheetRef}
      initialDetentAnimated
      detents={['auto']}
      initialDetentIndex={0}
      style={[tw`flex flex-col gap-6 p-6`, style]}
      onClose={onClose}>
      <AppText
        style={tw`mt-2 text-center text-xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {title ?? t('dateRange.title')}
      </AppText>
      <View style={tw`-mx-3 flex flex-col gap-0.5`}>
        {presets.map((preset) => {
          const selected =
            preset.range.from === initialRange.from && preset.range.to === initialRange.to;
          return (
            <ServiceRow
              key={preset.key}
              label={t(`dateRange.presets.${preset.key}`)}
              selected={selected}
              style={tw`px-3`}
              suffixIcon={selected ? 'check' : null}
              onPress={() => apply(preset.range, preset.key)}
            />
          );
        })}
      </View>
      <View style={tw`flex flex-col gap-1`}>
        <DateRangeTimeline
          days={days}
          end={
            <AppText style={tw`text-sm text-slate-500 dark:text-neutral-400`}>
              {t('dateRange.to')}
            </AppText>
          }
          start={
            <AppText style={tw`text-sm text-slate-500 dark:text-neutral-400`}>
              {t('dateRange.from')}
            </AppText>
          }
        />
        <View style={tw`flex flex-row items-center justify-between gap-3`}>
          <DateField
            label={t('dateRange.from')}
            maximumDate={range.to}
            minimumDate={minimumDate}
            value={range.from}
            onChange={(from) => setRange((current) => ({ ...current, from }))}
          />
          <DateField
            label={t('dateRange.to')}
            maximumDate={maximumDate && range.to > maximumDate ? range.to : maximumDate}
            minimumDate={range.from}
            value={range.to}
            onChange={(to) => setRange((current) => ({ ...current, to }))}
          />
        </View>
      </View>
      <AppRoundedButton
        label={t('actions.apply')}
        style={tw`w-full`}
        onPress={() => apply(range)}
      />
    </AppBottomSheet>
  );
};

export default forwardRef(DateRangeBottomSheet);
