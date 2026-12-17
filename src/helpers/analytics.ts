import tw from 'twrnc';

export const trendStyle = (value: number) =>
  value > 0
    ? tw`text-emerald-600 dark:text-emerald-500`
    : value < 0
      ? tw`text-red-600 dark:text-red-500`
      : tw`text-slate-500 dark:text-neutral-400`;
