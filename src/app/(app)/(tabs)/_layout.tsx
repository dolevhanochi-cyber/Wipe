import { Tabs } from 'expo-router/js-tabs';

import { WipeTabBar } from '@/components/shell/WipeTabBar';
import { colors } from '@/constants/theme';

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <WipeTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'בית' }} />
      <Tabs.Screen name="search" options={{ title: 'חיפוש' }} />
      <Tabs.Screen name="leaderboard" options={{ title: 'לוחות מובילים' }} />
      <Tabs.Screen name="profile" options={{ title: 'פרופיל' }} />
    </Tabs>
  );
}
