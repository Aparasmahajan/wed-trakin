import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LoadingScreen } from '../components/motion';
import { Button, Card, Empty, ErrorNote, IconButton, Row, Screen, SidePill, Spacer, T } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useWeddings } from '../lib/query';

const roleLabel = { owner: 'Owner', co_owner: 'Co-owner', side_admin: 'Side lead', member: 'Helper' } as const;

export default function Weddings() {
  const { user, logout } = useAuth();
  const q = useWeddings();

  // One wedding? Go straight in.
  useEffect(() => {
    if (q.data?.length === 1) router.replace(`/w/${q.data[0]!.id}`);
  }, [q.data]);

  if (q.isLoading || q.data?.length === 1) return <LoadingScreen />;
  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <IconButton icon="logout" label="Log out" onPress={logout} /> }} />
      <T v="title">Namaste, {user?.name?.split(' ')[0]}</T>
      {q.error ? <ErrorNote error={q.error} onRetry={q.refetch} /> : null}
      {q.data?.length === 0 ? (
        <Empty
          icon="flower-outline"
          title="No weddings yet"
          body="Start one for your family, or ask whoever is planning to invite your phone number."
          action={<Button title="Start a wedding" icon="plus" onPress={() => router.push('/new-wedding')} />}
        />
      ) : (
        <>
          {q.data?.map((w, i) => (
            <Animated.View key={w.id} entering={FadeInDown.delay(i * 50).duration(200)}>
              <Card onPress={() => router.push(`/w/${w.id}`)} style={{ gap: 6 }}>
                <T v="heading">{w.title}</T>
                <Row>
                  <SidePill side={w.mySide} small />
                  <T v="small" soft>
                    {roleLabel[w.myRole]}
                    {w.date ? ` · ${new Date(w.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </T>
                  <Spacer />
                </Row>
              </Card>
            </Animated.View>
          ))}
          <Button title="Start another wedding" kind="secondary" icon="plus" onPress={() => router.push('/new-wedding')} />
        </>
      )}
    </Screen>
  );
}
