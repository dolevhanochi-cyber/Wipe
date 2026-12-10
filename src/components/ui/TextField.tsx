import { forwardRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';

type Props = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  secureTextEntry?: boolean;
  latin?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric';
  autoComplete?: 'username' | 'email' | 'password' | 'password-new' | 'off';
  textContentType?: 'username' | 'emailAddress' | 'password' | 'newPassword' | 'none';
  testID?: string;
};

export const TextField = forwardRef<ComponentRef<typeof TextInput>, Props>(function TextField(
  {
    label,
    value,
    onChangeText,
    error,
    secureTextEntry = false,
    latin = false,
    keyboardType = 'default',
    autoComplete = 'off',
    textContentType = 'none',
    testID,
  },
  ref,
) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoComplete={autoComplete}
        textContentType={textContentType}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        ref={ref}
        testID={testID}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, latin ? styles.latin : styles.rtl, error ? styles.inputError : null, focused && styles.focused]}
        placeholderTextColor={colors.textPlaceholder}
      />
      {error ? (
        <Text style={styles.error} testID={testID ? `${testID}-error` : undefined}>
          {error}
        </Text>
      ) : null}
    </View>
  );
});

export function FormErrorSummary({ visible }: { visible: boolean }) {
  const { t } = useTranslation();
  if (!visible) return null;
  return <Text style={styles.summary}>{t('err.form_errors')}</Text>;
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 14,
  },
  label: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.text,
    marginBottom: 6,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontFamily: font.regular,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.sunken,
  },
  inputError: {
    borderColor: colors.downText,
  },
  rtl: {
    ...rtlText,
  },
  latin: {
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  focused: {
    borderColor: colors.focus,
  },
  error: {
    ...rtlText,
    marginTop: 6,
    fontFamily: font.bold,
    fontSize: 13,
    color: colors.unlike,
  },
  summary: {
    ...rtlText,
    marginBottom: 12,
    fontFamily: font.bold,
    fontSize: 14,
    lineHeight: 21,
    color: colors.unlike,
  },
});
