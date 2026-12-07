import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { FUNCTION_TEMPLATES, rupeesToPaise, SIDES, TEMPLATE_LABELS, type Side, type WeddingTemplate } from '@shaadi/core';
import { Toran, useCelebrate, useToast } from '../components/motion';
import { AmountField, Button, Card, Chips, Field, Row, Screen, T } from '../components/ui';
import { useCreateWedding } from '../lib/query';
import { sideLabel, space } from '../lib/theme';

const TEMPLATES = Object.keys(FUNCTION_TEMPLATES) as WeddingTemplate[];

export default function NewWedding() {
  const create = useCreateWedding();
  const toast = useToast();
  const celebrate = useCelebrate();
  const [bride, setBride] = useState('');
  const [groom, setGroom] = useState('');
  const [date, setDate] = useState('');
  const [city, setCity] = useState('');
  const [template, setTemplate] = useState<WeddingTemplate>('north_indian');
  const [budget, setBudget] = useState('');
  const [side, setSide] = useState<Side>('bride');

  const dateOk = !date || /^\d{4}-\d{2}-\d{2}$/.test(date);
  const ready = bride.trim() && groom.trim() && dateOk;

  const submit = async () => {
    try {
      const r = await create.mutateAsync({
        brideName: bride.trim(),
        groomName: groom.trim(),
        date: date || undefined,
        city: city.trim() || undefined,
        template,
        totalBudget: budget ? rupeesToPaise(budget) : undefined,
        mySide: side,
      });
      celebrate({ x: 180, y: 120 });
      router.dismissAll();
      router.replace(`/w/${r.id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Screen>
      <Card style={{ alignItems: 'center', gap: 8, paddingVertical: space.xl }}>
        <Toran width={260} />
        <Animated.View key={`${bride}|${groom}`} entering={FadeIn.duration(200)}>
          <T v="title" style={{ textAlign: 'center' }}>
            {bride.trim() || 'Bride'} weds {groom.trim() || 'Groom'}
          </T>
        </Animated.View>
      </Card>

      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label="Bride's name" value={bride} onChangeText={setBride} placeholder="Priya" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Groom's name" value={groom} onChangeText={setGroom} placeholder="Arjun" />
        </View>
      </Row>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label="Wedding date" value={date} onChangeText={setDate} placeholder="2027-02-14" error={dateOk ? null : 'Use YYYY-MM-DD'} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="City" value={city} onChangeText={setCity} placeholder="Jaipur" />
        </View>
      </Row>

      <Animated.View entering={FadeInDown.delay(60).duration(200)} style={{ gap: 8 }}>
        <T v="label">Which rituals?</T>
        <T v="small" soft>
          We'll add the usual functions — you can rename, add or remove any later.
        </T>
        <Chips options={TEMPLATES} value={template} onChange={setTemplate} labels={TEMPLATE_LABELS} />
        {FUNCTION_TEMPLATES[template].length ? (
          <T v="small" soft>
            {FUNCTION_TEMPLATES[template].join(' · ')}
          </T>
        ) : null}
      </Animated.View>

      <AmountField label="Total budget (optional)" value={budget} onChangeText={setBudget} />

      <View style={{ gap: 8 }}>
        <T v="label">You are from the…</T>
        <Chips options={SIDES} value={side} onChange={setSide} labels={sideLabel} />
      </View>

      <Button title="Create wedding" onPress={submit} loading={create.isPending} disabled={!ready} />
    </Screen>
  );
}
