import { useQuery } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { StyleProp, ViewStyle } from 'react-native';
import tw from 'twrnc';
import AppIcon from '@/components/AppIcon';
import AppSquircleView from '@/components/AppSquircleView';
import AppText from '@/components/AppText';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { formatNumber } from '@/helpers/numeric';
import { getMemberProfile } from '@/services/api/members';
import { membersQueryKeys } from '@/services/query';
import useAuthStore from '@/stores/auth';

const AttendanceCard = ({ style }: { style?: StyleProp<ViewStyle> }) => {
  const { t } = useTranslation();
  const authStore = useAuthStore();

  const {
    isPending: isPendingProfile,
    data: profile,
    isEnabled: isProfileQueryEnabled,
  } = useQuery({
    queryKey: authStore.user?.id ? membersQueryKeys.profileById(authStore.user?.id) : [],
    queryFn: ({ queryKey: [_, userId] }) => {
      if (userId) {
        return getMemberProfile(userId as string);
      }
      throw new Error(t('account.profile.onFetch.missing'));
    },
    enabled: !!authStore.user?.id,
  });

  return (
    <AppSquircleView
      style={[
        tw`relative flex flex-col items-start gap-1 rounded-2xl bg-gray-300/60 px-3 pb-4 pt-2 dark:bg-zinc-900/85`,
        style,
      ]}>
      <AppIcon
        color={tw.prefixMatch('dark') ? tw.color('neutral-400') : tw.color('gray-700')}
        icon="finance"
        size={40}
      />

      <AppText
        ellipsizeMode={'clip'}
        numberOfLines={2}
        style={tw`grow text-base font-normal text-slate-500 dark:text-neutral-500`}>
        {t('analytics.home.label')}
      </AppText>
      {isProfileQueryEnabled && isPendingProfile ? (
        <LoadingSkeleton height={28} width={96} />
      ) : profile?.activity ? (
        <Trans
          components={[
            <AppText
              key="emphasis"
              numberOfLines={1}
              style={tw`text-2xl font-normal text-slate-900 dark:text-gray-200`}
            />,
          ]}
          defaults={t('analytics.home.days', {
            count: profile.activity,
            value: formatNumber(profile.activity),
          })}
          ellipsizeMode="clip"
          numberOfLines={1}
          parent={AppText}
          style={tw`ml-0.5 shrink text-sm font-normal leading-[1.625rem] text-slate-500 dark:text-neutral-500`}
        />
      ) : (
        <AppText
          ellipsizeMode={'clip'}
          numberOfLines={1}
          style={tw`w-full text-2xl font-normal text-gray-400 dark:text-neutral-700`}>
          {t('analytics.home.none')}
        </AppText>
      )}
    </AppSquircleView>
  );
};

export default AttendanceCard;
