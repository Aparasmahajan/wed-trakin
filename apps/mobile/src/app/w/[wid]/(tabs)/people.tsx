import { router } from 'expo-router';
import { Alert, Platform, RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SIDES, type MemberDTO } from '@shaadi/core';
import { canManageMember } from '@shaadi/permissions';
import { LoadingScreen, useToast } from '../../../../components/motion';
import { Button, Card, ErrorNote, Icon, Pill, Row, T } from '../../../../components/ui';
import { useAuth } from '../../../../lib/auth';
import { ROLE_LABEL } from '../../../../lib/labels';
import { toCtx, useMe } from '../../../../lib/hooks';
import { useMembers } from '../../../../lib/query';
import { sideColor, sideLabel, space, tint, useColors } from '../../../../lib/theme';


function Avatar({ m }: { m: MemberDTO }) {
  const c = useColors();
  const color = c[sideColor[m.side]];
  const initials = m.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tint(color, 0.16), alignItems: 'center', justifyContent: 'center' }}>
      <T v="label" color={color}>
        {initials}
      </T>
    </View>
  );
}

export default function People() {
  const c = useColors();
  const { wid, me, isOwnerish, isSideAdmin } = useMe();
  const { logout, logoutOthers } = useAuth();
  const toast = useToast();
  const q = useMembers(wid);
  if (q.isLoading) return <LoadingScreen />;

  const canInviteAny = isOwnerish || isSideAdmin;
  const bySide = SIDES.map((side) => ({ side, people: (q.data ?? []).filter((m) => m.side === side) })).filter((g) => g.people.length);

  return (
    <ScrollView
      style={{ backgroundColor: c.paper }}
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.marigold} />}
    >
      {q.error ? <ErrorNote error={q.error} onRetry={q.refetch} /> : null}
      {canInviteAny ? (
        <Button title={isSideAdmin ? `Invite a helper from the ${sideLabel[me!.side].toLowerCase()}` : 'Invite someone'} icon="account-plus-outline" onPress={() => router.push(`/w/${wid}/invite`)} />
      ) : null}

      {bySide.map(({ side, people }, gi) => (
        <Animated.View key={side} entering={FadeInDown.delay(gi * 60).duration(200)} style={{ gap: space.sm }}>
          <Row gap={8}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c[sideColor[side]] }} />
            <T v="heading">{sideLabel[side]}</T>
            <T soft>· {people.length}</T>
          </Row>
          {people.map((m) => {
            const manageable = me ? canManageMember(toCtx(me), m) : false;
            const isMe = m.id === me?.id;
            return (
              <Card key={m.id} onPress={manageable || isMe ? () => router.push(`/w/${wid}/person/${m.id}`) : undefined}>
                <Row>
                  <Avatar m={m} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="label">
                      {m.name}
                      {isMe ? ' (you)' : ''}
                    </T>
                    <Row gap={6}>
                      <Pill text={ROLE_LABEL[m.role]} color={m.role === 'member' ? c.inkSoft : c.marigoldDeep} small />
                      {m.status === 'invited' ? (
                        m.inviteExpiresAt && new Date(m.inviteExpiresAt) < new Date() ? (
                          <Pill text="Invite expired" color={c.sindoor} small icon="email-alert-outline" />
                        ) : (
                          <Pill text="Invited" color={c.peacock} small icon="email-outline" />
                        )
                      ) : null}
                    </Row>
                  </View>
                  {manageable ? <Icon name="chevron-right" color={c.inkSoft} /> : null}
                </Row>
              </Card>
            );
          })}
        </Animated.View>
      ))}

      <Button title="Log out" kind="ghost" icon="logout" onPress={logout} />
      <Button
        title="Log out on other devices"
        kind="ghost"
        icon="cellphone-remove"
        onPress={() => {
          const go = () =>
            logoutOthers()
              .then((n) => toast(n ? `Logged out on ${n} other device${n === 1 ? '' : 's'}` : 'No other devices were logged in'))
              .catch((e: Error) => toast(e.message, 'error'));
          if (Platform.OS === 'web') {
            if (globalThis.confirm?.('Log out on every other phone and browser?')) go();
          } else Alert.alert('Log out on other devices?', 'Every other phone and browser using your number will need to log in again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: go }]);
        }}
      />
    </ScrollView>
  );
}
