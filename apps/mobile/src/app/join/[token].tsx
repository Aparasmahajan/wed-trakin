import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { LoadingScreen, useCelebrate, useToast } from '../../components/motion';
import { Button, Card, Empty, Row, Screen, SidePill, T } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { pendingInvite } from '../../lib/invite';
import { ROLE_LABEL } from '../../lib/labels';
import { useAcceptInviteLink, useInvitePreview } from '../../lib/query';

/** Where an invite link lands. Works logged in or out. */
export default function Join() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { user } = useAuth();
  const preview = useInvitePreview(token);
  const accept = useAcceptInviteLink();
  const toast = useToast();
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState(false);

  if (preview.isLoading) return <LoadingScreen />;
  const p = preview.data;
  if (!p || p.expired) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Invite' }} />
        <Empty
          icon="link-variant-off"
          title={p ? 'This invite has expired' : 'This invite link is not valid any more'}
          body={p ? `Ask ${p.invitedByName ?? 'whoever invited you'} to send a new link.` : 'It may have been used already, or a newer link was sent. Ask for a new one.'}
          action={<Button title={user ? 'Go to my weddings' : 'Log in'} kind="secondary" onPress={() => router.replace(user ? '/' : '/login')} />}
        />
      </Screen>
    );
  }

  const join = async () => {
    if (!user) {
      // Remember the link through the login screen; the weddings screen finishes the join
      await pendingInvite.set(token);
      router.replace('/login');
      return;
    }
    setBusy(true);
    try {
      const r = await accept.mutateAsync(token);
      celebrate?.();
      router.replace(`/w/${r.weddingId}`);
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'You are invited' }} />
      <T v="title">{p.weddingTitle}</T>
      <Card style={{ gap: 10 }}>
        <T>
          {p.invitedByName ?? 'The family'} invited <T v="label">{p.name}</T> to help plan.
        </T>
        <Row gap={8}>
          <SidePill side={p.side} small />
          <T v="small" soft>
            {ROLE_LABEL[p.role]}
          </T>
        </Row>
      </Card>
      <T soft>{user ? `You're logged in as ${user.phone}. The invite is for the number ending ${p.phoneLast4}.` : `Log in with the number ending ${p.phoneLast4} to join.`}</T>
      <Button title={user ? 'Join wedding' : 'Log in to join'} icon="check" onPress={join} loading={busy} />
    </Screen>
  );
}
