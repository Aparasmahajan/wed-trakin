import { router } from 'expo-router';
import { View } from 'react-native';
import { LoadingScreen, useToast } from '../../../components/motion';
import { Button, Card, Empty, ErrorNote, Row, Screen, SectionBadge, T } from '../../../components/ui';
import { fmtDate, useMe } from '../../../lib/hooks';
import { useRestore, useTrash } from '../../../lib/query';
import { space } from '../../../lib/theme';

const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

/** Archived sections and the 30-day trash, with restore buttons for those allowed. */
export default function Trash() {
  const { wid } = useMe();
  const q = useTrash(wid);
  const restore = useRestore(wid);
  const toast = useToast();
  if (q.isLoading) return <LoadingScreen />;
  if (q.error || !q.data) return <Screen><ErrorNote error={q.error} onRetry={q.refetch} /></Screen>;
  const t = q.data;

  const doRestore = (kind: 'entries' | 'sections' | 'archived', id: string, name: string, then?: () => void) =>
    restore.mutate(
      { kind, id },
      {
        onSuccess: () => {
          toast(`${name} is back`);
          then?.();
        },
        onError: (e) => toast(e.message, 'error'),
      },
    );

  const nothing = !t.archivedSections.length && !t.deletedSections.length && !t.deletedEntries.length;
  return (
    <Screen>
      {nothing ? <Empty icon="delete-empty-outline" title="Nothing here" body={`Archived sections and anything deleted in the last ${t.days} days show up here.`} /> : null}

      {t.archivedSections.length ? (
        <View style={{ gap: space.sm }}>
          <T v="heading">Archived sections</T>
          <T v="small" soft>
            Hidden from everyone's lists, nothing deleted.{t.archivedSections.some((s) => !s.canRestore) ? ' Only the owner can bring them back.' : ''}
          </T>
          {t.archivedSections.map((s) => (
            <Card key={s.id}>
              <Row>
                <SectionBadge icon={s.icon} color={s.color} size={36} />
                <T v="label" style={{ flex: 1 }}>
                  {s.name}
                </T>
                <Button title="Open" small kind="ghost" onPress={() => router.push(`/w/${wid}/section/${s.id}`)} />
                {s.canRestore ? <Button title="Restore" small kind="secondary" icon="restore" onPress={() => doRestore('archived', s.id, s.name)} /> : null}
              </Row>
            </Card>
          ))}
        </View>
      ) : null}

      {t.deletedSections.length ? (
        <View style={{ gap: space.sm }}>
          <T v="heading">Deleted sections</T>
          {t.deletedSections.map((s) => (
            <Card key={s.id}>
              <Row>
                <SectionBadge icon={s.icon} color={s.color} size={36} />
                <View style={{ flex: 1 }}>
                  <T v="label">{s.name}</T>
                  <T v="small" soft>
                    Deleted {fmtDate(s.deletedAt)}
                    {s.deletedByName ? ` by ${s.deletedByName}` : ''} · gone in {daysLeft(s.purgeAt)} days
                  </T>
                </View>
                <Button title="Restore" small kind="secondary" icon="restore" onPress={() => doRestore('sections', s.id, s.name)} />
              </Row>
            </Card>
          ))}
        </View>
      ) : null}

      {t.deletedEntries.length ? (
        <View style={{ gap: space.sm }}>
          <T v="heading">Deleted entries</T>
          {t.deletedEntries.map((e) => (
            <Card key={e.id}>
              <Row>
                <View style={{ flex: 1 }}>
                  <T v="label">{e.title}</T>
                  <T v="small" soft>
                    {e.sectionName} · deleted {fmtDate(e.deletedAt)}
                    {e.deletedByName ? ` by ${e.deletedByName}` : ''} · gone in {daysLeft(e.purgeAt)} days
                  </T>
                </View>
                <Button title="Restore" small kind="secondary" icon="restore" onPress={() => doRestore('entries', e.id, e.title, () => router.push(`/w/${wid}/entry/${e.id}`))} />
              </Row>
            </Card>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
