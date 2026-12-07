import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { PendingInviteDTO } from '@shaadi/core';
import { LoadingScreen, useCelebrate, useToast } from '../components/motion';
import { Button, Card, Empty, ErrorNote, IconButton, Row, Screen, SidePill, Spacer, T } from '../components/ui';
import { useAuth } from '../lib/auth';
import { pendingInvite } from '../lib/invite';
import { ROLE_LABEL } from '../lib/labels';
import { useAcceptInvite, useAcceptInviteLink, useDeclineInvite, useMyInvites, useWeddings } from '../lib/query';

function InviteCard({ inv }: { inv: PendingInviteDTO }) {
  const accept = useAcceptInvite();
  const decline = useDeclineInvite();
  const toast = useToast();
  const celebrate = useCelebrate();
  const join = async () => {
    try {
      const r = await accept.mutateAsync(inv.id);
      celebrate?.();
      router.push(`/w/${r.weddingId}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  const no = () => decline.mutate(inv.id, { onSuccess: () => toast('Invite declined'), onError: (e) => toast(e.message, 'error') });
  return (
    <Card style={{ gap: 8 }}>
      <T v="heading">{inv.weddingTitle}</T>
      <Row gap={8}>
        <SidePill side={inv.side} small />
        <T v="small" soft>
          {ROLE_LABEL[inv.role]}
          {inv.invitedByName ? ` · invited by ${inv.invitedByName}` : ''}
        </T>
      </Row>
      <Row gap={8}>
        <Button title="Join" icon="check" onPress={join} loading={accept.isPending} style={{ flex: 1 }} />
        <Button title="Decline" kind="ghost" onPress={no} loading={decline.isPending} />
      </Row>
    </Card>
  );
}

export default function Weddings() {
  const { user, logout } = useAuth();
  const q = useWeddings();
  const invites = useMyInvites();
  const acceptLink = useAcceptInviteLink();
  const toast = useToast();
  // Came here from an invite link via the login screen? Finish joining first.
  const [linkChecked, setLinkChecked] = useState(false);

  useEffect(() => {
    (async () => {
      const token = await pendingInvite.get();
      if (token) {
        await pendingInvite.clear();
        try {
          const r = await acceptLink.mutateAsync(token);
          router.replace(`/w/${r.weddingId}`);
          return;
        } catch (e) {
          toast((e as Error).message, 'error');
        }
      }
      setLinkChecked(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One wedding and nothing waiting? Go straight in.
  const goStraightIn = linkChecked && q.data?.length === 1 && invites.data?.length === 0;
  useEffect(() => {
    if (goStraightIn) router.replace(`/w/${q.data![0]!.id}`);
  }, [goStraightIn, q.data]);

  if (!linkChecked || q.isLoading || invites.isLoading || goStraightIn) return <LoadingScreen />;
  const pending = invites.data ?? [];
  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <IconButton icon="logout" label="Log out" onPress={logout} /> }} />
      <T v="title">Namaste, {user?.name?.split(' ')[0]}</T>
      {q.error ? <ErrorNote error={q.error} onRetry={q.refetch} /> : null}
      {pending.length ? (
        <>
          <T v="heading">Invitations</T>
          {pending.map((inv) => (
            <InviteCard key={inv.id} inv={inv} />
          ))}
        </>
      ) : null}
      {q.data?.length === 0 ? (
        pending.length ? null : (
          <Empty
            icon="flower-outline"
            title="No weddings yet"
            body="Start one for your family, or ask whoever is planning to send you an invite link."
            action={<Button title="Start a wedding" icon="plus" onPress={() => router.push('/new-wedding')} />}
          />
        )
      ) : (
        <>
          {pending.length ? <T v="heading">Your weddings</T> : null}
          {q.data?.map((w, i) => (
            <Animated.View key={w.id} entering={FadeInDown.delay(i * 50).duration(200)}>
              <Card onPress={() => router.push(`/w/${w.id}`)} style={{ gap: 6 }}>
                <T v="heading">{w.title}</T>
                <Row>
                  <SidePill side={w.mySide} small />
                  <T v="small" soft>
                    {ROLE_LABEL[w.myRole]}
                    {w.date ? ` · ${new Date(w.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </T>
                  <Spacer />
                </Row>
              </Card>
            </Animated.View>
          ))}
        </>
      )}
      {q.data?.length || pending.length ? <Button title="Start another wedding" kind="secondary" icon="plus" onPress={() => router.push('/new-wedding')} /> : null}
    </Screen>
  );
}
