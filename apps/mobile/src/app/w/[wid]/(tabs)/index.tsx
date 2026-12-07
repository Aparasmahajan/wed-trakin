import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Svg, Circle } from 'react-native-svg';
import { LoadingScreen, Toran } from '../../../../components/motion';
import { Button, Card, ErrorNote, Fab, Icon, Money, Row, SectionBadge, SidePill, Spacer, T } from '../../../../components/ui';
import { daysUntil, fmtDate, useMe } from '../../../../lib/hooks';
import { useDashboard, useSections } from '../../../../lib/query';
import { space, useColors } from '../../../../lib/theme';

/** Donut: paid (mehendi) and committed (marigold) against the budget. */
function BudgetRing({ budget, committed, paid, size = 132 }: { budget: number; committed: number; paid: number; size?: number }) {
  const c = useColors();
  const r = size / 2 - 10;
  const circ = 2 * Math.PI * r;
  const base = Math.max(budget, committed, 1);
  const seg = (v: number) => Math.min(1, v / base) * circ;
  return (
    // Rotate the whole ring so arcs start at 12 o'clock (per-circle origin breaks on web)
    <Svg width={size} height={size} accessibilityLabel="Budget ring" style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.line} strokeWidth={14} fill="none" />
      {committed > 0 ? <Circle cx={size / 2} cy={size / 2} r={r} stroke={committed > budget && budget > 0 ? c.sindoor : c.marigold} strokeWidth={14} fill="none" strokeDasharray={`${seg(committed)} ${circ}`} strokeLinecap="round" /> : null}
      {paid > 0 ? <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.mehendi} strokeWidth={14} fill="none" strokeDasharray={`${seg(paid)} ${circ}`} strokeLinecap="round" /> : null}
    </Svg>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number | null }) {
  return (
    <Row gap={8}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      <T v="small" soft style={{ width: 82 }}>
        {label}
      </T>
      <Money paise={value} compact />
    </Row>
  );
}

export default function Home() {
  const c = useColors();
  const { wid, wedding, me, isOwnerish } = useMe();
  const dash = useDashboard(wid);
  const sections = useSections(wid);

  if (!wedding || dash.isLoading) return <LoadingScreen label="Opening the diary…" />;
  const d = dash.data;
  const days = daysUntil(wedding.date);
  const writable = sections.data?.filter((s) => s.type === 'expense' && (s.access.level === 'write' || s.access.level === 'manage')) ?? [];

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={dash.isRefetching} onRefresh={() => { dash.refetch(); sections.refetch(); }} tintColor={c.marigold} />}
      >
        {/* Couple header */}
        <View style={{ alignItems: 'center', gap: 6 }}>
          <T v="display" style={{ textAlign: 'center' }}>
            {wedding.title}
          </T>
          <Toran width={280} />
          <Row gap={8}>
            {days != null ? (
              <View style={{ backgroundColor: c.marigold, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4 }}>
                <T v="label" color={c.onMarigold}>
                  {days > 1 ? `${days} days to go` : days === 1 ? 'Tomorrow!' : days === 0 ? 'Shubh Vivah — today!' : 'Married 🌼'}
                </T>
              </View>
            ) : null}
            {me ? <SidePill side={me.side} /> : null}
          </Row>
          {wedding.date ? (
            <T v="small" soft>
              {fmtDate(wedding.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              {wedding.city ? ` · ${wedding.city}` : ''}
            </T>
          ) : null}
        </View>

        {dash.error ? <ErrorNote error={dash.error} onRetry={dash.refetch} /> : null}

        {/* Money */}
        {d ? (
          <Animated.View entering={FadeInDown.duration(220)}>
            <Card>
              <Row gap={space.lg} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
                <BudgetRing budget={d.totalBudget ?? 0} committed={d.committed} paid={d.paid} />
                <View style={{ gap: 8, flexGrow: 1, minWidth: 180 }}>
                  <T v="small" soft>
                    {isOwnerish ? 'Wedding money' : 'Money you can see'}
                  </T>
                  <Money paise={d.paid} v="moneyLg" color={c.mehendi} />
                  <T v="small" soft style={{ marginTop: -6 }}>
                    paid so far
                  </T>
                  <Legend color={c.marigold} label="Committed" value={d.committed} />
                  {d.totalBudget != null ? <Legend color={c.line} label="Budget" value={d.totalBudget} /> : null}
                  {d.totalBudget != null && d.committed > d.totalBudget ? (
                    <T v="small" color={c.sindoor}>
                      Over budget by <Money paise={d.committed - d.totalBudget} compact color={c.sindoor} v="small" />
                    </T>
                  ) : null}
                </View>
              </Row>
            </Card>
          </Animated.View>
        ) : null}

        {/* Dues */}
        {d?.upcomingDues.length ? (
          <Animated.View entering={FadeInDown.delay(60).duration(220)} style={{ gap: space.sm }}>
            <T v="heading">Payments due soon</T>
            {d.upcomingDues.map((u) => {
              const left = daysUntil(u.dueDate) ?? 0;
              return (
                <Card key={u.entryId} onPress={() => router.push(`/w/${wid}/entry/${u.entryId}`)} accent={left < 0 ? c.sindoor : c.haldi}>
                  <Row>
                    <View style={{ flex: 1 }}>
                      <T v="label">{u.title}</T>
                      <T v="small" color={left < 0 ? c.sindoor : c.inkSoft}>
                        {left < 0 ? `Overdue since ${fmtDate(u.dueDate)}` : left === 0 ? 'Due today' : `Due ${fmtDate(u.dueDate)}`}
                      </T>
                    </View>
                    <Money paise={u.balance} />
                  </Row>
                </Card>
              );
            })}
          </Animated.View>
        ) : null}

        {/* Quick stats */}
        <Row gap={space.md}>
          <Card style={{ flex: 1 }} onPress={() => router.push(`/w/${wid}/tasks`)}>
            <Icon name="checkbox-marked-circle-outline" color={c.mehendi} />
            <T v="title">{d?.myOpenTasks ?? 0}</T>
            <T v="small" soft>
              tasks for you
            </T>
          </Card>
          <Card style={{ flex: 1 }} onPress={() => router.push(`/w/${wid}/activity`)}>
            <Icon name="history" color={c.peacock} />
            <T v="label" style={{ marginTop: 6 }}>
              What changed
            </T>
            <T v="small" soft>
              recent activity
            </T>
          </Card>
        </Row>

        {/* By function */}
        {d?.byFunction.length ? (
          <View style={{ gap: space.sm }}>
            <T v="heading">Spend by function</T>
            <Card style={{ gap: 12 }}>
              {d.byFunction.slice(0, 8).map((f) => (
                <Row key={f.functionId ?? 'general'}>
                  <T style={{ flex: 1 }}>{f.name}</T>
                  <Money paise={f.paid} compact color={c.mehendi} />
                  <T v="small" soft>
                    of
                  </T>
                  <Money paise={f.committed} compact />
                </Row>
              ))}
            </Card>
          </View>
        ) : null}

        {/* Sections shortcut */}
        {sections.data?.length ? (
          <View style={{ gap: space.sm }}>
            <Row>
              <T v="heading">Your sections</T>
              <Spacer />
              <Button title="All" kind="ghost" small onPress={() => router.push(`/w/${wid}/sections`)} />
            </Row>
            <Row gap={10} style={{ flexWrap: 'wrap' }}>
              {sections.data.slice(0, 6).map((s) => (
                <Card key={s.id} onPress={() => router.push(`/w/${wid}/section/${s.id}`)} style={{ flexBasis: '31%', flexGrow: 0, minWidth: 100, padding: 12, gap: 6, alignItems: 'flex-start' }}>
                  <SectionBadge icon={s.icon} color={s.color} size={34} />
                  <T v="label" numberOfLines={1}>
                    {s.name}
                  </T>
                </Card>
              ))}
            </Row>
          </View>
        ) : null}
      </ScrollView>
      {writable.length ? <Fab label="Expense" onPress={() => router.push({ pathname: '/w/[wid]/add-entry', params: { wid } })} /> : null}
    </SafeAreaView>
  );
}
