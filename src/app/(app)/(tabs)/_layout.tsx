import { useTranslation } from 'react-i18next';
import { Tabs } from 'expo-router/js-tabs';

import { WipeTabBar } from '@/components/shell/WipeTabBar';
import { colors } from '@/constants/theme';

export default function TabLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      tabBar={(props) => <WipeTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('nav.home') }} />
      <Tabs.Screen name="discover" options={{ title: t('nav.discover') }} />
      <Tabs.Screen name="stars" options={{ title: t('nav.stars') }} />
      <Tabs.Screen name="notifications" options={{ title: t('nav.notifications') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile') }} />
      <Tabs.Screen name="upload" options={{ href: null }} />
      <Tabs.Screen name="search" options={{ href: null }} />
      <Tabs.Screen name="leaderboard" options={{ href: null }} />
      <Tabs.Screen name="favorites" options={{ href: null }} />
    </Tabs>
  );
}
