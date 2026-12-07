import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import { Hind_400Regular, Hind_500Medium, Hind_600SemiBold } from '@expo-google-fonts/hind';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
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

/** The last data seen is kept on the phone, so the app opens and reads offline. Cleared on logout. */
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'shaadi.cache', throttleTime: 2000 });
const persistOptions = {
  persister,
  maxAge: 7 * 24 * 3600_000,
  buster: 'v1',
  dehydrateOptions: { shouldDehydrateQuery: (q: { state: { status: string } }) => q.state.status === 'success' },
};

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
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <AuthProvider>
          <ToastProvider>
            <CelebrateProvider>
              <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
              <Navigator />
            </CelebrateProvider>
          </ToastProvider>
        </AuthProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
