# Design

## Rows

- A pressable `ServiceRow` needs horizontal padding so its press highlight doesn't hug its content, yet must stay aligned with the other rows. Never compensate with negative margins: reduce the parent's padding, give every `ServiceRow` the same padding (`px-3`), and add the matching margin (`mx-3`) to the other elements, as in `src/components/Home/MembershipBottomSheet.tsx` (sheet `px-3`, rows `px-3`, other elements `mx-3`) or `src/app/(public)/settings/about.tsx` (rows `mx-3 px-3`, section titles `mx-6`).
- When the value of a pressable `ServiceRow` is colored as a link (`text-amber-500`), don't add a `chevron-right` suffix icon, as in `src/app/(public)/settings/about.tsx`:

  ```tsx
  <Link asChild href="/settings/changes">
    <ServiceRow withBottomDivider label={t('about.technical.version.label')} style={tw`mx-3 px-3`}>
      <AppText
        ellipsizeMode="tail"
        numberOfLines={1}
        style={tw`max-w-60 text-right text-base font-normal text-amber-500`}>
        {BUILD_VERSION}
      </AppText>
    </ServiceRow>
  </Link>
  ```
- A `ServiceRow` that navigates is wrapped in `<Link asChild>` rather than calling `router.push` in `onPress`, so it gets the `link` role for screen readers.
