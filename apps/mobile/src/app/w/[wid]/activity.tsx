import { Stack } from 'expo-router';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LoadingScreen } from '../../../components/motion';
import { Empty, Icon, Row, T } from '../../../components/ui';
import { useWid } from '../../../lib/hooks';
import { useActivity } from '../../../lib/query';
import { space, tint, useColors } from '../../../lib/theme';

const ICON: Record<string, string> = { entry: 'note-edit-outline', payment: 'cash', section: 'view-grid-outline', column: 'table-column', member: 'account-plus-outline', grant: 'key-outline', function: 'calendar-heart', wedding: 'flower-outline' };

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function Activity() {
  const c = useColors();
  const wid = useWid();
  const q = useActivity(wid);
  if (q.isLoading) return <LoadingScreen />;
  return (
    <>
      <Stack.Screen options={{ title: 'What changed' }} />
      <FlatList
        style={{ backgroundColor: c.paper }}
        data={q.data ?? []}
        keyExtractor={(a) => a.id}
        onEndReached={q.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={c.marigold} style={{ padding: space.md }} /> : undefined}
        contentContainerStyle={{ padding: space.lg, gap: space.md, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.marigold} />}
        ListEmptyComponent={<Empty icon="history" title="Nothing yet" />}
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 25).duration(180)}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: tint(c.peacock, 0.12), alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={ICON[item.entity] ?? 'circle-small'} size={18} color={c.peacock} />
              </View>
              <View style={{ flex: 1 }}>
                <T>{item.summary}</T>
                <T v="small" soft>
                  {ago(item.at)}
                </T>
              </View>
            </Row>
          </Animated.View>
        )}
      />
    </>
  );
}
