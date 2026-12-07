import { router } from 'expo-router';
import { View } from 'react-native';
import { Button, Card, Empty, Pill, Row, Screen, T } from '../../../components/ui';
import { fmtDate, useMe } from '../../../lib/hooks';
import { discard, flush, retry, useOnline, useOutbox } from '../../../lib/offline';
import { space, useColors } from '../../../lib/theme';

/** Changes saved on this phone that haven't reached the server, and those it refused. */
export default function Outbox() {
  const c = useColors();
  const { wid } = useMe();
  const online = useOnline();
  const items = useOutbox().filter((i) => i.weddingId === wid);
  if (!items.length) return <Screen><Empty icon="cloud-check-outline" title="All synced" body="Everything you saved has reached the server." /></Screen>;
  return (
    <Screen>
      <T soft>
        {online ? 'These are being sent now, oldest first.' : "You're offline. These are saved on this phone and will be sent, oldest first, when you're back online."}
      </T>
      <View style={{ gap: space.sm }}>
        {items.map((i) => (
          <Card key={i.id} accent={i.status === 'review' ? c.sindoor : c.haldi} style={{ gap: 8 }}>
            <Row>
              <T v="label" style={{ flex: 1 }}>
                {i.label}
              </T>
              <Pill text={i.status === 'review' ? 'Needs a look' : i.status === 'sending' ? 'Sending…' : 'Waiting'} color={i.status === 'review' ? c.sindoor : c.marigoldDeep} small />
            </Row>
            <T v="small" soft>
              Saved {fmtDate(i.createdAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
            </T>
            {i.status === 'review' ? (
              <>
                <T v="small" color={c.sindoor}>
                  {i.error}
                </T>
                <T v="small" soft>
                  {i.kind === 'edit' ? 'Someone may have changed it in the meantime. Open it, check, and make your change again — nothing is merged automatically.' : 'Check and try again, or discard it.'}
                </T>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  {i.kind === 'edit' && i.entryId ? <Button title="Open entry" small kind="secondary" onPress={() => router.push(`/w/${wid}/entry/${i.entryId}`)} /> : <Button title="Try again" small kind="secondary" icon="refresh" onPress={() => retry(i.id)} />}
                  <Button title="Discard" small kind="ghost" onPress={() => discard(i.id)} />
                </Row>
              </>
            ) : null}
          </Card>
        ))}
      </View>
      {online ? <Button title="Send now" kind="secondary" icon="cloud-upload-outline" onPress={() => void flush()} /> : null}
    </Screen>
  );
}
