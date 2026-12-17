import { isLiquidGlassSupported, LiquidGlassView } from '@callstack/liquid-glass';
import React from 'react';
import { ColorValue, StyleProp, ViewStyle, type ViewInstance } from 'react-native';
import tw from 'twrnc';
import AppBlurView from '@/components/AppBlurView';

const AppGlassView = ({
  children,
  radius = 5,
  style,
  interactive = false,
  effect,
  tintColor,
  colorScheme,
  blurTarget,
}: {
  children: React.ReactNode;
  radius?: number;
  interactive?: boolean;
  effect?: 'clear' | 'regular';
  tintColor?: ColorValue;
  style?: StyleProp<ViewStyle>;
  colorScheme?: 'light' | 'dark';
  blurTarget?: React.RefObject<ViewInstance | null>;
}) => {
  if (isLiquidGlassSupported) {
    return (
      <LiquidGlassView
        colorScheme={colorScheme}
        effect={effect}
        interactive={interactive}
        style={style}
        tintColor={tintColor}>
        {children}
      </LiquidGlassView>
    );
  }

  return (
    <AppBlurView
      blurTarget={blurTarget}
      radius={radius}
      style={style}
      type={colorScheme ?? (tw.prefixMatch('dark') ? 'dark' : 'light')}>
      {children}
    </AppBlurView>
  );
};

export default AppGlassView;
