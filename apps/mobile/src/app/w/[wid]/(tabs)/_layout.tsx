import { router, Tabs } from 'expo-router';
import { Icon, IconButton } from '../../../../components/ui';
import { font, useColors } from '../../../../lib/theme';

export default function WeddingTabs() {
  const c = useColors();
  const tab = (name: string, title: string, icon: string) => (
    <Tabs.Screen
      name={name}
      options={{
        title,
        ...(name === 'index' && { headerTitle: '' }),
        tabBarIcon: ({ color, focused }) => <Icon name={focused ? icon.replace("-outline", "") : icon} color={color as string} size={24} />,
      }}
    />
  );
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.paper },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: font.display, fontSize: 20, color: c.ink },
        headerTintColor: c.ink,
        headerLeft: () => <IconButton icon="swap-horizontal" label="Switch wedding" onPress={() => router.navigate('/')} />,
        headerLeftContainerStyle: { paddingLeft: 12 },
        tabBarActiveTintColor: c.marigoldDeep,
        tabBarInactiveTintColor: c.inkSoft,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: font.bodyBold, fontSize: 12 },
        sceneStyle: { backgroundColor: c.paper },
      }}
    >
      {tab('index', 'Home', 'home-outline')}
      {tab('functions', 'Functions', 'calendar-heart')}
      {tab('sections', 'Sections', 'view-grid-outline')}
      {tab('tasks', 'Tasks', 'checkbox-marked-circle-outline')}
      {tab('people', 'People', 'account-group-outline')}
    </Tabs>
  );
}
