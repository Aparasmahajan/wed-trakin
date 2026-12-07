import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import type { EntryDTO } from '@shaadi/core';
import { LoadingScreen, SplashCheck, useCelebrate, useToast } from '../../../../components/motion';
import { Button, Card, Chips, Empty, ErrorNote, Row, T } from '../../../../components/ui';
import { fmtDate, useMe } from '../../../../lib/hooks';
import { queryClient, useEntries, useFunctions, useMyTasks, useSections } from '../../../../lib/query';
import { sendOrQueue } from '../../../../lib/offline';
import { space, useColors } from '../../../../lib/theme';

function TaskItem({ t, wid, fn }: { t: EntryDTO; wid: string; fn?: string }) {
  const c = useColors();
  const celebrate = useCelebrate();
  const toast = useToast();
  // Shown at once, even offline; the server's answer takes over when it arrives
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  useEffect(() => setOptimistic(null), [t.version]);
  const done = optimistic ?? t.status === 'done';
  const overdue = !done && t.dueDate && t.dueDate < new Date().toISOString().slice(0, 10);
  return (
    <Animated.View layout={LinearTransition.springify().damping(20)}>
      <Card onPress={() => router.push(`/w/${wid}/entry/${t.id}`)} style={{ paddingVertical: 12 }}>
        <Row>
          <SplashCheck
            checked={done}
            disabled={!t.canEdit}
            onToggle={() => {
              setOptimistic(!done);
              sendOrQueue({ weddingId: wid, method: 'PATCH', path: `/weddings/${wid}/entries/${t.id}`, body: { version: t.version, status: done ? 'todo' : 'done' }, label: `${done ? 'Reopen' : 'Tick off'} “${t.title}”`, kind: 'edit', sectionId: t.sectionId, entryId: t.id })
                .then((r) => {
                  if (!r.queued) void queryClient.invalidateQueries({ queryKey: ['w', wid] });
                })
                .catch((e: Error) => {
                  setOptimistic(null);
                  toast(e.message, 'error');
                });
              if (!done) celebrate();
            }}
          />
          <View style={{ flex: 1 }}>
            <T style={done ? { textDecorationLine: 'line-through', color: c.inkSoft } : undefined}>{t.title}</T>
            <T v="small" color={overdue ? c.sindoor : c.inkSoft}>
              {[fn, t.dueDate ? (overdue ? `overdue · ${fmtDate(t.dueDate)}` : `due ${fmtDate(t.dueDate)}`) : null].filter(Boolean).join(' · ') || 'No date'}
            </T>
          </View>
        </Row>
      </Card>
    </Animated.View>
  );
}

export default function Tasks() {
  const c = useColors();
  const { wid } = useMe();
  const [view, setView] = useState<'mine' | 'all'>('mine');
  const mine = useMyTasks(wid);
  const sections = useSections(wid);
  const taskSection = sections.data?.find((s) => s.type === 'task');
  // Grouping by function needs every task, so load all pages
  const all = useEntries(wid, taskSection?.id ?? '__none__', { all: true, enabled: !!taskSection });
  const fns = useFunctions(wid);
  const fnName = useMemo(() => new Map(fns.data?.map((f) => [f.id, f.name])), [fns.data]);

  const list = view === 'mine' ? mine : all;
  const tasks = list.data ?? [];
  const open = tasks.filter((t) => t.status !== 'done');
  const done = tasks.filter((t) => t.status === 'done');

  // Group open tasks by function so ritual checklists read naturally
  const groups = useMemo(() => {
    const m = new Map<string, EntryDTO[]>();
    for (const t of open) {
      const k = t.functionId ? (fnName.get(t.functionId) ?? 'Other') : 'General';
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return [...m.entries()];
  }, [open, fnName]);

  if (list.isLoading && !list.data) return <LoadingScreen />;
  const canAdd = taskSection && (taskSection.access.level === 'write' || taskSection.access.level === 'manage');

  return (
    <ScrollView
      style={{ backgroundColor: c.paper }}
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={c.marigold} />}
    >
      {taskSection && taskSection.access.level !== 'none' ? (
        <Chips options={['mine', 'all'] as const} value={view} onChange={setView} labels={{ mine: 'For me', all: 'All tasks' }} />
      ) : null}
      {list.error && view === 'mine' ? <ErrorNote error={list.error} onRetry={list.refetch} /> : null}
      {!open.length ? (
        <Empty icon="checkbox-marked-circle-outline" title={view === 'mine' ? 'Nothing on your plate' : 'All caught up'} body={view === 'mine' ? 'Tasks assigned to you will appear here.' : undefined} />
      ) : null}
      {groups.map(([name, items], gi) => (
        <Animated.View key={name} entering={FadeInDown.delay(gi * 40).duration(200)} style={{ gap: space.sm }}>
          <T v="heading">{name}</T>
          {items.map((t) => (
            <TaskItem key={t.id} t={t} wid={wid} fn={undefined} />
          ))}
        </Animated.View>
      ))}
      {done.length ? (
        <View style={{ gap: space.sm, marginTop: space.md }}>
          <T v="label" soft>
            Done ({done.length})
          </T>
          {done.slice(0, 20).map((t) => (
            <TaskItem key={t.id} t={t} wid={wid} fn={t.functionId ? fnName.get(t.functionId) : undefined} />
          ))}
        </View>
      ) : null}
      {canAdd ? <Button title="Add a task" kind="secondary" icon="plus" onPress={() => router.push({ pathname: '/w/[wid]/add-entry', params: { wid, sid: taskSection!.id } })} /> : null}
    </ScrollView>
  );
}
