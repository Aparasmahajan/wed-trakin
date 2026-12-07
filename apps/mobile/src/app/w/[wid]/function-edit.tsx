import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { rupeesToPaise, SIDES, type Side } from '@shaadi/core';
import { LoadingScreen, useToast } from '../../../components/motion';
import { AmountField, Button, Chips, Field, Row, Screen, T } from '../../../components/ui';
import { useMe } from '../../../lib/hooks';
import { useCreateFunction, useDeleteFunction, useFunctions, useUpdateFunction } from '../../../lib/query';
import { sideLabel } from '../../../lib/theme';

export default function FunctionEdit() {
  const { fid } = useLocalSearchParams<{ fid?: string }>();
  const { wid } = useMe();
  const fns = useFunctions(wid);
  if (fid && fns.isLoading) return <LoadingScreen />;
  const f = fns.data?.find((x) => x.id === fid);
  return <Form key={f?.id ?? 'new'} wid={wid} f={f} />;
}

function Form({ wid, f }: { wid: string; f?: { id: string; name: string; startsAt: string | null; venue: string | null; hostSide: Side; budget: number | null; notes: string | null } }) {
  const create = useCreateFunction(wid);
  const update = useUpdateFunction(wid);
  const remove = useDeleteFunction(wid);
  const toast = useToast();
  const start = f?.startsAt ? new Date(f.startsAt) : null;
  const [name, setName] = useState(f?.name ?? '');
  const [date, setDate] = useState(start ? start.toISOString().slice(0, 10) : '');
  const [time, setTime] = useState(start ? `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}` : '');
  const [venue, setVenue] = useState(f?.venue ?? '');
  const [side, setSide] = useState<Side>(f?.hostSide ?? 'shared');
  const [budget, setBudget] = useState(f?.budget != null ? String(f.budget / 100) : '');
  const [notes, setNotes] = useState(f?.notes ?? '');

  const dateOk = !date || /^\d{4}-\d{2}-\d{2}$/.test(date);
  const timeOk = !time || /^\d{1,2}:\d{2}$/.test(time);

  const save = async () => {
    // Local time → ISO with offset
    const startsAt = date ? new Date(`${date}T${time ? time.padStart(5, '0') : '10:00'}:00`).toISOString() : null;
    const body = { name: name.trim(), startsAt, venue: venue.trim() || null, hostSide: side, budget: budget ? rupeesToPaise(budget) : null, notes: notes.trim() || null };
    try {
      if (f) await update.mutateAsync({ id: f.id, ...body });
      else await create.mutateAsync(body);
      toast(f ? 'Saved' : `Added ${body.name}`);
      router.back();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: f ? f.name : 'Add a function' }} />
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Sangeet" autoFocus={!f} />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 3 }}>
          <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" error={dateOk ? null : 'Use YYYY-MM-DD'} />
        </View>
        <View style={{ flex: 2 }}>
          <Field label="Time / muhurat" value={time} onChangeText={setTime} placeholder="19:30" error={timeOk ? null : 'Use HH:MM'} />
        </View>
      </Row>
      <Field label="Venue" value={venue} onChangeText={setVenue} placeholder="e.g. Rambagh lawns" />
      <View style={{ gap: 8 }}>
        <T v="label">Hosted by</T>
        <Chips options={SIDES} value={side} onChange={setSide} labels={sideLabel} />
      </View>
      <AmountField label="Budget (optional)" value={budget} onChangeText={setBudget} />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Dress code, timings, anything" />
      <Button title="Save" onPress={save} loading={create.isPending || update.isPending} disabled={!name.trim() || !dateOk || !timeOk} />
      {f ? (
        <Button
          title="Remove this function"
          kind="danger"
          onPress={async () => {
            await remove.mutateAsync(f.id).catch((e) => toast(e.message, 'error'));
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}
