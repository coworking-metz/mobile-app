import dayjs, { Dayjs } from 'dayjs';
import { DATE_FORMAT } from '@/helpers/date';
import { ApiAnalyticsPeriod } from '@/services/api/members';

export type AnalyticsGranularity = 'year' | 'month' | 'week';

const UNIT = { year: 'year', month: 'month', week: 'isoWeek' } as const;
const STEP = { year: 'year', month: 'month', week: 'week' } as const;

export const startOfPeriod = (date: Dayjs | string, granularity: AnalyticsGranularity): Dayjs =>
  dayjs(date).startOf(UNIT[granularity]);

export const getPeriodStarts = (first: string, granularity: AnalyticsGranularity): Dayjs[] => {
  const starts: Dayjs[] = [];
  const last = startOfPeriod(dayjs(), granularity);
  for (let start = startOfPeriod(first, granularity); !start.isAfter(last);) {
    starts.push(start);
    start = startOfPeriod(start.add(1, STEP[granularity]), granularity);
  }
  return starts;
};

export const getPeriodDays = ({ from, to }: ApiAnalyticsPeriod): string[] => {
  const days: string[] = [];
  for (let day = dayjs(from); !day.isAfter(to, 'day'); day = day.add(1, 'day')) {
    days.push(day.format(DATE_FORMAT));
  }
  return days;
};

export const cumulate = (values: number[]): number[] => {
  let total = 0;
  return values.map((value) => (total += value));
};

export const percent = (ratio: number, min = 0) =>
  `${Math.max(min, Math.round(ratio * 100))}%` as const;

export const CHART_PRESETS = ['1M', '3M', '6M', '1Y'] as const;
export type ChartPreset = (typeof CHART_PRESETS)[number];
export const DEFAULT_PRESET: ChartPreset = '6M';

const PRESET_DURATION = {
  '1M': [1, 'month'],
  '3M': [3, 'month'],
  '6M': [6, 'month'],
  '1Y': [1, 'year'],
} as const;

export const getPresetWindow = (
  preset: ChartPreset,
  to: string,
  first: string,
): ApiAnalyticsPeriod => {
  const today = dayjs().format(DATE_FORMAT);
  const [amount, unit] = PRESET_DURATION[preset];
  const end = to > today ? today : to;
  const from = dayjs(end).subtract(amount, unit).add(1, 'day').format(DATE_FORMAT);
  if (from >= first) return { from, to: end };
  const extended = dayjs(first).add(amount, unit).subtract(1, 'day').format(DATE_FORMAT);
  return { from: first, to: extended > today ? today : extended };
};

export const getWindowAt = (first: string, offset: number, length: number): ApiAnalyticsPeriod => ({
  from: dayjs(first).add(offset, 'day').format(DATE_FORMAT),
  to: dayjs(first)
    .add(offset + length - 1, 'day')
    .format(DATE_FORMAT),
});

export const shiftPresetWindow = (
  { from }: ApiAnalyticsPeriod,
  preset: ChartPreset,
  direction: -1 | 1,
  first: string,
  untilToday = true,
): ApiAnalyticsPeriod => {
  const [amount, unit] = PRESET_DURATION[preset];
  const today = dayjs().format(DATE_FORMAT);
  const shifted = dayjs(from)
    .add(direction * amount, unit)
    .format(DATE_FORMAT);
  const start = shifted < first ? first : shifted;
  const end = dayjs(start).add(amount, unit).subtract(1, 'day').format(DATE_FORMAT);
  return { from: start, to: untilToday && end > today ? today : end };
};

export const totalAt = (cumulative: number[], offset: number): number => {
  'worklet';
  if (offset < -1 || !cumulative.length) return 0;
  const last = cumulative.length - 1;
  if (offset >= last) return cumulative[last];
  const index = Math.floor(offset);
  const before = index < 0 ? 0 : cumulative[index];
  return before + (cumulative[index + 1] - before) * (offset - index);
};

export const trailingTotalAt = (cumulative: number[], offset: number, length: number): number => {
  'worklet';
  return totalAt(cumulative, offset) - totalAt(cumulative, offset - length);
};
