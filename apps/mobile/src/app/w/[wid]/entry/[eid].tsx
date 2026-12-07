import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { EntryForm } from '../../../../components/EntryForm';
import { openReceipt, Receipts } from '../../../../components/Receipts';
import { EntryHistory } from '../../../../components/EntryHistory';
import { sendOrQueue } from '../../../../lib/offline';
import { BudgetBar, LoadingScreen, useToast } from '../../../../components/motion';
import { Button, Card, Divider, ErrorNote, IconButton, Money, Pill, Row, Screen, SidePill, StatusPill, T } from '../../../../components/ui';
import { fmtDate, useMe } from '../../../../lib/hooks';
import { useDeleteEntry, useEntry, useFunctions, useMembers, usePaymentAction, useSection } from '../../../../lib/query';
import { space, useColors } from '../../../../lib/theme';

const MODE = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank transfer', cheque: 'Cheque' } as const;

function confirm(title: string, body: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${body}`)) onYes();
    return;
  }
  Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: 'Yes', style: 'destructive', onPress: onYes }]);
}

export default function EntryScreen() {
  const c = useColors();
  const { eid } = useLocalSearchParams<{ eid: string }>();
  const { wid, me, isOwnerish, isSideAdmin } = useMe();
  const q = useEntry(wid, eid);
  const section = useSection(wid, q.data?.sectionId ?? '');
  const fns = useFunctions(wid);
  const members = useMembers(wid);
  const [saving, setSaving] = useState(false);
  const remove = useDeleteEntry(wid);
  const payAction = usePaymentAction(wid);
  const toast = useToast();
  const [editing, setEditing] = useState(false);

  if (q.isLoading || (q.data && section.isLoading)) return <LoadingScreen />;
  if (q.error || !q.data) return <Screen><ErrorNote error={q.error} onRetry={q.refetch} /></Screen>;
  const e = q.data;
  const s = section.data;
  const fn = fns.data?.find((f) => f.id === e.functionId);
  const assignees = members.data?.filter((m) => e.assigneeIds?.includes(m.id)) ?? [];
  const extraCols = s?.columns.filter((col) => !col.isSystem && e.data[col.key] != null && e.data[col.key] !== '') ?? [];
  const canApprove = isOwnerish || (isSideAdmin && s?.access.level === 'manage');
  const labelOf = (key: string) => s?.columns.find((x) => x.key === key)?.label ?? key;
  const refresh = async () => (await q.refetch()).data;

  if (editing && s) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Edit' }} />
        <EntryForm
          section={s}
          functions={fns.data ?? []}
          members={(members.data ?? []).filter((m) => m.status === 'active')}
          initial={e}
          mySide={me?.side ?? 'shared'}
          submitLabel="Save changes"
          busy={saving}
          onSubmit={async ({ entry }) => {
            setSaving(true);
            try {
              const r = await sendOrQueue({ weddingId: wid, method: 'PATCH', path: `/weddings/${wid}/entries/${e.id}`, body: { ...entry, version: e.version }, label: `Edit “${e.title}”`, kind: 'edit', sectionId: e.sectionId, entryId: e.id });
              setEditing(false);
              if (r.queued) toast("Saved on this phone — it will sync when you're back online");
              else {
                await refresh();
                toast('Saved');
              }
            } catch (err) {
              toast((err as Error).message, 'error');
            } finally {
              setSaving(false);
            }
          }}
        />
        <Button title="Cancel" kind="ghost" onPress={() => setEditing(false)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: s?.name ?? '',
          headerRight: () =>
            e.canEdit ? (
              <Row gap={4}>
                <IconButton icon="pencil-outline" label="Edit" onPress={() => setEditing(true)} />
                <IconButton
                  icon="delete-outline"
                  label="Delete"
                  color={c.sindoor}
                  onPress={() =>
                    confirm('Delete this?', `"${e.title}" will be removed.`, async () => {
                      try {
                        await remove.mutateAsync(e.id);
                        toast('Deleted');
                        router.back();
                      } catch (err) {
                        toast((err as Error).message, 'error');
                      }
                    })
                  }
                />
              </Row>
            ) : null,
        }}
      />

      <Animated.View entering={FadeIn.duration(200)} style={{ gap: 8 }}>
        <T v="title">{e.title}</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {e.status ? <StatusPill status={e.status} /> : null}
          {e.side ? <SidePill side={e.side} small /> : null}
          {fn ? <Pill text={fn.name} color={c.peacock} icon="calendar-heart" small /> : null}
        </Row>
      </Animated.View>

      {s?.type === 'expense' && (e.finalAmount !== undefined || e.paid !== undefined) ? (
        <Card style={{ gap: 12 }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            {e.finalAmount !== undefined ? (
              <View>
                <T v="small" soft>
                  Final amount
                </T>
                <Money paise={e.finalAmount} v="heading" />
              </View>
            ) : null}
            {e.paid !== undefined ? (
              <View>
                <T v="small" soft>
                  Paid
                </T>
                <Money paise={e.paid} v="heading" color={c.mehendi} />
              </View>
            ) : null}
            {e.balance !== undefined && e.balance !== null ? (
              <View>
                <T v="small" soft>
                  Balance
                </T>
                <Money paise={e.balance} v="heading" color={e.balance > 0 ? c.marigoldDeep : c.mehendi} />
              </View>
            ) : null}
          </Row>
          {e.paid !== undefined && e.finalAmount ? <BudgetBar value={e.paid} max={e.finalAmount} color={c.mehendi} /> : null}
          {e.estimated != null ? (
            <T v="small" soft>
              First estimate <Money paise={e.estimated} v="small" color={c.inkSoft} />
            </T>
          ) : null}
          {s.access.canAddPayments && e.canEdit && e.status !== 'paid' ? (
            <Button title="Record a payment" icon="cash-plus" onPress={() => router.push({ pathname: '/w/[wid]/pay', params: { wid, eid: e.id } })} />
          ) : null}
        </Card>
      ) : null}

      <Card style={{ gap: 10 }}>
        {e.dueDate ? <Detail label={labelOf('due_date')} value={fmtDate(e.dueDate, { day: 'numeric', month: 'long', year: 'numeric' })} /> : null}
        {assignees.length ? <Detail label={labelOf('assignee_ids')} value={assignees.map((a) => a.name).join(', ')} /> : null}
        {extraCols.map((col) => (
            <Detail
              key={col.key}
              label={col.label}
              value={col.type === 'checkbox' ? (e.data[col.key] ? 'Yes' : 'No') : col.type === 'currency' ? undefined : String(e.data[col.key])}
              money={col.type === 'currency' ? Number(e.data[col.key]) : undefined}
            />
          ))}
        {e.notes ? <Detail label="Notes" value={e.notes} /> : null}
        {e.dueDate || assignees.length || extraCols.length || e.notes ? <Divider /> : null}
        <T v="small" soft>
          Added by {e.createdByName ?? 'someone'} on {fmtDate(e.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}
        </T>
      </Card>

      {e.payments?.length ? (
        <View style={{ gap: space.sm }}>
          <T v="heading">Payments</T>
          {e.payments.map((p, i) => (
            <Animated.View key={p.id} entering={FadeInDown.delay(i * 40).duration(200)}>
              <Card accent={p.approvalStatus === 'pending' ? c.haldi : p.approvalStatus === 'rejected' ? c.sindoor : c.mehendi} style={{ gap: 8 }}>
                <Row>
                  <View style={{ flex: 1 }}>
                    <Money paise={p.amount} />
                    <T v="small" soft>
                      {fmtDate(p.paidOn)} · {MODE[p.mode]} · by {p.paidByName ?? 'someone'}
                    </T>
                  </View>
                  {e.attachments?.some((a) => a.paymentId === p.id) ? (
                    <IconButton
                      icon="paperclip"
                      label="Open receipt"
                      onPress={() => void openReceipt(e.attachments!.find((a) => a.paymentId === p.id)!, refresh).catch((err: Error) => toast(err.message, 'error'))}
                    />
                  ) : null}
                  {p.approvalStatus === 'pending' ? <Pill text="Waiting approval" color={c.marigoldDeep} small /> : null}
                  {p.approvalStatus === 'rejected' ? <Pill text="Rejected" color={c.sindoor} small /> : null}
                </Row>
                {p.approvalStatus === 'pending' && canApprove ? (
                  <Row>
                    <Button title="Approve" small icon="check" onPress={() => payAction.mutate({ id: p.id, action: 'approve' }, { onError: (err) => toast(err.message, 'error') })} />
                    <Button title="Reject" small kind="danger" onPress={() => payAction.mutate({ id: p.id, action: 'reject' }, { onError: (err) => toast(err.message, 'error') })} />
                  </Row>
                ) : null}
              </Card>
            </Animated.View>
          ))}
        </View>
      ) : null}

      <Receipts wid={wid} entry={e} refresh={refresh} />
      <EntryHistory wid={wid} entryId={e.id} />
    </Screen>
  );
}

function Detail({ label, value, money }: { label: string; value?: string; money?: number }) {
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <T v="small" soft style={{ width: 120 }}>
        {label}
      </T>
      {money !== undefined ? <Money paise={money} /> : <T style={{ flex: 1 }}>{value}</T>}
    </Row>
  );
}
