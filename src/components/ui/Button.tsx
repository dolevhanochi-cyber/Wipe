import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { GOLD_BUTTON_GRADIENT, GOLD_BUTTON_SHADOW } from '@/constants/colors';
import { colors, font } from '@/constants/theme';

type Props = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  testID,
}: Props) {
  const inactive = disabled || loading;
  const primary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={() => {
        onPress();
      }}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.secondary,
        disabled && !loading ? styles.disabled : inactive && styles.inactive,
        pressed && !inactive && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? colors.ink : colors.text} />
      ) : (
        <Text
          style={[
            styles.label,
            primary ? styles.primaryLabel : styles.secondaryLabel,
            disabled && styles.disabledLabel,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  primary: {
    backgroundColor: colors.gold,
    experimental_backgroundImage: GOLD_BUTTON_GRADIENT,
    boxShadow: GOLD_BUTTON_SHADOW,
  },
  secondary: {
    backgroundColor: colors.unlikePill,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,.18)',
  },
  /** Theme B disabled: exempt from AA, keeps 3:1. */
  disabled: {
    backgroundColor: colors.disabledFill,
    experimental_backgroundImage: 'none',
    boxShadow: 'none',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,.14)',
  },
  disabledLabel: {
    color: colors.textDisabled,
  },
  inactive: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.75,
  },
  label: {
    fontFamily: font.bold,
    fontSize: 17,
    writingDirection: 'rtl',
  },
  primaryLabel: {
    color: colors.ink,
  },
  secondaryLabel: {
    color: colors.text,
  },
});
