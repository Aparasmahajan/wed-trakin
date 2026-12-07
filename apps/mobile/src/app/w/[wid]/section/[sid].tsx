import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { EntryDTO } from '@shaadi/core';
import { BudgetBar, LoadingScreen, SplashCheck, useCelebrate } from '../../../../components/motion';
import { Card, Chips, Empty, ErrorNote, Fab, IconButton, Money, Row, SectionBadge, SidePill, StatusPill, T } from '../../../../components/ui';
import { fmtDate, useWid } from '../../../../lib/hooks';
import { useEntries, useFunctions, useSection, useUpdateEntry } from '../../../../lib/query';
import { sectionHex, sideColor, space, useColors } from '../../../../lib/theme';

function TaskRow({ e, wid, fnName }: { e: EntryDTO; wid: string; fnName?: string }) {
  const c = useColors();
  const update = useUpdateEntry(wid, e.id);
  const celebrate = useCelebrate();
  const done = e.status === 'done';
  return (
    <Card onPress={() => router.push(`/w/${wid}/entry/${e.id}`)} style={{ paddingVertical: 12 }}>
      <Row>
        <SplashCheck
          checked={done}
          disabled={!e.canEdit}
          onToggle={() => {
            update.mutate({ version: e.version, status: done ? 'todo' : 'done' });
            if (!done) celebrate();
          }}
        />
        <View style={{ flex: 1 }}>
          <T style={done ? { textDecorationLine: 'line-through', color: c.inkSoft } : undefined}>{e.title}</T>
          {fnName || e.dueDate ? (
            <T v="small" soft>
              {[fnName, e.dueDate ? `due ${fmtDate(e.dueDate)}` : null].filter(Boolean).join(' · ')}
            </T>
          ) : null}
        </View>
      </Row>
    </Card>
  );
}

function ExpenseRow({ e, wid, fnName }: { e: EntryDTO; wid: string; fnName?: string }) {
  const c = useColors();
  const amount = e.finalAmount ?? e.estimated;
  return (
    <Card onPress={() => router.push(`/w/${wid}/entry/${e.id}`)} accent={e.side ? c[sideColor[e.side]] : undefined} style={{ gap: 6 }}>
      <Row>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="label">{e.title ?? 'Untitled'}</T>
          <T v="small" soft>
            {[fnName, e.dueDate && e.status !== 'paid' ? `due ${fmtDate(e.dueDate)}` : null].filter(Boolean).join(' · ') || ' '}
          </T>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          {amount !== undefined ? <Money paise={amount} /> : null}
          {e.status ? <StatusPill status={e.status} /> : null}
        </View>
      </Row>
      {e.paid !== undefined && e.finalAmount ? <BudgetBar value={e.paid} max={e.finalAmount} color={c.mehendi} height={5} /> : null}
    </Card>
  );
}

function ListRow({ e, wid }: { e: EntryDTO; wid: string }) {
  const extras = Object.values(e.data).filter((v) => typeof v === 'string' || typeof v === 'number').slice(0, 2).join(' · ');
  return (
    <Card onPress={() => router.push(`/w/${wid}/entry/${e.id}`)}>
      <Row>
        <View style={{ flex: 1 }}>
          <T v="label">{e.title}</T>
          {extras ? (
            <T v="small" soft>
              {extras}
            </T>
          ) : null}
        </View>
        {e.side ? <SidePill side={e.side} small /> : null}
      </Row>
    </Card>
  );
}

export default function SectionScreen() {
  const c = useColors();
  const wid = useWid();
  const { sid } = useLocalSearchParams<{ sid: string }>();
  const section = useSection(wid, sid);
  const [fnFilter, setFnFilter] = useState<string>('all');
  // Filtering by function needs the whole list, not just the pages seen so far
  const entries = useEntries(wid, sid, { all: fnFilter !== 'all' });
  const fns = useFunctions(wid);

  const fnName = useMemo(() => new Map(fns.data?.map((f) => [f.id, f.name])), [fns.data]);
  const usedFns = useMemo(() => {
    const ids = new Set(entries.data?.map((e) => e.functionId).filter(Boolean) as string[]);
    return fns.data?.filter((f) => ids.has(f.id)) ?? [];
  }, [entries.data, fns.data]);

  if (section.isLoading) return <LoadingScreen />;
  if (section.error || !section.data) return <ErrorNote error={section.error} onRetry={section.refetch} />;
  const s = section.data;
  const canWrite = s.access.level === 'write' || s.access.level === 'manage';
  const data = (entries.data ?? []).filter((e) => fnFilter === 'all' || e.functionId === fnFilter);
  const showMoney = s.type === 'expense' && s.totals.committed != null;

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.paper }}>
      <Stack.Screen
        options={{
          title: s.name,
          headerRight: () => (s.access.level === 'manage' ? <IconButton icon="cog-outline" label="Section settings" onPress={() => router.push(`/w/${wid}/section-settings/${sid}`)} /> : null),
        }}
      />
      <FlatList
        data={data}
        keyExtractor={(e) => e.id}
        onEndReached={entries.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={entries.isFetchingNextPage ? <ActivityIndicator color={c.marigold} style={{ padding: space.md }} /> : undefined}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={entries.isRefetching} onRefresh={() => { entries.refetch(); section.refetch(); }} tintColor={c.marigold} />}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.sm }}>
            <Row>
              <SectionBadge icon={s.icon} color={s.color} size={48} />
              <View style={{ flex: 1 }}>
                {showMoney ? (
                  <>
                    <Row gap={6}>
                      <Money paise={s.totals.paid} v="heading" color={c.mehendi} />
                      <T soft>paid of</T>
                      <Money paise={s.totals.committed} v="heading" />
                    </Row>
                    {s.budget ? (
                      <T v="small" soft>
                        Budget <Money paise={s.budget} v="small" color={c.inkSoft} />
                      </T>
                    ) : null}
                  </>
                ) : (
                  <T soft>
                    {s.totals.count} {s.type === 'task' ? 'tasks' : 'entries'}
                  </T>
                )}
              </View>
            </Row>
            {showMoney && s.totals.committed ? <BudgetBar value={s.budget ? s.totals.committed : (s.totals.paid ?? 0)} max={s.budget ?? s.totals.committed} color={sectionHex(c, s.color)} /> : null}
            {usedFns.length > 1 ? (
              <Chips options={['all', ...usedFns.map((f) => f.id)]} value={fnFilter} onChange={setFnFilter} labels={{ all: 'All functions', ...Object.fromEntries(usedFns.map((f) => [f.id, f.name])) }} />
            ) : null}
            {s.access.level === 'read' ? (
              <T v="small" soft>
                You can view this section. Ask a manager if you need to add things.
              </T>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          entries.isLoading ? undefined : (
            <Empty icon={s.icon} title={`No ${s.type === 'task' ? 'tasks' : 'entries'} yet`} body={canWrite ? 'Tap the button below to add the first one.' : undefined} />
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 30).duration(200)} layout={LinearTransition.springify().damping(20)}>
            {s.type === 'task' ? (
              <TaskRow e={item} wid={wid} fnName={item.functionId ? fnName.get(item.functionId) : undefined} />
            ) : s.type === 'expense' ? (
              <ExpenseRow e={item} wid={wid} fnName={item.functionId ? fnName.get(item.functionId) : undefined} />
            ) : (
              <ListRow e={item} wid={wid} />
            )}
          </Animated.View>
        )}
      />
      {canWrite ? <Fab label={s.type === 'expense' ? 'Expense' : 'Add'} onPress={() => router.push({ pathname: '/w/[wid]/add-entry', params: { wid, sid } })} /> : null}
    </SafeAreaView>
  );
}
