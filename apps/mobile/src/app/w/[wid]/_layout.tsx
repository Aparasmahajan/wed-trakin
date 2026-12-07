import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { OfflineBanner } from '../../../components/OfflineBanner';
import { WeddingIdContext } from '../../../lib/hooks';
import { font, useColors } from '../../../lib/theme';

export default function WeddingStack() {
  const c = useColors();
  const { wid } = useLocalSearchParams<{ wid: string }>();
  return (
    <WeddingIdContext.Provider value={wid ?? null}>
    <View style={{ flex: 1 }}>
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
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="add-entry" options={{ presentation: 'modal', title: 'Add' }} />
      <Stack.Screen name="new-section" options={{ presentation: 'modal', title: 'New section' }} />
      <Stack.Screen name="invite" options={{ presentation: 'modal', title: 'Invite someone' }} />
      <Stack.Screen name="function-edit" options={{ presentation: 'modal', title: 'Function' }} />
      <Stack.Screen name="pay" options={{ presentation: 'modal', title: 'Record payment' }} />
      <Stack.Screen name="trash" options={{ title: 'Archived & deleted' }} />
      <Stack.Screen name="outbox" options={{ title: 'Waiting to sync' }} />
    </Stack>
    {wid ? <OfflineBanner wid={wid} /> : null}
    </View>
    </WeddingIdContext.Provider>
  );
}
