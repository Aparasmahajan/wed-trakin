import { useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { AttachmentDTO, EntryDTO } from '@shaadi/core';
import { fileUrl } from '../lib/api';
import { fmtDate } from '../lib/hooks';
import { useDeleteReceipt, useUploadReceipt } from '../lib/query';
import { pickReceipt, receiptForm, type ReceiptSource } from '../lib/receipts';
import { radius, space, tint, useColors } from '../lib/theme';
import { useToast } from './motion';
import { Button, Icon, Row, T } from './ui';

/** Browsers can't show HEIC, so those get a file tile like PDFs. */
const showsAsImage = (a: AttachmentDTO) => a.mimeType.startsWith('image/') && a.mimeType !== 'image/heic';
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Opens a receipt in the browser / system viewer. Links expire, so stale data is refreshed first. */
export async function openReceipt(a: AttachmentDTO, refresh?: () => Promise<EntryDTO | undefined>) {
  const fresh = refresh ? ((await refresh())?.attachments?.find((x) => x.id === a.id) ?? a) : a;
  const url = fileUrl(fresh.url);
  if (Platform.OS === 'web') globalThis.open?.(url, '_blank', 'noopener');
  else await Linking.openURL(url);
}

function confirm(title: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(title)) onYes();
  } else Alert.alert(title, undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onYes }]);
}

function Tile({ a, onOpen, onDelete }: { a: AttachmentDTO; onOpen: () => void; onDelete?: () => void }) {
  const c = useColors();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ width: 104, gap: 4 }}>
      <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={`Open ${a.fileName}`}>
        {showsAsImage(a) ? (
          <Image source={{ uri: fileUrl(a.url) }} style={{ width: 104, height: 104, borderRadius: radius.card, backgroundColor: c.line }} resizeMode="cover" />
        ) : (
          <View style={{ width: 104, height: 104, borderRadius: radius.card, backgroundColor: tint(c.sindoor, 0.1), alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <Icon name={a.mimeType === 'application/pdf' ? 'file-pdf-box' : 'file-image-outline'} size={36} color={c.sindoor} />
            <T v="small" soft>
              {a.mimeType === 'application/pdf' ? 'PDF' : 'Photo'} · {kb(a.size)}
            </T>
          </View>
        )}
      </Pressable>
      {onDelete ? (
        <Pressable
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${a.fileName}`}
          hitSlop={8}
          style={{ position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="close" size={16} color="#fff" />
        </Pressable>
      ) : null}
      <T v="small" soft numberOfLines={1}>
        {a.uploadedByName?.split(' ')[0] ?? 'Someone'} · {fmtDate(a.createdAt, { day: 'numeric', month: 'short' })}
      </T>
    </Animated.View>
  );
}

/** "Receipts" block on the entry screen: thumbnails, open, delete, add. Hidden from people who can't see money. */
export function Receipts({ wid, entry, refresh }: { wid: string; entry: EntryDTO; refresh: () => Promise<EntryDTO | undefined> }) {
  const up = useUploadReceipt(wid, entry.id);
  const del = useDeleteReceipt(wid, entry.id);
  const toast = useToast();
  const [busy, setBusy] = useState<ReceiptSource | null>(null);
  if (!entry.attachments) return null;
  const list = entry.attachments;

  const add = async (source: ReceiptSource) => {
    setBusy(source);
    try {
      const f = await pickReceipt(source);
      if (!f) return;
      await up.mutateAsync(await receiptForm(f));
      toast('Receipt added');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      <T v="heading">Receipts</T>
      {list.length ? (
        <Row gap={space.md} style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {list.map((a) => (
            <Tile
              key={a.id}
              a={a}
              onOpen={() => void openReceipt(a, refresh).catch((e: Error) => toast(e.message, 'error'))}
              onDelete={a.canDelete ? () => confirm(`Delete ${a.fileName}?`, () => del.mutate(a.id, { onSuccess: () => toast('Receipt deleted'), onError: (e) => toast(e.message, 'error') })) : undefined}
            />
          ))}
        </Row>
      ) : (
        <T soft>{entry.canAttach ? 'No receipts yet. Snap the bill so nobody has to hunt for it later.' : 'No receipts yet.'}</T>
      )}
      {entry.canAttach ? (
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {Platform.OS !== 'web' ? <Button title="Take photo" small kind="secondary" icon="camera-outline" onPress={() => add('camera')} loading={busy === 'camera'} disabled={!!busy} /> : null}
          <Button title={Platform.OS === 'web' ? 'Add photo' : 'From gallery'} small kind="secondary" icon="image-outline" onPress={() => add('library')} loading={busy === 'library'} disabled={!!busy} />
          <Button title="Add PDF" small kind="secondary" icon="file-pdf-box" onPress={() => add('pdf')} loading={busy === 'pdf'} disabled={!!busy} />
        </Row>
      ) : null}
    </View>
  );
}
