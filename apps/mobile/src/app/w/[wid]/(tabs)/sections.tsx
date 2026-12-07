import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { canCreateSection } from '@shaadi/permissions';
import { LoadingScreen } from '../../../../components/motion';
import { BudgetBar } from '../../../../components/motion';
import { Button, Card, Empty, ErrorNote, Money, Pill, Row, SectionBadge, T } from '../../../../components/ui';
import { useMe } from '../../../../lib/hooks';
import { useSections } from '../../../../lib/query';
import { sectionHex, space, useColors } from '../../../../lib/theme';

const levelText = { read: 'View only', write: 'Can edit', manage: 'Manager', none: '' } as const;

export default function Sections() {
  const c = useColors();
  const { wid, ctx, isOwnerish, isSideAdmin } = useMe();
  const q = useSections(wid);
  if (q.isLoading) return <LoadingScreen />;

  return (
    <ScrollView
      style={{ backgroundColor: c.paper }}
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120, maxWidth: 960, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.marigold} />}
    >
      {q.error ? <ErrorNote error={q.error} onRetry={q.refetch} /> : null}
      {q.data?.length === 0 ? (
        <Empty icon="view-grid-outline" title="Nothing shared with you yet" body="Once the family gives you access to a section, it shows up here." />
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {q.data?.map((s, i) => {
          const spent = s.totals.committed;
          return (
            <Animated.View key={s.id} entering={FadeInDown.delay(Math.min(i, 10) * 30).duration(200)} style={{ flexBasis: 300, flexGrow: 1 }}>
              <Card onPress={() => router.push(`/w/${wid}/section/${s.id}`)} style={{ gap: 10 }}>
                <Row>
                  <SectionBadge icon={s.icon} color={s.color} />
                  <View style={{ flex: 1 }}>
                    <T v="label">{s.name}</T>
                    <T v="small" soft>
                      {s.totals.count} {s.type === 'task' ? 'tasks' : 'entries'}
                      {!isOwnerish ? ` · ${levelText[s.access.level]}` : ''}
                    </T>
                  </View>
                  {s.isPrivate ? <Pill text="Private" color={c.inkSoft} icon="lock-outline" small /> : null}
                </Row>
                {s.type === 'expense' && spent != null ? (
                  <View style={{ gap: 6 }}>
                    <Row gap={6}>
                      <Money paise={s.totals.paid} compact color={c.mehendi} />
                      <T v="small" soft>
                        paid of
                      </T>
                      <Money paise={spent} compact />
                      {s.budget ? (
                        <T v="small" soft>
                          · budget <Money paise={s.budget} compact v="small" color={c.inkSoft} />
                        </T>
                      ) : null}
                    </Row>
                    <BudgetBar value={s.budget ? spent : (s.totals.paid ?? 0)} max={s.budget ?? (spent || null)} color={sectionHex(c, s.color)} />
                  </View>
                ) : null}
              </Card>
            </Animated.View>
          );
        })}
      </View>
      {ctx && canCreateSection(ctx) ? <Button title="Add a section" kind="secondary" icon="plus" onPress={() => router.push(`/w/${wid}/new-section`)} /> : null}
      {isOwnerish || isSideAdmin ? <Button title="Archived & deleted" kind="ghost" icon="delete-restore" onPress={() => router.push(`/w/${wid}/trash`)} /> : null}
    </ScrollView>
  );
}
