import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { colors, font, rtlText } from '@/constants/theme';
import { configMessage } from '@/lib/env';

export function ConfigNotice() {
  const { configStatus } = useAuth();
  if (configStatus === 'ready') return null;

  return (
    <View style={styles.box}>
      <Text style={styles.text}>{configMessage(configStatus)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  text: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
});
