import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { rupeesToPaise, type ColumnType, type SectionType } from '@shaadi/core';
import { SECTION_COLORS } from '@shaadi/ui-tokens';
import { useToast } from '../../../components/motion';
import { AmountField, Button, Card, Chips, Field, IconButton, Row, Screen, SECTION_ICON_KEYS, SectionBadge, T } from '../../../components/ui';
import { useMe } from '../../../lib/hooks';
import { COLUMN_TYPE_LABELS, PICKABLE_TYPES } from '../../../lib/labels';
import { useCreateSection } from '../../../lib/query';
import { sectionHex, space, useColors } from '../../../lib/theme';


const TEMPLATES: Array<{ name: string; type: SectionType; icon: string; color: string; columns: Array<{ label: string; type: ColumnType }> }> = [
  { name: 'Rented Items', type: 'expense', icon: 'receipt', color: 'chandan', columns: [{ label: 'Return date', type: 'date' }, { label: 'Deposit', type: 'currency' }] },
  { name: 'Trousseau', type: 'expense', icon: 'dress', color: 'rani', columns: [{ label: 'For', type: 'text' }] },
  { name: 'Pre-wedding Shoot', type: 'expense', icon: 'camera', color: 'peacock', columns: [{ label: 'Location', type: 'text' }] },
  { name: 'Lena-Dena', type: 'custom', icon: 'gift', color: 'sindoor', columns: [{ label: 'Relation', type: 'text' }, { label: 'Amount', type: 'currency' }, { label: 'Function', type: 'text' }] },
  { name: 'Room Allocation', type: 'guest', icon: 'bed', color: 'haldi', columns: [{ label: 'Hotel', type: 'text' }, { label: 'Room no.', type: 'text' }] },
];

export default function NewSection() {
  const c = useColors();
  const { wid } = useMe();
  const create = useCreateSection(wid);
  const toast = useToast();
  const [name, setName] = useState('');
  const [type, setType] = useState<SectionType>('expense');
  const [icon, setIcon] = useState('folder');
  const [color, setColor] = useState<string>('marigold');
  const [isPrivate, setPrivate] = useState(false);
  const [budget, setBudget] = useState('');
  const [columns, setColumns] = useState<Array<{ label: string; type: ColumnType }>>([]);

  const apply = (t: (typeof TEMPLATES)[number]) => {
    setName(t.name);
    setType(t.type);
    setIcon(t.icon);
    setColor(t.color);
    setColumns(t.columns);
  };

  const save = async () => {
    try {
      const r = await create.mutateAsync({
        name: name.trim(),
        type,
        icon,
        color,
        isPrivate,
        budget: budget ? rupeesToPaise(budget) : null,
        columns: columns.filter((x) => x.label.trim()).map((x) => ({ label: x.label.trim(), type: x.type, ...(x.type === 'select' ? { options: ['Option 1', 'Option 2'] } : {}) })),
      });
      toast(`${name} added`);
      router.replace(`/w/${wid}/section/${r.id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Screen>
      <View style={{ gap: 8 }}>
        <T v="label">Start from</T>
        <Chips options={TEMPLATES.map((t) => t.name)} value={TEMPLATES.find((t) => t.name === name)?.name ?? null} onChange={(n) => apply(TEMPLATES.find((t) => t.name === n)!)} />
      </View>

      <Row>
        <SectionBadge icon={icon} color={color} size={52} />
        <View style={{ flex: 1 }}>
          <Field label="Section name" value={name} onChangeText={setName} placeholder="e.g. Mehendi favours" />
        </View>
      </Row>

      <View style={{ gap: 8 }}>
        <T v="label">Kind</T>
        <Chips options={['expense', 'task', 'guest', 'custom'] as SectionType[]} value={type} onChange={setType} labels={{ expense: 'Expenses', task: 'Tasks', guest: 'People list', custom: 'Simple list' }} />
      </View>

      <View style={{ gap: 8 }}>
        <T v="label">Icon & colour</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {SECTION_ICON_KEYS.map((k) => (
            <Pressable key={k} onPress={() => setIcon(k)} style={{ borderRadius: 14, borderWidth: 2, borderColor: icon === k ? c.marigold : 'transparent' }} accessibilityLabel={k}>
              <SectionBadge icon={k} color={color} size={38} />
            </Pressable>
          ))}
        </View>
        <Row gap={10}>
          {SECTION_COLORS.map((k) => (
            <Pressable key={k} onPress={() => setColor(k)} accessibilityLabel={k} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: sectionHex(c, k), borderWidth: 3, borderColor: color === k ? c.ink : 'transparent' }} />
          ))}
        </Row>
      </View>

      {type === 'expense' ? <AmountField label="Budget (optional)" value={budget} onChangeText={setBudget} /> : null}

      <Card style={{ gap: space.md }}>
        <T v="label">Extra columns</T>
        <T v="small" soft>
          {type === 'expense' ? 'Amount, paid, balance, due date, status and side are already included.' : 'Name, side and notes are already included.'}
        </T>
        {columns.map((col, i) => (
          <View key={i} style={{ gap: 8 }}>
            <Row>
              <View style={{ flex: 1 }}>
                <Field label={`Column ${i + 1}`} value={col.label} onChangeText={(t) => setColumns((cs) => cs.map((x, j) => (j === i ? { ...x, label: t } : x)))} placeholder="e.g. Return date" />
              </View>
              <IconButton icon="close" label="Remove column" onPress={() => setColumns((cs) => cs.filter((_, j) => j !== i))} />
            </Row>
            <Chips options={PICKABLE_TYPES} value={col.type} onChange={(t) => setColumns((cs) => cs.map((x, j) => (j === i ? { ...x, type: t } : x)))} labels={COLUMN_TYPE_LABELS} />
          </View>
        ))}
        <Button title="Add column" kind="secondary" small icon="plus" onPress={() => setColumns((cs) => [...cs, { label: '', type: 'text' }])} />
      </Card>

      <Row>
        <View style={{ flex: 1 }}>
          <T v="label">Private</T>
          <T v="small" soft>
            Only you (and owners) until you share it
          </T>
        </View>
        <Switch value={isPrivate} onValueChange={setPrivate} trackColor={{ true: c.mehendi, false: c.line }} thumbColor={c.card} />
      </Row>

      <Button title="Create section" onPress={save} loading={create.isPending} disabled={!name.trim()} />
    </Screen>
  );
}
