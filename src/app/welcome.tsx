import { Image } from 'expo-image';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ConfigNotice } from '@/components/ConfigNotice';
import { IosInstallHint } from '@/components/IosInstallHint';
import { Wordmark } from '@/components/logo/Wordmark';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font, rtlText } from '@/constants/theme';

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const { configStatus, preview, enterPreview, resetLinkError } = useAuth();

  useEffect(() => {
    if (preview) router.replace('/' as Href);
  }, [preview]);

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.hero}>
        <Wordmark width={168} />
        <Image
          alt=""
          accessibilityLabel=""
          source={require('@/assets/brand/mascot.webp')}
          style={styles.mascot}
          contentFit="contain"
        />
        <Text style={styles.slogan}>Would you wipe?{'\n'}Do you like? If not – wipe.</Text>
        <Text style={styles.how} testID="welcome-how">
          {t('splash.how')}
        </Text>
      </View>
      {resetLinkError ? (
        <Text style={styles.linkError} testID="auth-link-error">
          {resetLinkError}
        </Text>
      ) : null}
      <ConfigNotice />
      <Button
        label={t('splash.signup')}
        testID="welcome-signup"
        onPress={() => router.push('/sign-up' as Href)}
      />
      <View style={styles.gap} />
      <Button
        label={t('splash.login')}
        variant="secondary"
        testID="welcome-login"
        onPress={() => router.push('/login' as Href)}
      />
      {configStatus !== 'ready' ? (
        <Pressable
          accessibilityRole="button"
          testID="welcome-preview"
          onPress={enterPreview}
          style={styles.preview}
        >
          <Text style={styles.previewText}>{t('err.preview_ui')}</Text>
        </Pressable>
      ) : null}
      <IosInstallHint />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    justifyContent: 'flex-end',
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 340,
    paddingBottom: 12,
  },
  mascot: {
    width: 180,
    height: 180,
    marginTop: 8,
  },
  linkError: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.unlike,
    marginBottom: 12,
  },
  how: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    textAlign: 'center',
    marginTop: 8,
  },
  slogan: {
    marginTop: 16,
    textAlign: 'center',
    writingDirection: 'ltr',
    color: colors.muted,
    fontFamily: font.medium,
    fontSize: 16,
    lineHeight: 24,
  },
  gap: {
    height: 12,
  },
  preview: {
    alignSelf: 'center',
    marginTop: 16,
    paddingVertical: 6,
  },
  previewText: {
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.muted,
    writingDirection: 'rtl',
  },
});
