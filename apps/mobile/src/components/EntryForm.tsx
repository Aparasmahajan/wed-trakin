/**
 * Add / edit an entry. Only shows fields the viewer can write.
 * Expense flow is "amount first" (docs/04 F4).
 */
import { useState } from 'react';
import { Switch, View } from 'react-native';
import {
  ENTRY_STATUSES,
  PAYMENT_MODES,
  rupeesToPaise,
  SIDES,
  TASK_STATUSES,
  type ColumnDTO,
  type EntryDTO,
  type EntryInput,
  type FunctionDTO,
  type MemberDTO,
  type PaymentMode,
  type SectionDetailDTO,
  type Side,
} from '@shaadi/core';
import { sideLabel, space, useColors } from '../lib/theme';
import { AmountField, Button, Chips, Field, Row, T, statusLabel } from './ui';

const MODE_LABELS: Record<PaymentMode, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank', cheque: 'Cheque' };

export interface EntryFormResult {
  entry: EntryInput;
  payNow?: { amount: number; mode: PaymentMode };
}

const toRupees = (p: number | null | undefined) => (p == null ? '' : String(p / 100));

export function EntryForm({
  section,
  functions,
  members,
  initial,
  mySide,
  submitLabel,
  busy,
  onSubmit,
}: {
  section: SectionDetailDTO;
  functions: FunctionDTO[];
  members: MemberDTO[];
  initial?: EntryDTO;
  mySide: Side;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (r: EntryFormResult) => void;
}) {
  const c = useColors();
  const col = (k: string) => section.columns.find((x) => x.key === k);
  const can = (k: string) => col(k)?.access === 'write';
  const isExpense = section.type === 'expense';
  const isTask = section.type === 'task';
  const custom = section.columns.filter((x) => !x.isSystem);
  const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim());

  const [title, setTitle] = useState(initial?.title ?? '');
  const [amount, setAmount] = useState(toRupees(initial?.finalAmount));
  const [estimated, setEstimated] = useState(toRupees(initial?.estimated));
  const [fn, setFn] = useState<string>(initial?.functionId ?? 'none');
  const [side, setSide] = useState<Side>(initial?.side ?? (section.key === 'bridal_wear' ? 'bride' : section.key === 'groom_wear' ? 'groom' : mySide));
  const [due, setDue] = useState(initial?.dueDate ?? '');
  const [status, setStatus] = useState(initial?.status ?? (isTask ? 'todo' : isExpense ? 'planned' : ''));
  const [assignee, setAssignee] = useState<string>(initial?.assigneeIds?.[0] ?? 'none');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [data, setData] = useState<Record<string, unknown>>(initial?.data ?? {});
  // Same rule as the server: new entries need every required field you can write;
  // edits only can't clear one (older entries may predate the rule)
  const missingRequired = custom.filter((x) => x.required && x.access === 'write' && isBlank(data[x.key]) && (!initial || !isBlank(initial.data[x.key])));
  const [payNow, setPayNow] = useState(false);
  const [mode, setMode] = useState<PaymentMode>('upi');
  const [error, setError] = useState<string | null>(null);

  const dueOk = !due || /^\d{4}-\d{2}-\d{2}$/.test(due);

  const submit = () => {
    setError(null);
    try {
      const e: EntryInput = { title: title.trim() };
      if (can('final_amount') && amount !== toRupees(initial?.finalAmount)) e.finalAmount = amount ? rupeesToPaise(amount) : null;
      if (can('estimated') && estimated !== toRupees(initial?.estimated)) e.estimated = estimated ? rupeesToPaise(estimated) : null;
      if (can('function_id')) e.functionId = fn === 'none' ? null : fn;
      if (can('side')) e.side = side;
      if (can('due_date')) e.dueDate = due || null;
      if (can('status') && status) e.status = status as EntryInput['status'];
      if (can('assignee_ids')) e.assigneeIds = assignee === 'none' ? [] : [assignee];
      if (can('notes')) e.notes = notes || null;
      const writableCustom = Object.fromEntries(Object.entries(data).filter(([k]) => custom.find((x) => x.key === k)?.access === 'write'));
      if (Object.keys(writableCustom).length) e.data = writableCustom;
      onSubmit({ entry: e, payNow: payNow && amount ? { amount: rupeesToPaise(amount), mode } : undefined });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <View style={{ gap: space.lg }}>
      {isExpense && can('final_amount') ? <AmountField label="How much?" value={amount} onChangeText={setAmount} autoFocus={!initial} big /> : null}
      <Field label={col('title')?.label ?? 'Title'} value={title} onChangeText={setTitle} placeholder={isTask ? 'e.g. Book the mehendi artist' : isExpense ? 'e.g. Sharma Tent House' : 'Name'} autoFocus={!isExpense && !initial} />

      {can('function_id') && functions.length ? (
        <View style={{ gap: 8 }}>
          <T v="label">For which function?</T>
          <Chips options={['none', ...functions.map((f) => f.id)]} value={fn} onChange={setFn} labels={{ none: 'General', ...Object.fromEntries(functions.map((f) => [f.id, f.name])) }} />
        </View>
      ) : null}

      {can('side') ? (
        <View style={{ gap: 8 }}>
          <T v="label">Whose side?</T>
          <Chips options={SIDES} value={side} onChange={setSide} labels={sideLabel} />
        </View>
      ) : null}

      {isExpense && can('estimated') ? <AmountField label="First estimate (optional)" value={estimated} onChangeText={setEstimated} /> : null}

      {can('due_date') ? <Field label={isTask ? 'Due date' : 'Next payment due'} value={due} onChangeText={setDue} placeholder="YYYY-MM-DD" error={dueOk ? null : 'Use YYYY-MM-DD'} /> : null}

      {can('status') && (isTask || isExpense) ? (
        <View style={{ gap: 8 }}>
          <T v="label">Status</T>
          <Chips
            options={(isTask ? TASK_STATUSES : ENTRY_STATUSES.filter((s) => s !== 'partly_paid' && s !== 'paid')) as readonly string[]}
            value={status}
            onChange={setStatus}
            labels={Object.fromEntries([...TASK_STATUSES, ...ENTRY_STATUSES].map((s) => [s, statusLabel(s)]))}
          />
        </View>
      ) : null}

      {can('assignee_ids') && members.length ? (
        <View style={{ gap: 8 }}>
          <T v="label">Who's handling it?</T>
          <Chips options={['none', ...members.map((m) => m.id)]} value={assignee} onChange={setAssignee} labels={{ none: 'Nobody yet', ...Object.fromEntries(members.map((m) => [m.id, m.name])) }} />
        </View>
      ) : null}

      {custom.map((cd) => (
        <CustomField key={cd.id} col={cd} value={data[cd.key]} onChange={(v) => setData((d) => ({ ...d, [cd.key]: v }))} />
      ))}

      {can('notes') ? <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Anything to remember" /> : null}

      {isExpense && !initial && section.access.canAddPayments && can('final_amount') ? (
        <View style={{ gap: 10, backgroundColor: c.card, padding: space.lg, borderRadius: 12, borderWidth: 1, borderColor: c.line }}>
          <Row>
            <T v="label" style={{ flex: 1 }}>
              Already paid in full?
            </T>
            <Switch value={payNow} onValueChange={setPayNow} trackColor={{ true: c.mehendi, false: c.line }} thumbColor={c.card} />
          </Row>
          {payNow ? <Chips options={PAYMENT_MODES} value={mode} onChange={setMode} labels={MODE_LABELS} /> : null}
        </View>
      ) : null}

      {error ? <T color={c.sindoor}>{error}</T> : null}
      {missingRequired.length ? (
        <T v="small" soft>
          * Needed before saving: {missingRequired.map((x) => x.label).join(', ')}
        </T>
      ) : null}
      <Button title={submitLabel} onPress={submit} loading={busy} disabled={!title.trim() || !dueOk || missingRequired.length > 0} />
    </View>
  );
}

function CustomField({ col, value, onChange }: { col: ColumnDTO; value: unknown; onChange: (v: unknown) => void }) {
  const c = useColors();
  const ro = col.access !== 'write';
  const label = col.required && !ro ? `${col.label} *` : col.label;
  if (col.type === 'checkbox') {
    return (
      <Row>
        <T v="label" style={{ flex: 1 }}>
          {label}
        </T>
        <Switch disabled={ro} value={value === true} onValueChange={onChange} trackColor={{ true: c.mehendi, false: c.line }} thumbColor={c.card} />
      </Row>
    );
  }
  if (col.type === 'select' && col.options) {
    return (
      <View style={{ gap: 8 }}>
        <T v="label">{label}</T>
        <Chips options={col.options} value={(value as string) ?? null} onChange={(v) => !ro && onChange(v)} />
      </View>
    );
  }
  if (col.type === 'number' || col.type === 'currency') {
    const shown = value == null ? '' : col.type === 'currency' ? String(Number(value) / 100) : String(value);
    return col.type === 'currency' ? (
      <AmountField label={label} value={shown} onChangeText={(t) => onChange(t ? rupeesToPaise(t) : null)} />
    ) : (
      <Field label={label} value={shown} editable={!ro} keyboardType="numeric" onChangeText={(t) => onChange(t === '' ? null : Number(t.replace(/[^0-9.]/g, '')))} />
    );
  }
  return (
    <Field
      label={label}
      value={(value as string) ?? ''}
      editable={!ro}
      multiline={col.type === 'long_text'}
      keyboardType={col.type === 'phone' ? 'phone-pad' : 'default'}
      placeholder={col.type === 'date' ? 'YYYY-MM-DD' : undefined}
      onChangeText={(t) => onChange(t || null)}
    />
  );
}
