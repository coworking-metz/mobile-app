import dayjs from 'dayjs';
import React, { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import tw from 'twrnc';
import AppIcon from '@/components/AppIcon';
import AppText from '@/components/AppText';
import { GOOGLE_BLUE, GOOGLE_BLUE_ACCURACY, theme } from '@/helpers/colors';

// Phone emits a lot while in use, then gets locked once and keeps emitting, only less:
// location and Bluetooth stay on in the background.
// Paced on a resting heart rate (60 bpm): one wave per beat when unlocked, one every 2 beats when locked.
const BEAT_MS = 1_000;
const WAVE_COUNT = 4;
// Emission range centered on the phone, as wide as the card is tall.
const RANGE_POSITION = { left: '26%', top: '2%', width: '48%', aspectRatio: 1 } as const;
const WAVE_MS = WAVE_COUNT * BEAT_MS;
const TIMELINE_MS = 5 * BEAT_MS;
// Fractions of the timeline: side button pressed, then the lock screen fades in and stays.
const PRESS = [0.36, 0.4, 0.44] as const;
const LOCK = [0.4, 0.52] as const;
// Then a notification lands on the lock screen and stays.
const NOTIFY = [0.68, 0.8] as const;
// Classic iPhone home screen colors: Messages, Calendar, Photos, Camera,
// YouTube, Maps, Weather, Notes, Clock, Settings, App Store, Calculator,
// Contacts, Coworking (ours).
const APP_ICONS = [
  '#5AD427',
  '#F5F5F5',
  '#FFCC00',
  '#8E8E93',
  '#E52D27',
  '#5AC8FA',
  '#1D62F0',
  '#FFD60A',
  '#FFFFFF',
  '#636366',
  '#1E90FF',
  '#FF9500',
  '#A2845E',
  theme.meatBrown,
];
// Phone, Mail, Safari, Music.
const DOCK_ICONS = ['#4CD964', '#1D9BF6', '#34AADC', '#FF9500'];

const locked = (value: number) => {
  'worklet';
  return interpolate(value, LOCK, [0, 1], 'clamp');
};

const Wave = ({
  wave,
  timeline,
  index,
}: {
  wave: SharedValue<number>;
  timeline: SharedValue<number>;
  index: number;
}) => {
  const waveStyle = useAnimatedStyle(() => {
    const t = (wave.value + index / WAVE_COUNT) % 1;
    // Locked: one wave in two keeps going, fainter.
    const strength =
      index % 2 === 0
        ? interpolate(locked(timeline.value), [0, 1], [1, 0.9])
        : 1 - locked(timeline.value);
    return {
      // Same halo as the user's dot in GateApproachAnimation, with a quad ease-out.
      opacity: interpolate(t, [0, 1], [0.35, 0]) * strength,
      transform: [{ scale: interpolate(1 - (1 - t) ** 2, [0, 1], [0.3, 1]) }],
    };
  });
  return (
    <Animated.View
      style={[
        tw`absolute rounded-full`,
        RANGE_POSITION,
        { backgroundColor: GOOGLE_BLUE },
        waveStyle,
      ]}
    />
  );
};

const COLUMNS = 4;

const AppRow = ({ icons, style }: { icons: string[]; style?: StyleProp<ViewStyle> }) => (
  <View style={[tw`flex-row justify-between`, style]}>
    {icons.map((color, index) => (
      <View
        key={index}
        style={[tw`aspect-square w-1/5 rounded-[3px]`, { backgroundColor: color }]}
      />
    ))}
  </View>
);

// Explicit rows: Yoga drops the height of aspect-ratio items in a flex-wrap container.
const AppGrid = ({ icons }: { icons: string[] }) => (
  <View style={tw`gap-1`}>
    {Array.from({ length: Math.ceil(icons.length / COLUMNS) }, (_, row) => (
      <AppRow
        // Incomplete last row stays left-aligned, like on a real home screen.
        icons={[
          ...icons.slice(row * COLUMNS, (row + 1) * COLUMNS),
          ...Array(COLUMNS).fill('transparent'),
        ].slice(0, COLUMNS)}
        key={row}
      />
    ))}
  </View>
);

const BackgroundLocationAnimation = ({
  style,
  accessibilityLabel,
  withNotification = false,
}: {
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  withNotification?: boolean;
}) => {
  const reducedMotion = useReducedMotion();
  const [now, setNow] = useState(() => dayjs());

  const timeline = useSharedValue(reducedMotion ? 1 : 0);
  const wave = useSharedValue(reducedMotion ? 0.5 : 0);

  useEffect(() => {
    const interval = setInterval(() => setNow(dayjs()), 15_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      timeline.value = 1;
      wave.value = 0.5;
      return;
    }
    timeline.value = withTiming(1, { duration: TIMELINE_MS, easing: Easing.linear });
    wave.value = withRepeat(withTiming(1, { duration: WAVE_MS, easing: Easing.linear }), -1);
  }, [reducedMotion]);

  const lockScreenStyle = useAnimatedStyle(() => ({ opacity: locked(timeline.value) }));
  const notificationStyle = useAnimatedStyle(() => ({
    opacity: interpolate(timeline.value, NOTIFY, [0, 1], 'clamp'),
    transform: [{ translateY: interpolate(timeline.value, NOTIFY, [-6, 0], 'clamp') }],
  }));
  // Lock screen shows the time large instead.
  const statusTimeStyle = useAnimatedStyle(() => ({ opacity: 1 - locked(timeline.value) }));
  // Tiny jolt of the whole phone under the press.
  const phoneStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(timeline.value, PRESS, [0, -0.75, 0], 'clamp') }],
  }));
  const buttonStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(timeline.value, PRESS, [0, -1.5, 0], 'clamp') }],
  }));

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="image"
      style={[tw`relative w-full overflow-hidden rounded-2xl`, { aspectRatio: 2 }, style]}>
      <View
        style={[
          tw`absolute rounded-full opacity-40`,
          { backgroundColor: GOOGLE_BLUE_ACCURACY },
          RANGE_POSITION,
        ]}
      />
      {Array.from({ length: WAVE_COUNT }, (_, index) => (
        <Wave index={index} key={index} timeline={timeline} wave={wave} />
      ))}

      <Animated.View style={[tw`absolute left-[39%] top-[6%] h-[88%] w-[22%]`, phoneStyle]}>
        <Animated.View
          style={[tw`absolute -right-1 top-[24%] h-[14%] w-1 rounded-r bg-zinc-600`, buttonStyle]}
        />
        <View style={tw`flex-1 rounded-2xl border-2 border-zinc-700 bg-zinc-900 p-0.5 shadow-md`}>
          <View style={tw`flex-1 overflow-hidden rounded-xl bg-black`}>
            {/* Home screen */}
            <View style={tw`flex-1 justify-between px-1.5 pb-1 pt-4`}>
              <AppGrid icons={APP_ICONS} />
              <AppRow icons={DOCK_ICONS} style={tw`rounded-sm bg-white/15 p-0.5`} />
            </View>

            {/* Lock screen: screen off, the lock, the time and a notification. */}
            <Animated.View
              style={[tw`absolute inset-0 items-center bg-black px-1 pt-6`, lockScreenStyle]}>
              <AppIcon color="white" icon="lock" size={12} />
              <AppText
                style={[
                  tw`text-xl font-semibold leading-6 text-white`,
                  { fontVariant: ['tabular-nums'] },
                ]}>
                {now.format('HH:mm')}
              </AppText>
              {withNotification && (
                <Animated.View
                  style={[
                    tw`mt-2 w-[90%] flex-row items-center gap-0.5 rounded bg-white/15 p-0.5`,
                    notificationStyle,
                  ]}>
                  <View style={[tw`size-2.5 rounded-sm`, { backgroundColor: theme.meatBrown }]} />
                  <View style={tw`flex-1 gap-0.5`}>
                    <View style={tw`h-0.5 w-2/5 rounded-full bg-white/80`} />
                    <View style={tw`h-0.5 w-3/4 rounded-full bg-white/40`} />
                  </View>
                </Animated.View>
              )}
            </Animated.View>

            {/* Status bar: location and Bluetooth stay on, locked or not. */}
            <View style={tw`absolute inset-x-1.5 top-1 flex-row items-center justify-between`}>
              <Animated.View style={statusTimeStyle}>
                <AppText
                  style={[
                    tw`text-[6px] font-semibold text-white`,
                    { fontVariant: ['tabular-nums'] },
                  ]}>
                  {now.format('HH:mm')}
                </AppText>
              </Animated.View>
              <View style={tw`flex-row items-center gap-0.5`}>
                <AppIcon color="white" icon="navigation-variant" size={7} />
                <AppIcon color="white" icon="bluetooth" size={7} />
              </View>
            </View>
          </View>
        </View>
      </Animated.View>
    </View>
  );
};

export default BackgroundLocationAnimation;
