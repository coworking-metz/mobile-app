import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import dayjs from 'dayjs';
import { forwardRef, ForwardRefRenderFunction, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, View } from 'react-native';
import tw from 'twrnc';
import AppBottomSheet, {
  AppBottomSheetProps,
  AppBottomSheetRef,
} from '@/components/AppBottomSheet';
import AppRoundedButton from '@/components/AppRoundedButton';
import AppText from '@/components/AppText';
import { SelectableChip } from '@/components/SelectableChip';

const DATE_FORMAT = 'YYYY-MM-DD';

export type DateRange = { from: string; to: string }; // YYYY-MM-DD

/** Common ranges ending at `to`; "all time" only when the earliest date is known */
const getPresets = (to: string, minimumDate?: string) => {
  const clampFrom = (from: string) => (minimumDate && from < minimumDate ? minimumDate : from);
  const presets = [
    { key: 'last30Days', from: dayjs(to).subtract(29, 'day') },
    { key: 'last6Months', from: dayjs(to).subtract(6, 'month').add(1, 'day') },
    { key: 'yearToDate', from: dayjs(to).startOf('year') },
  ].map(({ key, from }) => ({ key, range: { from: clampFrom(from.format(DATE_FORMAT)), to } }));
  // the whole calendar year, past the maximum date
  const thisYear = {
    key: 'thisYear',
    range: {
      from: clampFrom(dayjs(to).startOf('year').format(DATE_FORMAT)),
      to: dayjs(to).endOf('year').format(DATE_FORMAT),
    },
  };
  return [
    thisYear,
    ...presets,
    ...(minimumDate ? [{ key: 'allTime', range: { from: minimumDate, to } }] : []),
  ];
};

/** Native date field: compact picker on iOS, a pressable value opening the picker dialog on Android */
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

  return (
    <View style={tw`flex min-h-14 flex-row items-center justify-between gap-4`}>
      <AppText style={tw`text-lg font-medium text-slate-900 dark:text-gray-200`}>{label}</AppText>
      {Platform.OS === 'ios' ? (
        picker
      ) : (
        <>
          {/* the Android dialog opens on mount, so it is only mounted while picking */}
          <Pressable
            style={tw`rounded-xl bg-gray-100 px-3 py-2 dark:bg-zinc-800`}
            onPress={() => setDialogOpen(true)}>
            <AppText style={tw`text-base text-slate-900 dark:text-gray-200`}>
              {dayjs(value).format('D MMM YYYY')}
            </AppText>
          </Pressable>
          {isDialogOpen && picker}
        </>
      )}
    </View>
  );
};

/**
 * Pick a custom date range with a start and an end date field.
 * Opens on mount: render it while needed and unmount it in `onClose`.
 */
const DateRangeBottomSheet: ForwardRefRenderFunction<
  AppBottomSheetRef,
  AppBottomSheetProps & {
    title?: string; // "Custom period" by default
    initialRange: DateRange;
    minimumDate?: string;
    maximumDate?: string;
    onSubmit: (range: DateRange) => void;
  }
> = ({ title, initialRange, minimumDate, maximumDate, onSubmit, style, onClose }, forwardedRef) => {
  const { t } = useTranslation();
  const bottomSheetRef = useRef<AppBottomSheetRef | null>(null);
  useImperativeHandle(forwardedRef, () => bottomSheetRef.current as AppBottomSheetRef);
  const [range, setRange] = useState(initialRange);
  const presets = getPresets(maximumDate ?? dayjs().format(DATE_FORMAT), minimumDate);

  return (
    <AppBottomSheet
      ref={bottomSheetRef}
      initialDetentAnimated
      detents={['auto']}
      initialDetentIndex={0}
      style={[tw`flex flex-col gap-4 p-6`, style]}
      onClose={onClose}>
      <AppText style={tw`text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {title ?? t('dateRange.title')}
      </AppText>
      <View style={tw`flex flex-row flex-wrap gap-2`}>
        {presets.map((preset) => (
          <SelectableChip
            key={preset.key}
            label={t(`dateRange.presets.${preset.key}`)}
            selected={preset.range.from === range.from && preset.range.to === range.to}
            onPress={() => setRange(preset.range)}
          />
        ))}
      </View>
      <View style={tw`flex flex-col`}>
        <DateField
          label={t('dateRange.from')}
          maximumDate={range.to}
          minimumDate={minimumDate}
          value={range.from}
          onChange={(from) => setRange((current) => ({ ...current, from }))}
        />
        <DateField
          label={t('dateRange.to')}
          // a preset may end past it ("this year")
          maximumDate={maximumDate && range.to > maximumDate ? range.to : maximumDate}
          minimumDate={range.from}
          value={range.to}
          onChange={(to) => setRange((current) => ({ ...current, to }))}
        />
      </View>
      <AppRoundedButton
        label={t('actions.apply')}
        style={tw`mt-2 w-full`}
        onPress={() => {
          onSubmit(range);
          bottomSheetRef.current?.close();
        }}
      />
    </AppBottomSheet>
  );
};

export default forwardRef(DateRangeBottomSheet);
