import { Stack } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';

export default function AnalyticsLayout() {
  const reduceMotion = useReducedMotion();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        ...(reduceMotion && {
          animation: 'fade',
        }),
      }}
    />
  );
}
