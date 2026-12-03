import { StyleSheet, Text, View } from 'react-native';

import { colors, font } from '@/constants/theme';

export default function HomeScreen() {
  return (
    <View style={styles.screen} accessibilityLabel="פיד">
      <Text style={styles.hint}>התמונות יופיעו כאן</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  hint: {
    fontFamily: font.regular,
    fontSize: 16,
    color: colors.faint,
    writingDirection: 'rtl',
  },
});
