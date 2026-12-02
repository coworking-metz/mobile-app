import React from 'react';
import { useTranslation } from 'react-i18next';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import tw from 'twrnc';
import AppIcon from '@/components/AppIcon';
import AppSegmentedControl from '@/components/AppSegmentedControl';
import AppText from '@/components/AppText';
import { COMMUTING_MODES, getCommuteModeIcon } from '@/helpers/commute';
import useSettingsStore from '@/stores/settings';

const CommutingModeSegmentedControl = ({ style }: { style?: StyleProp<ViewStyle> }) => {
  const { t } = useTranslation();
  const commutingMode = useSettingsStore((state) => state.commutingMode);

  return (
    <AppSegmentedControl
      activeTabColor={tw.prefixMatch('dark') ? tw.color('zinc-900') : tw.color('white')}
      style={[tw`w-full bg-gray-200 dark:bg-zinc-800`, style]}
      tabs={COMMUTING_MODES.map((mode) => (
        <View
          key={`commuting-mode-${mode}`}
          style={tw`flex shrink grow basis-0 flex-col items-center gap-1`}>
          <AppIcon
            color={tw.prefixMatch('dark') ? tw.color('gray-200') : tw.color('gray-700')}
            icon={getCommuteModeIcon(mode)}
            size={20}
          />
          <AppText
            numberOfLines={1}
            style={tw`text-center text-base font-normal text-slate-500 dark:text-neutral-500`}>
            {t(`introduction.services.commute.byCommutingMode.${mode}.label`)}
          </AppText>
        </View>
      ))}
      value={COMMUTING_MODES.findIndex((mode) => mode === commutingMode)}
      onChange={(index) => useSettingsStore.setState({ commutingMode: COMMUTING_MODES[index] })}
    />
  );
};

export default CommutingModeSegmentedControl;
