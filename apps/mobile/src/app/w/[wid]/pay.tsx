import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { PAYMENT_MODES, rupeesToPaise, SIDES, type PaymentMode, type Side } from '@shaadi/core';
import { LoadingScreen, useCelebrate, useToast } from '../../../components/motion';
import { AmountField, Button, Chips, Field, Money, Row, Screen, T } from '../../../components/ui';
import { todayISO, useMe } from '../../../lib/hooks';
import { queryClient } from '../../../lib/query';
import { useEntry, useUploadReceipt } from '../../../lib/query';
import { sendOrQueue } from '../../../lib/offline';
import { pickReceipt, receiptForm, type PickedFile } from '../../../lib/receipts';
import { sideLabel } from '../../../lib/theme';

const MODE_LABELS: Record<PaymentMode, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank', cheque: 'Cheque' };

export default function Pay() {
  const { eid } = useLocalSearchParams<{ eid: string }>();
  const { wid, me } = useMe();
  const entry = useEntry(wid, eid);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const celebrate = useCelebrate();
  const balance = entry.data?.balance ?? null;
  const [amount, setAmount] = useState<string | null>(null);
  const [mode, setMode] = useState<PaymentMode>('upi');
  const [paidOn, setPaidOn] = useState(todayISO());
  const [fromSide, setFromSide] = useState<Side | null>(null);
  const [note, setNote] = useState('');
  const [receipt, setReceipt] = useState<PickedFile | null>(null);
  const uploadReceipt = useUploadReceipt(wid, eid);

  if (entry.isLoading || !entry.data) return <LoadingScreen />;
  const e = entry.data;
  const shownAmount = amount ?? (balance && balance > 0 ? String(balance / 100) : '');
  const defaultSide: Side = e.side && e.side !== 'shared' ? e.side : (me?.side ?? 'shared');

  const pick = (source: 'camera' | 'library' | 'pdf') =>
    pickReceipt(source)
      .then((f) => f && setReceipt(f))
      .catch((err: Error) => toast(err.message, 'error'));

  const save = async () => {
    try {
      setSaving(true);
      const sent = await sendOrQueue<{ paymentId: string; status: string; pending: boolean }>({
        weddingId: wid,
        method: 'POST',
        path: `/weddings/${wid}/entries/${eid}/payments`,
        body: { amount: rupeesToPaise(shownAmount), mode, paidOn, fromSide: fromSide ?? defaultSide, note: note || undefined },
        label: `Payment on “${e.title}”`,
        kind: 'payment',
        sectionId: e.sectionId,
        entryId: eid,
      });
      if (sent.queued) {
        toast(receipt ? "Payment saved on this phone. Receipts need internet — add it from the entry later." : "Payment saved on this phone — it will sync when you're back online");
        router.back();
        return;
      }
      const r = sent.result;
      await queryClient.invalidateQueries({ queryKey: ['w', wid] });
      if (receipt) {
        // The payment is saved either way; a failed upload can be retried from the entry
        await uploadReceipt.mutateAsync(await receiptForm(receipt, r.paymentId)).catch((err: Error) => toast(`Payment saved, but the receipt didn't upload: ${err.message}`, 'error'));
      }
      if (r.pending) toast('Sent for approval — it will count once approved');
      else if (r.status === 'paid') {
        celebrate({ x: 180, y: 160 });
        toast(`${e.title} — paid in full 🌼`);
      } else toast('Payment recorded');
      router.back();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <T v="heading">{e.title}</T>
        {balance != null ? (
          <Row gap={6}>
            <T soft>Balance left</T>
            <Money paise={balance} />
          </Row>
        ) : null}
      </View>
      <AmountField label="Amount paid" value={shownAmount} onChangeText={setAmount} autoFocus big />
      <View style={{ gap: 8 }}>
        <T v="label">How?</T>
        <Chips options={PAYMENT_MODES} value={mode} onChange={setMode} labels={MODE_LABELS} />
      </View>
      <Field label="Paid on" value={paidOn} onChangeText={setPaidOn} placeholder="YYYY-MM-DD" />
      <View style={{ gap: 8 }}>
        <T v="label">Paid from</T>
        <Chips options={SIDES} value={fromSide ?? defaultSide} onChange={setFromSide} labels={sideLabel} />
      </View>
      <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. advance, handed to Ramesh bhaiya" />
      {e.canAttach ? (
        <View style={{ gap: 8 }}>
          <T v="label">Receipt (optional)</T>
          {receipt ? (
            <Row gap={8}>
              <T style={{ flex: 1 }} numberOfLines={1}>
                📎 {receipt.name}
              </T>
              <Button title="Remove" small kind="ghost" onPress={() => setReceipt(null)} />
            </Row>
          ) : (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {Platform.OS !== 'web' ? <Button title="Take photo" small kind="secondary" icon="camera-outline" onPress={() => pick('camera')} /> : null}
              <Button title={Platform.OS === 'web' ? 'Add photo' : 'From gallery'} small kind="secondary" icon="image-outline" onPress={() => pick('library')} />
              <Button title="PDF" small kind="secondary" icon="file-pdf-box" onPress={() => pick('pdf')} />
            </Row>
          )}
        </View>
      ) : null}
      <Button title="Save payment" onPress={save} loading={saving || uploadReceipt.isPending} disabled={!Number(shownAmount) || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn)} />
    </Screen>
  );
}
