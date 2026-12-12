import { useTranslation } from 'react-i18next';
import { Tabs } from 'expo-router/js-tabs';

import { WipeTabBar } from '@/components/shell/WipeTabBar';
import { colors } from '@/constants/theme';

export default function TabLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      tabBar={(props) => <WipeTabBar {...props} />}
      // v7.8a item 2: back from /u/<name> returns to the screen that opened it, not to the first tab.
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('nav.home') }} />
      <Tabs.Screen name="discover" options={{ title: t('nav.discover') }} />
      <Tabs.Screen name="stars" options={{ title: t('nav.stars') }} />
      <Tabs.Screen name="notifications" options={{ title: t('nav.notifications') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile') }} />
      <Tabs.Screen name="upload" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="leaderboard" />
      <Tabs.Screen name="favorites" />
      <Tabs.Screen name="settings" />
      {/* v7.8a item 2: someone else's profile keeps the bottom bar, with "פרופיל" lit (WipeTabBar). */}
      <Tabs.Screen name="u/[username]" />
    </Tabs>
  );
}
