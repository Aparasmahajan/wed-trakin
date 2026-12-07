import { useState } from 'react';
import { View } from 'react-native';
import { fmtDate } from '../lib/hooks';
import { useEntryHistory } from '../lib/query';
import { space, useColors } from '../lib/theme';
import { Button, Card, ErrorNote, Icon, Row, T } from './ui';

const ICON: Record<string, string> = { create: 'plus-circle-outline', update: 'pencil-outline', delete: 'delete-outline', restore: 'restore', approve: 'check-circle-outline', reject: 'close-circle-outline' };

/** "History" on the entry screen: loads when opened. Shows only what this person may see. */
export function EntryHistory({ wid, entryId }: { wid: string; entryId: string }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const q = useEntryHistory(wid, entryId, open);
  if (!open) return <Button title="Show history" kind="ghost" icon="history" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: space.sm }}>
      <T v="heading">History</T>
      {q.error ? <ErrorNote error={q.error} onRetry={q.refetch} /> : null}
      {q.isLoading ? <T soft>Loading…</T> : null}
      {q.data?.map((h) => (
        <Card key={h.id} style={{ gap: 6, paddingVertical: 12 }}>
          <Row gap={8} style={{ alignItems: 'flex-start' }}>
            <Icon name={h.entity === 'payment' ? 'cash' : h.entity === 'attachment' ? 'paperclip' : (ICON[h.action] ?? 'circle-small')} size={18} color={c.inkSoft} />
            <View style={{ flex: 1, gap: 4 }}>
              <T>{h.summary}</T>
              {h.changes?.map((ch) => (
                <T key={ch.field} v="small">
                  <T v="small" soft>
                    {ch.label}:{' '}
                  </T>
                  <T v="small" style={{ textDecorationLine: 'line-through' }} soft>
                    {ch.from}
                  </T>
                  {'  →  '}
                  {ch.to}
                </T>
              ))}
              <T v="small" soft>
                {fmtDate(h.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
              </T>
            </View>
          </Row>
        </Card>
      ))}
    </View>
  );
}
