import dayjs from 'dayjs';

export const formatNumber = (value: number, maximumFractionDigits = 1) =>
  value.toLocaleString(dayjs.locale(), { maximumFractionDigits });
