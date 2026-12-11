import { forwardRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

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
  /** F16: a fixed help line under the field, shown before any error. */
  hint?: string;
  /** F15/F31: a show/hide button for a password field. */
  revealable?: boolean;
  /** F15: a placeholder such as the date format. */
  placeholder?: string;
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
    hint,
    revealable = false,
    placeholder,
  },
  ref,
) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const hidden = secureTextEntry && !(revealable && shown);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={hidden}
        placeholder={placeholder}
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
      {revealable && secureTextEntry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ checked: shown }}
          accessibilityLabel={t(shown ? 'auth.hide_password' : 'auth.show_password')}
          onPress={() => setShown((value) => !value)}
          style={styles.reveal}
          testID={testID ? `${testID}-reveal` : undefined}
        >
          <Text style={styles.revealText}>{t(shown ? 'auth.hide_password' : 'auth.show_password')}</Text>
        </Pressable>
      ) : null}
      {hint ? (
        <Text style={styles.hint} testID={testID ? `${testID}-hint` : undefined}>
          {hint}
        </Text>
      ) : null}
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
    borderWidth: 2,
  },
  reveal: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  revealText: {
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.link,
    textDecorationLine: 'underline',
    writingDirection: 'rtl',
  },
  hint: {
    ...rtlText,
    marginTop: 6,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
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
