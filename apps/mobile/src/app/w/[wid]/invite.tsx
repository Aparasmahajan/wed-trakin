import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Share, Switch, View } from 'react-native';
import { SIDES, type GrantInput, type Role, type Side } from '@shaadi/core';
import { canInvite } from '@shaadi/permissions';
import { AccessList, type DraftGrant } from '../../../components/AccessEditor';
import { LoadingScreen, useToast } from '../../../components/motion';
import { Button, Card, Chips, Field, Row, Screen, T } from '../../../components/ui';
import { useMe } from '../../../lib/hooks';
import { useFunctions, useInvite, useSections } from '../../../lib/query';
import { sideLabel, space, useColors } from '../../../lib/theme';

const ROLE_LABELS: Record<Exclude<Role, 'owner'>, string> = { co_owner: 'Co-owner', side_admin: 'Side lead', member: 'Helper' };
const ROLE_HELP: Record<Exclude<Role, 'owner'>, string> = {
  co_owner: 'Can do everything you can, except delete the wedding.',
  side_admin: 'Runs their side: invites helpers and decides who sees what in the sections you give them.',
  member: 'Sees and edits only what you share below.',
};

export default function Invite() {
  const c = useColors();
  const { wid, wedding, ctx, me, isOwnerish } = useMe();
  const sections = useSections(wid);
  const fns = useFunctions(wid);
  const invite = useInvite(wid);
  const toast = useToast();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Exclude<Role, 'owner'>>('member');
  const [side, setSide] = useState<Side>(me?.side ?? 'bride');
  const [adminAll, setAdminAll] = useState(true);
  const [adminSections, setAdminSections] = useState<string[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [grants, setGrants] = useState<Record<string, DraftGrant>>({});

  if (!ctx || sections.isLoading) return <LoadingScreen />;
  const roles = (['member', 'side_admin', 'co_owner'] as const).filter((r) => canInvite(ctx, r, side) || (isOwnerish && r !== 'co_owner'));
  const sides = SIDES.filter((s) => isOwnerish || s === me?.side);
  const publicSections = (sections.data ?? []).filter((s) => !s.isPrivate);

  const send = async () => {
    try {
      const list: GrantInput[] = role === 'member' ? Object.values(grants).filter((g) => g.level !== 'none') : [];
      const m = await invite.mutateAsync({
        name: name.trim(),
        phone,
        role,
        side,
        adminSections: role === 'side_admin' ? (adminAll ? 'all' : adminSections) : undefined,
        canCreateSections: role === 'side_admin' ? canCreate : undefined,
        grants: list,
      });
      const msg = `Namaste ${m.name}! You've been added to "${wedding?.title}" on Shaadi Ledger to help plan 🌼 Log in with ${m.phone ?? 'your phone number'} to join.`;
      if (Platform.OS === 'web') {
        toast(`${m.name} invited`);
        // Opens WhatsApp Web (or the desktop app) with the message ready to send
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
      } else {
        const wa = `whatsapp://send?text=${encodeURIComponent(msg)}`;
        if (await Linking.canOpenURL(wa).catch(() => false)) await Linking.openURL(wa);
        else await Share.share({ message: msg });
      }
      router.back();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <Screen>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Mamta Aunty" autoFocus />
      <Field label="Phone number" value={phone} onChangeText={setPhone} placeholder="98765 43210" keyboardType="phone-pad" hint="They'll log in with this number" />

      {sides.length > 1 ? (
        <View style={{ gap: 8 }}>
          <T v="label">Which side?</T>
          <Chips options={sides} value={side} onChange={setSide} labels={sideLabel} />
        </View>
      ) : null}

      {roles.length > 1 ? (
        <View style={{ gap: 8 }}>
          <T v="label">Role</T>
          <Chips options={roles} value={role} onChange={setRole} labels={ROLE_LABELS} />
          <T v="small" soft>
            {ROLE_HELP[role]}
          </T>
        </View>
      ) : null}

      {role === 'side_admin' ? (
        <Card style={{ gap: space.md }}>
          <Row>
            <T v="label" style={{ flex: 1 }}>
              Manages all shared sections
            </T>
            <Switch value={adminAll} onValueChange={setAdminAll} trackColor={{ true: c.mehendi, false: c.line }} thumbColor={c.card} />
          </Row>
          {!adminAll ? (
            <Chips
              options={publicSections.map((s) => s.id)}
              value={null}
              labels={Object.fromEntries(publicSections.map((s) => [s.id, `${adminSections.includes(s.id) ? '✓ ' : ''}${s.name}`]))}
              onChange={(id) => setAdminSections((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))}
            />
          ) : (
            <T v="small" soft>
              Private sections (Jewellery, Gifts, Shagun) stay with you unless you share them separately.
            </T>
          )}
          <Row>
            <T v="label" style={{ flex: 1 }}>
              Can create new sections
            </T>
            <Switch value={canCreate} onValueChange={setCanCreate} trackColor={{ true: c.mehendi, false: c.line }} thumbColor={c.card} />
          </Row>
        </Card>
      ) : null}

      {role === 'member' ? (
        <View style={{ gap: space.sm }}>
          <T v="heading">What can they see?</T>
          <T v="small" soft>
            Tap a section to give access. You can change this any time.
          </T>
          <AccessList wid={wid} sections={sections.data ?? []} functions={fns.data ?? []} grants={grants} setGrants={setGrants} targetSide={side} />
        </View>
      ) : null}

      <Button title="Invite on WhatsApp" icon="whatsapp" onPress={send} loading={invite.isPending} disabled={!name.trim() || phone.replace(/\D/g, '').length < 10} />
    </Screen>
  );
}
