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
import { Platform, Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { SharedValue, useAnimatedReaction } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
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

export type DateRangePreset =
  'thisMonth' | 'last3Months' | 'last6Months' | 'thisYear' | 'fullHistory';

const getPresets = (today: string, minimumDate?: string, visitsRange?: DateRange) => {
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
  const fullHistory = visitsRange ?? (minimumDate && { from: minimumDate, to: today });
  return fullHistory
    ? [...presets, { key: 'fullHistory' as DateRangePreset, range: fullHistory }]
    : presets;
};

const DAYS_PER_MONTH = 365.25 / 12;

export const DateRangeTimeline = ({
  days,
  start,
  end,
  style,
  onPress,
}: {
  days: number | SharedValue<number>;
  start: ReactNode;
  end: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) => {
  const { t } = useTranslation();
  const [count, setCount] = useState(typeof days === 'number' ? days : days.value);
  useAnimatedReaction(
    () => (typeof days === 'number' ? days : days.value),
    (value, previous) => {
      if (value !== previous) scheduleOnRN(setCount, value);
    },
    [days],
  );
  const months = Math.round(count / DAYS_PER_MONTH);
  const isRoundMonths = months >= 1 && Math.abs(count - months * DAYS_PER_MONTH) <= 3;
  return (
    <View style={[tw`flex flex-row items-center`, style]}>
      <View style={tw`flex h-5 grow basis-0 flex-row items-center gap-3`}>
        {start}
        <View style={tw`flex grow basis-0 flex-row items-center`}>
          <View style={tw`size-2 rounded-full bg-gray-300 dark:bg-zinc-600`} />
          <View style={tw`h-px grow basis-0 bg-gray-300 dark:bg-zinc-600`} />
        </View>
      </View>
      <Pressable
        disabled={!onPress}
        hitSlop={8}
        style={({ pressed }) => pressed && tw`opacity-60`}
        onPress={onPress}>
        <AppText
          numberOfLines={1}
          style={[
            tw`px-2 text-sm`,
            onPress ? tw`text-amber-500` : tw`text-slate-500 dark:text-neutral-400`,
          ]}>
          {isRoundMonths && months % 12 === 0
            ? t('dateRange.durationYears', { count: months / 12 })
            : isRoundMonths
              ? t('dateRange.durationMonths', { count: months })
              : t('dateRange.duration', { count })}
        </AppText>
      </Pressable>
      <View style={tw`flex h-5 grow basis-0 flex-row items-center gap-3`}>
        <View style={tw`flex grow basis-0 flex-row items-center`}>
          <View style={tw`h-px grow basis-0 bg-gray-300 dark:bg-zinc-600`} />
          <View style={tw`size-2 rounded-full bg-gray-300 dark:bg-zinc-600`} />
        </View>
        {end}
      </View>
    </View>
  );
};

const DateRangeBottomSheet: ForwardRefRenderFunction<
  AppBottomSheetRef,
  AppBottomSheetProps & {
    title?: string;
    initialRange: DateRange;
    minimumDate?: string;
    maximumDate?: string;
    visitsRange?: DateRange;
    onSubmit: (range: DateRange, preset?: DateRangePreset) => void;
  }
> = (
  { title, initialRange, minimumDate, maximumDate, visitsRange, onSubmit, style, onClose },
  forwardedRef,
) => {
  const { t, i18n } = useTranslation();
  const bottomSheetRef = useRef<AppBottomSheetRef | null>(null);
  const [editing, setEditing] = useState<keyof DateRange | null>(null);
  useImperativeHandle(forwardedRef, () => bottomSheetRef.current as AppBottomSheetRef);
  const [range, setRange] = useState(initialRange);
  const days = dayjs(range.to).diff(range.from, 'day') + 1;
  const presets = getPresets(maximumDate ?? dayjs().format(DATE_FORMAT), minimumDate, visitsRange);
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
      style={[tw`flex flex-col py-6`, style]}
      onClose={onClose}>
      <AppText
        style={tw`mt-2 text-center text-xl font-bold tracking-tight text-slate-900 dark:text-gray-200`}>
        {title ?? t('dateRange.title')}
      </AppText>
      <View style={tw`mx-3 flex flex-col gap-0.5`}>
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
        style={tw`mx-6 mt-6`}
      />
      <View style={tw`mt-2 flex flex-row items-center justify-between gap-3 px-6`}>
        <Pressable
          accessibilityLabel={t('dateRange.from')}
          style={tw`rounded-xl bg-gray-100 px-3 py-2 dark:bg-zinc-800`}
          onPress={() => setEditing((current) => (current === 'from' ? null : 'from'))}>
          <AppText
            style={[
              tw`text-base`,
              editing === 'from' ? tw`text-amber-500` : tw`text-slate-900 dark:text-gray-200`,
            ]}>
            {dayjs(range.from).format('D MMM YYYY')}
          </AppText>
        </Pressable>
        <Pressable
          accessibilityLabel={t('dateRange.to')}
          style={tw`rounded-xl bg-gray-100 px-3 py-2 dark:bg-zinc-800`}
          onPress={() => setEditing((current) => (current === 'to' ? null : 'to'))}>
          <AppText
            style={[
              tw`text-base`,
              editing === 'to' ? tw`text-amber-500` : tw`text-slate-900 dark:text-gray-200`,
            ]}>
            {dayjs(range.to).format('D MMM YYYY')}
          </AppText>
        </Pressable>
      </View>
      {editing && (
        <DateTimePicker
          accentColor={tw.color('amber-500')}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          key={editing}
          locale={i18n.language}
          maximumDate={
            editing === 'from'
              ? dayjs(range.to).toDate()
              : maximumDate
                ? dayjs(range.to > maximumDate ? range.to : maximumDate).toDate()
                : undefined
          }
          minimumDate={
            editing === 'to'
              ? dayjs(range.from).toDate()
              : minimumDate
                ? dayjs(minimumDate).toDate()
                : undefined
          }
          mode="date"
          themeVariant={tw.prefixMatch('dark') ? 'dark' : 'light'}
          value={dayjs(range[editing]).toDate()}
          onDismiss={() => setEditing(null)}
          onValueChange={(_, date) => {
            setEditing(null);
            setRange((current) => ({ ...current, [editing]: dayjs(date).format(DATE_FORMAT) }));
          }}
        />
      )}
      <AppRoundedButton
        label={t('actions.apply')}
        style={tw`mt-6 w-full max-w-sm self-center`}
        onPress={() => apply(range)}
      />
    </AppBottomSheet>
  );
};

export default forwardRef(DateRangeBottomSheet);
