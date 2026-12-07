import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LoadingScreen } from '../../../../components/motion';
import { Button, Card, Empty, ErrorNote, Icon, Money, Row, SidePill, T } from '../../../../components/ui';
import { daysUntil, fmtDate, useMe } from '../../../../lib/hooks';
import { useFunctions } from '../../../../lib/query';
import { space, useColors } from '../../../../lib/theme';

/** The wedding as a timeline of functions — a vertical thread with a bead per ritual. */
export default function Functions() {
  const c = useColors();
  const { wid, isOwnerish } = useMe();
  const q = useFunctions(wid);
  if (q.isLoading) return <LoadingScreen />;

  return (
    <ScrollView
      style={{ backgroundColor: c.paper }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 120, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.marigold} />}
    >
      {q.error ? <ErrorNote error={q.error} onRetry={q.refetch} /> : null}
      {q.data?.length === 0 ? <Empty icon="calendar-heart" title="No functions yet" body="Add Haldi, Mehendi, Sangeet — whatever your family celebrates." /> : null}
      {q.data?.map((f, i) => {
        const days = f.startsAt ? daysUntil(f.startsAt.slice(0, 10)) : null;
        const past = days != null && days < 0;
        const last = i === q.data!.length - 1;
        return (
          <Animated.View key={f.id} entering={FadeInDown.delay(Math.min(i, 10) * 35).duration(200)} style={{ flexDirection: 'row', gap: space.md }}>
            {/* thread + bead */}
            <View style={{ width: 22, alignItems: 'center' }}>
              <View style={{ width: 2, height: 22, backgroundColor: i === 0 ? 'transparent' : c.line }} />
              <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: past ? c.mehendi : c.marigold, backgroundColor: past ? c.mehendi : c.card }} />
              <View style={{ width: 2, flex: 1, backgroundColor: last ? 'transparent' : c.line }} />
            </View>
            <View style={{ flex: 1, paddingVertical: 8 }}>
              <Card onPress={isOwnerish ? () => router.push({ pathname: '/w/[wid]/function-edit', params: { wid, fid: f.id } }) : undefined} style={{ gap: 6, opacity: past ? 0.7 : 1 }}>
                <Row>
                  <T v="heading" style={{ flex: 1 }}>
                    {f.name}
                  </T>
                  <SidePill side={f.hostSide} small />
                </Row>
                {f.startsAt ? (
                  <Row gap={6}>
                    <Icon name="clock-outline" size={16} color={c.inkSoft} />
                    <T v="small" soft>
                      {fmtDate(f.startsAt, { weekday: 'short', day: 'numeric', month: 'short' })}, {new Date(f.startsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                      {days != null && days >= 0 ? ` · ${days === 0 ? 'today' : `in ${days} days`}` : ''}
                    </T>
                  </Row>
                ) : (
                  <T v="small" soft>
                    Date not set
                  </T>
                )}
                {f.venue ? (
                  <Row gap={6}>
                    <Icon name="map-marker-outline" size={16} color={c.inkSoft} />
                    <T v="small" soft>
                      {f.venue}
                    </T>
                  </Row>
                ) : null}
                {f.budget != null ? (
                  <T v="small" soft>
                    Budget <Money paise={f.budget} v="small" color={c.inkSoft} />
                  </T>
                ) : null}
              </Card>
            </View>
          </Animated.View>
        );
      })}
      {isOwnerish ? <Button title="Add a function" kind="secondary" icon="plus" style={{ marginTop: space.lg }} onPress={() => router.push({ pathname: '/w/[wid]/function-edit', params: { wid } })} /> : null}
    </ScrollView>
  );
}
