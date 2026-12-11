import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';
import { shouldShowIosInstallHint } from '@/lib/ios-install';
import { INSTALL_CARD_KEY, markSeen, seen } from '@/lib/onboarding';

/**
 * The iPhone "add to home screen" line. F34: 14px in the text colour (AA), and once more as a
 * dismissible card on the own profile after sign-in (`card`).
 */
export function IosInstallHint({ card = false, visible }: { card?: boolean; visible?: boolean }) {
  const { t } = useTranslation();
  const [closed, setClosed] = useState(() => card && seen(INSTALL_CARD_KEY));
  if (!(visible ?? installHintVisible()) || closed) return null;

  return (
    <View style={card ? styles.card : styles.box} testID={card ? 'install-card' : 'install-hint'}>
      <Text style={styles.text}>{t('err.ios_install')}</Text>
      {card ? (
        <Pressable
          accessibilityRole="button"
          testID="install-card-close"
          onPress={() => {
            markSeen(INSTALL_CARD_KEY);
            setClosed(true);
          }}
          style={styles.close}
        >
          <Text style={styles.closeText}>{t('common.close')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function installHintVisible(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return shouldShowIosInstallHint({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    displayModeStandalone: standalone,
  });
}

const styles = StyleSheet.create({
  box: {
    marginTop: 18,
  },
  card: {
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.surfaceMuted,
    gap: 4,
  },
  text: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
  close: {
    alignSelf: 'flex-start',
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
  },
  closeText: {
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.link,
  },
});
