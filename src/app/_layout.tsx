import * as Sentry from '@sentry/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { PostHogProvider } from 'posthog-react-native';
import { useLayoutEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import tw, { useDeviceContext } from 'twrnc';
import { OnPremiseProvider } from '@/components/OnPremise/OnPremiseContext';
import ToastMessages from '@/components/ToastMessages';
import { AuthProvider } from '@/context/auth';
import { BeaconDisclosureProvider } from '@/context/beacon-disclosure';
import { ContactProvider } from '@/context/contact';
import { I18nProvider } from '@/context/i18n';
import { NewDeviceProvider } from '@/context/new-device';
import { NoticesProvider } from '@/context/notices';
import { OnboardingProvider } from '@/context/onboarding';
import { PermissionsProvider } from '@/context/permissions';
import { PresenceProvider } from '@/context/presence';
import { PushNotificationsProvider } from '@/context/push-notifications';
import { ReviewProvider } from '@/context/review';
import { SocialsProvider } from '@/context/socials';
import { ThemeProvider } from '@/context/theme';
import { UnlockGateOptionsProvider } from '@/context/unlock-gate-duration';
import { UpcomingEventsProvider } from '@/context/upcoming-events';
import { IS_DEV } from '@/services/environment';
import { HTTP } from '@/services/http';
import createHttpInterceptors from '@/services/interceptors';
import { QUERY_CLIENT_CONFIG } from '@/services/query';
import { AppThemeBackground } from '@/services/theme';
import useSettingsStore from '@/stores/settings';
import '@/i18n';

const POSTHOG_API_KEY = process.env.EXPO_PUBLIC_POSTHOG_API_KEY;

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient(QUERY_CLIENT_CONFIG);

const RootLayout = () => {
  useDeviceContext(tw);
  const reduceMotion = useReducedMotion();
  const colorScheme = useColorScheme();
  const withVerticalStatusBar = useSettingsStore((state) => state.withVerticalStatusBar);

  useLayoutEffect(() => {
    createHttpInterceptors(HTTP);
  }, []);

  return (
    <GestureHandlerRootView style={tw`h-screen w-screen flex-1 bg-gray-100 dark:bg-black`}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <PostHogProvider
            // expo-router vendors react-navigation, so PostHog can't read its state; screens are tracked in auth.tsx
            apiKey={POSTHOG_API_KEY}
            autocapture={{ captureScreens: false }}
            options={{
              disabled: IS_DEV,
              host: 'https://eu.i.posthog.com',
              // Enable session recording. Requires enabling in your project settings as well.
              // Default is false.
              enableSessionReplay: true,
              sessionReplayConfig: {
                // Whether text and text input fields are masked. Default is true.
                // Password inputs are always masked regardless
                maskAllTextInputs: false,
                // Whether images are masked. Default is true.
                maskAllImages: false,
                // Enable masking of all sandboxed system views like UIImagePickerController, PHPickerViewController and CNContactPickerViewController. Default is true.
                // iOS only
                maskAllSandboxedViews: true,
                // Capture logs automatically. Default is true.
                // Android only (Native Logcat only)
                captureLog: true,
                // Whether network requests are captured in recordings. Default is true
                // Only metric-like data like speed, size, and response code are captured.
                // No data is captured from the request or response body.
                // iOS only
                captureNetworkTelemetry: true,
                // Deboucer delay used to reduce the number of snapshots captured and reduce performance impact. Default is 1000ms
                // Ps: it was 500ms (0.5s) by default until version 3.3.7
                androidDebouncerDelayMs: 1000,
                // Deboucer delay used to reduce the number of snapshots captured and reduce performance impact. Default is 1000ms
                iOSdebouncerDelayMs: 1000,
              },
            }}>
            <I18nProvider>
              <QueryClientProvider client={queryClient}>
                <AuthProvider>
                  <NoticesProvider>
                    <ContactProvider>
                      <PermissionsProvider>
                        <PushNotificationsProvider>
                          <ReviewProvider>
                            <ThemeProvider>
                              <OnPremiseProvider>
                                <SocialsProvider>
                                  <NewDeviceProvider>
                                    <PresenceProvider>
                                      <UpcomingEventsProvider>
                                        <BeaconDisclosureProvider>
                                          <UnlockGateOptionsProvider>
                                            <OnboardingProvider>
                                              <NavigationThemeProvider
                                                value={
                                                  colorScheme === 'dark' ? DarkTheme : DefaultTheme
                                                }>
                                                <Stack
                                                  screenOptions={{
                                                    headerShown: false,
                                                    contentStyle: {
                                                      backgroundColor: 'transparent',
                                                    },
                                                    navigationBarTranslucent: true,
                                                    ...(reduceMotion && {
                                                      animation: 'fade',
                                                    }),
                                                  }}>
                                                  <Stack.Screen
                                                    name="index"
                                                    options={{
                                                      animationTypeForReplace: 'pop',
                                                      animation: 'fade',
                                                      contentStyle: {
                                                        backgroundColor: 'transparent',
                                                      },
                                                    }}
                                                  />
                                                  <Stack.Screen
                                                    name="[...missing]"
                                                    options={{
                                                      headerShown: false,
                                                    }}
                                                  />

                                                  <Stack.Screen
                                                    name="(public)/introduction"
                                                    options={{
                                                      headerShown: false,
                                                      animation: reduceMotion
                                                        ? 'fade_from_bottom'
                                                        : 'slide_from_bottom',
                                                    }}
                                                  />

                                                  <Stack.Screen
                                                    name="(public)/home"
                                                    options={{
                                                      headerShown: false,
                                                      animationTypeForReplace: 'pop',
                                                    }}
                                                  />

                                                  <Stack.Screen
                                                    name="(public)/on-premise"
                                                    options={{
                                                      headerShown: false,
                                                    }}
                                                  />
                                                  <Stack.Screen
                                                    name="(public)/attendance"
                                                    options={{
                                                      headerShown: false,
                                                    }}
                                                  />

                                                  <Stack.Screen
                                                    name="(public)/analytics"
                                                    options={{
                                                      headerShown: false,
                                                    }}
                                                  />

                                                  <Stack.Screen
                                                    name="(public)/events"
                                                    options={{
                                                      headerShown: false,
                                                    }}
                                                  />

                                                  <Stack.Screen
                                                    name="(public)/messages"
                                                    options={{
                                                      headerShown: false,
                                                    }}
                                                  />

                                                  <Stack.Screen
                                                    name="(public)/chat"
                                                    options={{
                                                      headerShown: false,
                                                      animation: reduceMotion
                                                        ? 'fade_from_bottom'
                                                        : 'slide_from_bottom',
                                                    }}
                                                  />
                                                </Stack>
                                              </NavigationThemeProvider>
                                            </OnboardingProvider>
                                          </UnlockGateOptionsProvider>
                                        </BeaconDisclosureProvider>
                                      </UpcomingEventsProvider>
                                    </PresenceProvider>
                                  </NewDeviceProvider>
                                </SocialsProvider>
                              </OnPremiseProvider>
                            </ThemeProvider>
                          </ReviewProvider>
                        </PushNotificationsProvider>
                      </PermissionsProvider>
                    </ContactProvider>
                  </NoticesProvider>

                  <ToastMessages />
                  <AppThemeBackground
                    dark={tw.color('black') as string}
                    light={tw.color('transparent') as string}
                  />
                  <StatusBar
                    verticalBarBehaviorIOS={withVerticalStatusBar ? 'automatic' : 'disabled'}
                  />
                </AuthProvider>
              </QueryClientProvider>
            </I18nProvider>
          </PostHogProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
};

export default Sentry.wrap(RootLayout);
