import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import { Hind_400Regular, Hind_500Medium, Hind_600SemiBold } from '@expo-google-fonts/hind';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CelebrateProvider, LoadingScreen, ToastProvider } from '../components/motion';
import { AuthProvider, useAuth } from '../lib/auth';
import { usePush } from '../lib/push';
import { queryClient } from '../lib/query';
import { font, useColors } from '../lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Navigator() {
  const { ready, user } = useAuth();
  const c = useColors();
  usePush(!!user);
  if (!ready) return <LoadingScreen />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.paper },
        headerShadowVisible: false,
        headerTintColor: c.ink,
        headerTitleStyle: { fontFamily: font.display, fontSize: 19, color: c.ink },
        contentStyle: { backgroundColor: c.paper },
        animation: 'slide_from_right',
      }}
    >
      {/* Invite links open logged in or out */}
      <Stack.Screen name="join/[token]" options={{ title: 'Invite' }} />
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="index" options={{ title: 'Your weddings' }} />
        <Stack.Screen name="new-wedding" options={{ title: 'New wedding', presentation: 'modal' }} />
        <Stack.Screen name="w/[wid]" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ Fraunces_600SemiBold, Hind_400Regular, Hind_500Medium, Hind_600SemiBold });
  const scheme = useColorScheme();
  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <CelebrateProvider>
              <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
              <Navigator />
            </CelebrateProvider>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
