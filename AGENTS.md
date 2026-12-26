# Agent instructions

Follow the UI conventions in `DESIGN.md`.

## Feedback

- When the user corrects or comments on your work, turn every remark that applies beyond the task at hand into a rule: UI and visual conventions (layout, spacing, colors, components, interactions, accessibility) in `DESIGN.md`, anything else (code style, architecture, tooling, workflow) in `AGENTS.md`. Update an existing rule rather than adding a near-duplicate, write it as a general directive with a pointer to an example in the codebase, and mention the change in your answer.

## Components

- Don't factor small pieces of UI into helper components (e.g. a `SummaryNumber` wrapping an `AppText`). Copy the `AppText` (or other element) inline wherever it is needed.

## Helpers

- Before writing inline logic (formatting numbers, amounts, dates…), look for an existing helper and reuse it, e.g. `formatNumber` (`src/helpers/numeric.ts`) rather than `value.toLocaleString(i18n.language, { maximumFractionDigits: 1 })`, or `formatAmount` (`src/helpers/currency.ts`).

## Text

- Never build a sentence by concatenating values and translated fragments (`{count}{t('unit', { count })}`, `` `${value} ${unit}` ``). Put the whole sentence in one i18n key with interpolation (`"{{count}} commandés"`) and render it with `t()`, or with `<Trans>` when part of it is styled, as in `src/components/Home/BalanceBottomSheet.tsx`:

  ```tsx
  <Trans
    components={[<AppText key="emphasis" style={tw`font-semibold text-slate-900 dark:text-gray-200`} />]}
    defaults={t('analytics.chart.values.days', { count: days, value: formatNumber(days) })}
    parent={AppText}
    style={tw`text-base font-normal text-slate-500 dark:text-neutral-400`}
  />
  ```

  with `"days_other": "<0>{{value}}</0> journées"`.

- In new copy, call the place the workspace (« espace de travail » in French), not « Poulailler », as in `home.people.alone` (`src/i18n/locales/*/home.json`).

## Comments

- Don't add comments to the code.

## Data fetching

- Always destructure the result of `useQuery`, renaming each field after its data, as in `src/app/(public)/home.tsx`:

  ```tsx
  const {
    data: profile,
    isFetching: isFetchingProfile,
    refetch: refetchProfile,
    error: profileError,
    errorUpdatedAt: profileErrorUpdatedAt,
  } = useQuery({
    queryKey: membersQueryKeys.profileById(memberId),
    queryFn: () => getMemberProfile(memberId),
  });
  ```

  Never keep the query object (`const attendance = useQuery(...)`, `attendance.data`) nor spread it (`...activityQuery`).
