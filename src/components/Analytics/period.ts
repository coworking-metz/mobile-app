import dayjs, { Dayjs } from 'dayjs';
import { ApiAnalyticsPeriod, ApiAnalyticsGranularity } from '@/services/api/members';

export type AnalyticsGranularity = 'year' | 'month' | 'week';

export const DATE_FORMAT = 'YYYY-MM-DD';

// weeks are ISO weeks: Monday to Sunday
const UNIT = { year: 'year', month: 'month', week: 'isoWeek' } as const;
const STEP = { year: 'year', month: 'month', week: 'week' } as const;

export const startOfPeriod = (date: Dayjs | string, granularity: AnalyticsGranularity): Dayjs =>
  dayjs(date).startOf(UNIT[granularity]);

/** Period starting at the given date, ending today at the latest */
export const getPeriod = (start: Dayjs, granularity: AnalyticsGranularity): ApiAnalyticsPeriod => {
  const end = start.endOf(UNIT[granularity]);
  return {
    from: start.format(DATE_FORMAT),
    to: (end.isAfter(dayjs()) ? dayjs() : end).format(DATE_FORMAT),
  };
};

/** Start of every period from the one containing the first date to the current one */
export const getPeriodStarts = (first: string, granularity: AnalyticsGranularity): Dayjs[] => {
  const starts: Dayjs[] = [];
  const last = startOfPeriod(dayjs(), granularity);
  for (let start = startOfPeriod(first, granularity); !start.isAfter(last);) {
    starts.push(start);
    start = startOfPeriod(start.add(1, STEP[granularity]), granularity);
  }
  return starts;
};

/**
 * Period to compare with: the previous one, cut at the same point when the current one is in progress
 * (so the first days of December are compared with the first days of November).
 */
export const getPreviousPeriod = (
  start: Dayjs,
  granularity: AnalyticsGranularity,
): ApiAnalyticsPeriod => {
  const { to } = getPeriod(start, granularity);
  const previousStart = startOfPeriod(start.subtract(1, STEP[granularity]), granularity);
  const previousEnd = previousStart.endOf(UNIT[granularity]);
  const isComplete = to === start.endOf(UNIT[granularity]).format(DATE_FORMAT);
  const cut = dayjs(to).subtract(1, STEP[granularity]);
  return {
    from: previousStart.format(DATE_FORMAT),
    to: (isComplete || cut.isAfter(previousEnd) ? previousEnd : cut).format(DATE_FORMAT),
  };
};

/** Every day of a period, as YYYY-MM-DD */
export const getPeriodDays = ({ from, to }: ApiAnalyticsPeriod): string[] => {
  const days: string[] = [];
  for (let day = dayjs(from); !day.isAfter(to, 'day'); day = day.add(1, 'day')) {
    days.push(day.format(DATE_FORMAT));
  }
  return days;
};

/** Running total, for cumulative charts */
export const cumulate = (values: number[]): number[] => {
  let total = 0;
  return values.map((value) => (total += value));
};

/** Ratio (0-1) as a percentage dimension, with an optional minimum to keep tiny values visible */
export const percent = (ratio: number, min = 0) =>
  `${Math.max(min, Math.round(ratio * 100))}%` as const;

export const CHART_PRESETS = ['1M', '3M', '6M', '1Y'] as const;
export type ChartPreset = (typeof CHART_PRESETS)[number];

const PRESET_DURATION = {
  '1M': [1, 'month'],
  '3M': [3, 'month'],
  '6M': [6, 'month'],
  '1Y': [1, 'year'],
} as const;

/** Preset opening the detailed chart on a card's period; a week opens as a custom range */
export const GRANULARITY_PRESET: Partial<Record<ApiAnalyticsGranularity, ChartPreset>> = {
  year: '1Y',
  month: '1M',
};

/** Window of a preset ending at `to`, starting no earlier than the first date */
export const getPresetWindow = (
  preset: ChartPreset,
  to: string,
  first: string,
): ApiAnalyticsPeriod => {
  const today = dayjs().format(DATE_FORMAT);
  const [amount, unit] = PRESET_DURATION[preset];
  const end = to > today ? today : to;
  const from = dayjs(end).subtract(amount, unit).add(1, 'day').format(DATE_FORMAT);
  return { from: from < first ? first : from, to: end };
};

/** Window of the given length starting `offset` days after the first date */
export const getWindowAt = (first: string, offset: number, length: number): ApiAnalyticsPeriod => ({
  from: dayjs(first).add(offset, 'day').format(DATE_FORMAT),
  to: dayjs(first)
    .add(offset + length - 1, 'day')
    .format(DATE_FORMAT),
});

/** "3 Nov – 2 Dec 2026", the start year only when it differs */
export const formatWindow = ({ from, to }: ApiAnalyticsPeriod) => {
  const start = dayjs(from);
  const end = dayjs(to);
  return `${start.format(start.isSame(end, 'year') ? 'D MMM' : 'D MMM YYYY')} – ${end.format('D MMM YYYY')}`;
};

/**
 * Previous or next window of a preset, moved by its calendar duration so aligned windows stay aligned
 * (November → October 1-31), kept within the first date and today.
 */
export const shiftPresetWindow = (
  { from }: ApiAnalyticsPeriod,
  preset: ChartPreset,
  direction: -1 | 1,
  first: string,
): ApiAnalyticsPeriod => {
  const [amount, unit] = PRESET_DURATION[preset];
  const today = dayjs().format(DATE_FORMAT);
  const shifted = dayjs(from)
    .add(direction * amount, unit)
    .format(DATE_FORMAT);
  const start = shifted < first ? first : shifted;
  const end = dayjs(start).add(amount, unit).subtract(1, 'day').format(DATE_FORMAT);
  return { from: start, to: end > today ? today : end };
};

/**
 * Cumulative total at a day offset of the history (from `cumulate`), worklet-safe:
 * 0 before the history, the last total after it, interpolated between days for fractional offsets.
 */
export const totalAt = (cumulative: number[], offset: number): number => {
  'worklet';
  if (offset < -1 || !cumulative.length) return 0;
  const last = cumulative.length - 1;
  if (offset >= last) return cumulative[last];
  const index = Math.floor(offset);
  const before = index < 0 ? 0 : cumulative[index];
  return before + (cumulative[index + 1] - before) * (offset - index);
};
