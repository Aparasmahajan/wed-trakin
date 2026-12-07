import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { EntryForm } from '../../../components/EntryForm';
import { LoadingScreen, useCelebrate, useToast } from '../../../components/motion';
import { Card, Empty, Row, Screen, SectionBadge, T } from '../../../components/ui';
import { post } from '../../../lib/api';
import { todayISO, useMe } from '../../../lib/hooks';
import { useCreateEntry, useFunctions, useMembers, useSection, useSections } from '../../../lib/query';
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
  const create = useCreateEntry(wid, sid);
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
            const e = await create.mutateAsync(entry);
            if (payNow) {
              const r = await post<{ pending: boolean; status: string }>(`/weddings/${wid}/entries/${e.id}/payments`, { amount: payNow.amount, mode: payNow.mode, paidOn: todayISO() });
              await queryClient.invalidateQueries({ queryKey: ['w', wid] });
              if (r.pending) toast('Saved — the payment is waiting for approval');
              else {
                celebrate();
                toast(`${e.title} — paid in full 🌼`);
              }
            } else toast(`Added "${e.title}"`);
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
