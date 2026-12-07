import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PAYMENT_MODES, rupeesToPaise, SIDES, type PaymentMode, type Side } from '@shaadi/core';
import { LoadingScreen, useCelebrate, useToast } from '../../../components/motion';
import { AmountField, Button, Chips, Field, Money, Row, Screen, T } from '../../../components/ui';
import { todayISO, useMe } from '../../../lib/hooks';
import { useAddPayment, useEntry } from '../../../lib/query';
import { sideLabel } from '../../../lib/theme';

const MODE_LABELS: Record<PaymentMode, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank', cheque: 'Cheque' };

export default function Pay() {
  const { eid } = useLocalSearchParams<{ eid: string }>();
  const { wid, me } = useMe();
  const entry = useEntry(wid, eid);
  const add = useAddPayment(wid, eid);
  const toast = useToast();
  const celebrate = useCelebrate();
  const balance = entry.data?.balance ?? null;
  const [amount, setAmount] = useState<string | null>(null);
  const [mode, setMode] = useState<PaymentMode>('upi');
  const [paidOn, setPaidOn] = useState(todayISO());
  const [fromSide, setFromSide] = useState<Side | null>(null);
  const [note, setNote] = useState('');

  if (entry.isLoading || !entry.data) return <LoadingScreen />;
  const e = entry.data;
  const shownAmount = amount ?? (balance && balance > 0 ? String(balance / 100) : '');
  const defaultSide: Side = e.side && e.side !== 'shared' ? e.side : (me?.side ?? 'shared');

  const save = async () => {
    try {
      const r = await add.mutateAsync({ amount: rupeesToPaise(shownAmount), mode, paidOn, fromSide: fromSide ?? defaultSide, note: note || undefined });
      if (r.pending) toast('Sent for approval — it will count once approved');
      else if (r.status === 'paid') {
        celebrate({ x: 180, y: 160 });
        toast(`${e.title} — paid in full 🌼`);
      } else toast('Payment recorded');
      router.back();
    } catch (err) {
      toast((err as Error).message, 'error');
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
      <Button title="Save payment" onPress={save} loading={add.isPending} disabled={!Number(shownAmount) || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn)} />
    </Screen>
  );
}
