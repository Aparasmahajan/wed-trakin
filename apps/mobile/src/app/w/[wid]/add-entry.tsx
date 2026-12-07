import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { EntryForm } from '../../../components/EntryForm';
import { LoadingScreen, useCelebrate, useToast } from '../../../components/motion';
import { Card, Empty, Row, Screen, SectionBadge, T } from '../../../components/ui';
import { todayISO, useMe } from '../../../lib/hooks';
import type { EntryDTO } from '@shaadi/core';
import { newId, sendOrQueue } from '../../../lib/offline';
import { useFunctions, useMembers, useSection, useSections } from '../../../lib/query';
import { queryClient } from '../../../lib/query';
import { space } from '../../../lib/theme';

/** Without ?sid, first asks which section (only writeable expense sections). */
export default function AddEntry() {
  const params = useLocalSearchParams<{ sid?: string }>();
  const [picked, setPicked] = useState<string | undefined>(params.sid);
  const { wid, me } = useMe();
  const sections = useSections(wid);

  if (!picked) {
    const options = sections.data?.filter((s) => s.type === 'expense' && (s.access.level === 'write' || s.access.level === 'manage')) ?? [];
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Add an expense' }} />
        <T v="heading">Which section?</T>
        {sections.isLoading ? <LoadingScreen /> : null}
        {!sections.isLoading && !options.length ? <Empty title="No sections to add to" body="You don't have edit access to any expense section yet." /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          {options.map((s) => (
            <Card key={s.id} onPress={() => setPicked(s.id)} style={{ flexBasis: 160, flexGrow: 1, padding: 12 }}>
              <Row>
                <SectionBadge icon={s.icon} color={s.color} size={34} />
                <T v="label" style={{ flex: 1 }} numberOfLines={2}>
                  {s.name}
                </T>
              </Row>
            </Card>
          ))}
        </View>
      </Screen>
    );
  }
  return <AddToSection wid={wid} sid={picked} mySide={me?.side ?? 'shared'} />;
}

function AddToSection({ wid, sid, mySide }: { wid: string; sid: string; mySide: 'bride' | 'groom' | 'shared' }) {
  const section = useSection(wid, sid);
  const fns = useFunctions(wid);
  const members = useMembers(wid);
  const toast = useToast();
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState(false);

  if (section.isLoading || fns.isLoading) return <LoadingScreen />;
  if (!section.data) return null;
  const s = section.data;

  return (
    <Screen>
      <Stack.Screen options={{ title: `Add to ${s.name}` }} />
      <EntryForm
        section={s}
        functions={fns.data ?? []}
        members={(members.data ?? []).filter((m) => m.status === 'active')}
        mySide={mySide}
        submitLabel="Save"
        busy={busy}
        onSubmit={async ({ entry, payNow }) => {
          setBusy(true);
          try {
            // The id is made here so a payment saved offline can point at this entry
            const id = newId();
            const created = await sendOrQueue<EntryDTO>({ weddingId: wid, method: 'POST', path: `/weddings/${wid}/sections/${sid}/entries`, body: { ...entry, id }, label: `Add “${entry.title}” to ${s.name}`, kind: 'entry', sectionId: sid, entryId: id });
            const paid = payNow
              ? await sendOrQueue<{ pending: boolean; status: string }>({ weddingId: wid, method: 'POST', path: `/weddings/${wid}/entries/${id}/payments`, body: { amount: payNow.amount, mode: payNow.mode, paidOn: todayISO() }, label: `Payment on “${entry.title}”`, kind: 'payment', sectionId: sid, entryId: id })
              : null;
            await queryClient.invalidateQueries({ queryKey: ['w', wid] });
            if (created.queued || paid?.queued) toast("Saved on this phone — it will sync when you're back online");
            else if (paid && !paid.queued && paid.result.pending) toast('Saved — the payment is waiting for approval');
            else if (paid) {
              celebrate();
              toast(`${entry.title} — paid in full 🌼`);
            } else toast(`Added "${entry.title}"`);
            router.back();
          } catch (err) {
            toast((err as Error).message, 'error');
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
