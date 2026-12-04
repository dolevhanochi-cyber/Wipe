import { Platform, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';

export function IosInstallHint() {
  if (Platform.OS !== 'web') return null;

  return (
    <View style={styles.box}>
      <Text style={styles.text}>
        כדי לקבל התראות באייפון, הוסיפו את Wipe למסך הבית: ב-Safari לחצו על כפתור השיתוף, ואז על
        ״הוסף למסך הבית״.
      </Text>
    </View>
  );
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
