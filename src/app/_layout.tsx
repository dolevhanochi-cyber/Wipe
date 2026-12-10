import '@/global.css';

import { Heebo_400Regular } from '@expo-google-fonts/heebo/400Regular';
import { Heebo_500Medium } from '@expo-google-fonts/heebo/500Medium';
import { Heebo_700Bold } from '@expo-google-fonts/heebo/700Bold';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { SecularOne_400Regular } from '@expo-google-fonts/secular-one';
import { useFonts } from 'expo-font';
import { DefaultTheme, Redirect, Stack, ThemeProvider, usePathname } from 'expo-router';
import type { Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { DeletionChoice } from '@/components/account/DeletionChoice';
import { LocaleProvider, useLocale } from '@/components/i18n/LocaleProvider';
import { PAGE_GRADIENT } from '@/constants/colors';
import { colors } from '@/constants/theme';
import { peekDeleteReturn } from '@/lib/account-deletion';
import { authGate } from '@/lib/auth-gate';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

I18nManager.allowRTL(true);

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
    card: colors.background,
    text: colors.text,
    border: colors.border,
    primary: colors.text,
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Heebo_400Regular,
    Heebo_500Medium,
    Heebo_700Bold,
    SecularOne_400Regular,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  return (
    <GestureHandlerRootView style={styles.canvas}>
      <ThemeProvider value={navigationTheme}>
        <AuthProvider>
          <LocaleProvider>
            <LocaleFrame>
              <RootNavigator fontsReady={fontsLoaded || Boolean(fontError)} />
            </LocaleFrame>
          </LocaleProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function LocaleFrame({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  return (
    <View style={[styles.frame, { direction: locale === 'he' ? 'rtl' : 'ltr' }]}>{children}</View>
  );
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { ready, isAuthed, isRecovery, resetLinkError, pendingDeletion, deletionKnown } = useAuth();
  const { ready: localeReady } = useLocale();
  const pathname = usePathname();
  const resumeDelete = isAuthed && pathname !== '/delete-account' && peekDeleteReturn();
  const appReady = fontsReady && ready && localeReady;
  const gate = authGate({
    signedIn: isAuthed,
    recovery: isRecovery,
    linkError: Boolean(resetLinkError),
  });

  useEffect(() => {
    if (appReady) SplashScreen.hideAsync().catch(() => undefined);
  }, [appReady]);

  if (!appReady || (isAuthed && !deletionKnown)) {
    return <View style={styles.boot} />;
  }

  if (isAuthed && pendingDeletion && deletionKnown) return <DeletionChoice />;

  return (
    <>
      <StatusBar style="light" />
      {resumeDelete && pathname !== '/delete-account' ? (
        <Redirect href={'/delete-account' as Href} />
      ) : null}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="delete-account" />
        <Stack.Screen name="privacy" />
        <Stack.Protected guard={gate.showApp} redirectTo={gate.appRedirect as Href}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={gate.showRecovery} redirectTo={gate.recoveryRedirect as Href}>
          <Stack.Screen name="reset-password" />
        </Stack.Protected>
        <Stack.Protected guard={gate.showAuthScreens} redirectTo={gate.authScreensRedirect as Href}>
          <Stack.Screen name="welcome" />
          <Stack.Screen name="sign-up" />
          <Stack.Screen name="login" />
          <Stack.Screen name="forgot-password" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: colors.background,
    experimental_backgroundImage: PAGE_GRADIENT,
  },
  boot: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
