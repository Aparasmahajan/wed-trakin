import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import type { GrantInput } from '@shaadi/core';
import { canManageMember, describeAccess } from '@shaadi/permissions';
import { AccessList, type DraftGrant } from '../../../../components/AccessEditor';
import { LoadingScreen, useToast } from '../../../../components/motion';
import { Button, Card, Pill, Row, Screen, SectionBadge, SidePill, T } from '../../../../components/ui';
import { toCtx, useMe } from '../../../../lib/hooks';
import { useFunctions, useGrants, useMembers, useNewInviteLink, usePutGrants, useRemoveMember, useSections, useWedding } from '../../../../lib/query';
import { inviteMessage, shareOnWhatsApp } from '../../../../lib/invite';
import { space, useColors } from '../../../../lib/theme';
import { ROLE_LABEL } from '../../../../lib/labels';

export default function Person() {
  const c = useColors();
  const { mid } = useLocalSearchParams<{ mid: string }>();
  const { wid, me } = useMe();
  const members = useMembers(wid);
  const grantsQ = useGrants(wid, mid);
  const sections = useSections(wid);
  const fns = useFunctions(wid);
  const save = usePutGrants(wid, mid);
  const remove = useRemoveMember(wid);
  const newLink = useNewInviteLink(wid);
  const wedding = useWedding(wid);
  const toast = useToast();
  const [draft, setDraft] = useState<Record<string, DraftGrant>>({});

  const person = members.data?.find((m) => m.id === mid);
  const original = useMemo(
    () => Object.fromEntries((grantsQ.data ?? []).map((g) => [g.sectionId, { sectionId: g.sectionId, level: g.level, scope: g.scope, functionIds: g.functionIds, columns: g.columns }])) as Record<string, DraftGrant>,
    [grantsQ.data],
  );
  useEffect(() => setDraft(original), [original]);

  if (!person || !me || grantsQ.isLoading || sections.isLoading) return <LoadingScreen />;
  const isMe = person.id === me.id;
  const manageable = canManageMember(toCtx(me), person) || (me.role === 'member' && !isMe);
  const isAdminRole = person.role !== 'member';
  const changed = Object.values(draft).filter((g) => JSON.stringify(g) !== JSON.stringify(original[g.sectionId]));

  const doRemove = () => {
    const go = async () => {
      try {
        await remove.mutateAsync(person.id);
        toast(`${person.name} removed`);
        router.back();
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    };
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`Remove ${person.name}? Their entries stay.`)) go();
    } else Alert.alert(`Remove ${person.name}?`, 'Their entries stay in the wedding.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go }]);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: person.name }} />
      <Row gap={8}>
        <SidePill side={person.side} />
        <Pill text={ROLE_LABEL[person.role]} color={c.marigoldDeep} />
        {person.status === 'invited' ? <Pill text="Hasn't joined yet" color={c.peacock} /> : null}
      </Row>
      {person.phone ? <T soft>{person.phone}</T> : null}
      {person.status === 'invited' && !isMe && canManageMember(toCtx(me), person) ? (
        <Card style={{ gap: 8 }}>
          <T>
            {!person.inviteExpiresAt
              ? "Their invite link isn't active."
              : new Date(person.inviteExpiresAt) < new Date()
                ? 'Their invite link has expired.'
                : `Their invite link works until ${new Date(person.inviteExpiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`}
          </T>
          <Button
            title="Send a new invite link"
            kind="secondary"
            icon="whatsapp"
            loading={newLink.isPending}
            onPress={async () => {
              try {
                const r = await newLink.mutateAsync(person.id);
                await shareOnWhatsApp(inviteMessage({ name: person.name, weddingTitle: wedding.data?.title, phone: person.phone, token: r.inviteToken }));
                toast('New link ready — the old one no longer works');
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          />
        </Card>
      ) : null}

      {isMe || isAdminRole || !manageable ? (
        <View style={{ gap: space.sm }}>
          <T v="heading">{isMe ? 'What you can access' : 'Access'}</T>
          {(grantsQ.data ?? [])
            .filter((g) => g.level !== 'none')
            .map((g) => {
              const s = sections.data?.find((x) => x.id === g.sectionId);
              if (!s) return null;
              return (
                <Card key={g.sectionId} style={{ paddingVertical: 12 }}>
                  <Row>
                    <SectionBadge icon={s.icon} color={s.color} size={32} />
                    <T style={{ flex: 1 }}>{describeAccess({ ...g, functionIds: g.functionIds }, s.name)}</T>
                  </Row>
                </Card>
              );
            })}
        </View>
      ) : (
        <View style={{ gap: space.sm }}>
          <T v="heading">What can {person.name.split(' ')[0]} see?</T>
          <AccessList wid={wid} sections={sections.data ?? []} functions={fns.data ?? []} grants={draft} setGrants={setDraft} targetSide={person.side} />
          <Button
            title={changed.length ? `Save ${changed.length} change${changed.length > 1 ? 's' : ''}` : 'No changes'}
            disabled={!changed.length}
            loading={save.isPending}
            onPress={async () => {
              try {
                await save.mutateAsync(changed as GrantInput[]);
                toast(`Updated ${person.name}'s access`);
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          />
        </View>
      )}

      {!isMe && canManageMember(toCtx(me), person) ? <Button title={`Remove ${person.name}`} kind="danger" icon="account-remove-outline" onPress={doRemove} /> : null}
    </Screen>
  );
}
