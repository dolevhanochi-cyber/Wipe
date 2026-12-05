import { Redirect, Stack, usePathname } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { TopBar } from '@/components/shell/TopBar';
import { colors, font, rtlText } from '@/constants/theme';
import { shouldOpenAvatar } from '@/lib/auth-gate';

function hidesPlus(pathname: string): boolean {
  return (
    pathname === '/upload' ||
    pathname.endsWith('/upload') ||
    pathname === '/admin' ||
    pathname.endsWith('/admin') ||
    pathname === '/settings' ||
    pathname.startsWith('/settings/') ||
    pathname.endsWith('/settings') ||
    pathname === '/delete-account' ||
    pathname.endsWith('/delete-account')
  );
}

export default function AppLayout() {
  const { t } = useTranslation();
  const { preview, needsAvatar } = useAuth();
  const pathname = usePathname();
  const avatarStep = pathname === '/avatar' || pathname.endsWith('/avatar');

  if (shouldOpenAvatar(needsAvatar, pathname)) {
    return <Redirect href={'/avatar' as Href} />;
  }

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.top}>
        {avatarStep ? null : <TopBar showUpload={!hidesPlus(pathname)} />}
      </SafeAreaView>
      {preview && !avatarStep ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{t('err.preview_banner')}</Text>
        </View>
      ) : null}
      <View style={styles.body}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  top: {
    backgroundColor: colors.background,
  },
  banner: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  bannerText: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.text,
  },
  body: {
    flex: 1,
  },
});
