import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline, useOutbox } from '../lib/offline';
import { useColors } from '../lib/theme';
import { Icon, T } from './ui';

/** A small pill under the header: offline, syncing, or changes that need a look. Tap → outbox. */
export function OfflineBanner({ wid }: { wid: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const outbox = useOutbox().filter((i) => i.weddingId === wid);
  const review = outbox.filter((i) => i.status === 'review').length;
  const waiting = outbox.length - review;
  if (online && !outbox.length) return null;

  const n = (k: number) => `${k} change${k === 1 ? '' : 's'}`;
  const [icon, color, text] = review
    ? (['alert-circle-outline', c.sindoor, `${n(review)} need${review === 1 ? 's' : ''} a look`] as const)
    : !online
      ? (['cloud-off-outline', c.ink, waiting ? `Offline — ${n(waiting)} will sync` : "Offline — showing what's saved on this phone"] as const)
      : (['cloud-sync-outline', c.peacock, `Syncing ${n(waiting)}…`] as const);

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 58, left: 0, right: 0, alignItems: 'center', zIndex: 50 }}>
      <Animated.View entering={FadeInUp.duration(200)} exiting={FadeOutUp.duration(200)}>
        <Pressable
          onPress={() => outbox.length && router.push(`/w/${wid}/outbox`)}
          accessibilityRole="button"
          accessibilityLabel={text}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: color, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, elevation: 3 }}
        >
          <Icon name={icon} size={16} color="#fff" />
          <T v="small" color="#fff">
            {text}
          </T>
        </Pressable>
      </Animated.View>
    </View>
  );
}
