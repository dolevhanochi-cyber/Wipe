import { Platform, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';
import { shouldShowIosInstallHint } from '@/lib/ios-install';

export function IosInstallHint() {
  if (!installHintVisible()) return null;

  return (
    <View style={styles.box}>
      <Text style={styles.text}>
        כדי לקבל התראות באייפון, הוסיפו את Wipe למסך הבית: ב-Safari לחצו על כפתור השיתוף, ואז על
        ״הוסף למסך הבית״.
      </Text>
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
  text: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
});
