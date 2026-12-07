import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { post } from './api';

// Show notifications that arrive while the app is open, too
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

/**
 * Asks for permission and registers this phone for push (Android/iOS only).
 * Needs the EAS project id (app.json → extra.eas.projectId, set by `eas init`);
 * without it, or on an emulator, it quietly does nothing.
 */
export async function registerForPush() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  const projectId = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('Push notifications are off: run `eas init` to add extra.eas.projectId to app.json');
    return;
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Wedding updates', importance: Notifications.AndroidImportance.HIGH });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await post('/auth/push-token', { token, platform: Platform.OS });
}

function open(data: unknown) {
  const d = data as { weddingId?: string; entryId?: string } | undefined;
  if (!d?.weddingId) return;
  router.push(d.entryId ? `/w/${d.weddingId}/entry/${d.entryId}` : `/w/${d.weddingId}`);
}

/** Registers once logged in, and opens the right entry when a notification is tapped. */
export function usePush(loggedIn: boolean) {
  useEffect(() => {
    if (!loggedIn || Platform.OS === 'web') return;
    registerForPush().catch((e) => console.warn('Push registration failed', e));
    // Tapped while the app was closed
    Notifications.getLastNotificationResponseAsync()
      .then((r) => r && open(r.notification.request.content.data))
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    return () => sub.remove();
  }, [loggedIn]);
}
