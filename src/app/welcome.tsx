import { Image } from 'expo-image';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ConfigNotice } from '@/components/ConfigNotice';
import { IosInstallHint } from '@/components/IosInstallHint';
import { Wordmark } from '@/components/logo/Wordmark';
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
        <Wordmark width={168} />
        <Image
          source={require('@/assets/brand/mascot-dark.png')}
          style={styles.mascot}
          contentFit="contain"
        />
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
  mascot: {
    width: 180,
    height: 180,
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
