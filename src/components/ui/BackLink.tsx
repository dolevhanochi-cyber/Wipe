import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, font } from '@/constants/theme';

export function BackLink({ href = '/welcome' as Href }: { href?: Href }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="חזרה"
      hitSlop={8}
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace(href);
      }}
      style={styles.back}
    >
      <Text style={styles.text}>חזרה</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    marginBottom: 12,
    paddingVertical: 4,
  },
  text: {
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
    writingDirection: 'rtl',
  },
});
