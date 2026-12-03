import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ConfigNotice } from '@/components/ConfigNotice';
import { IosInstallHint } from '@/components/IosInstallHint';
import { ToiletRoll } from '@/components/logo/ToiletRoll';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font } from '@/constants/theme';

export default function WelcomeScreen() {
  const { configStatus, preview, enterPreview } = useAuth();

  useEffect(() => {
    if (preview) router.replace('/' as Href);
  }, [preview]);

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.word}>Wipe</Text>
        <ToiletRoll size={210} />
        <Text style={styles.slogan}>Would you wipe?{'\n'}Do you like? If not – wipe.</Text>
      </View>
      <ConfigNotice />
      <Button
        label="הרשמה"
        testID="welcome-signup"
        onPress={() => router.push('/sign-up' as Href)}
      />
      <View style={styles.gap} />
      <Button
        label="כניסה"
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
          <Text style={styles.previewText}>תצוגה מקדימה של הממשק</Text>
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
  word: {
    fontFamily: font.bold,
    fontSize: 52,
    letterSpacing: -1.2,
    color: colors.text,
    marginBottom: 4,
    writingDirection: 'ltr',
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
