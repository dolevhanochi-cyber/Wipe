import { forwardRef, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';
import { BIO_MAX_GRAPHEMES, bioDirection, checkBio } from '@/lib/bio';

type Props = {
  value: string;
  onChangeText: (value: string) => void;
  autoFocus?: boolean;
};

const LINE = 22;
const WEB_DIR = (Platform.OS === 'web' ? { dir: 'auto' } : {}) as Record<string, string>;

/**
 * v7.8a item 3 (handoff-bio section 3): 3 lines visible, up to 5, a live grapheme counter (always LTR).
 * Over 150 typing is not blocked: the counter turns red and the length message shows.
 */
export const BioField = forwardRef<ComponentRef<typeof TextInput>, Props>(function BioField(
  { value, onChangeText, autoFocus = false },
  ref,
) {
  const { t } = useTranslation();
  const { count, tooLong } = checkBio(value);
  const direction = bioDirection(value);
  return (
    <View style={styles.wrap} testID="bio-field">
      <Text style={styles.label}>{t('profile.bio_label')}</Text>
      <TextInput
        ref={ref}
        {...WEB_DIR}
        value={value}
        onChangeText={onChangeText}
        multiline
        numberOfLines={3}
        autoFocus={autoFocus}
        placeholder={t('profile.bio_placeholder')}
        placeholderTextColor={colors.textPlaceholder}
        accessibilityLabel={t('profile.bio_label')}
        accessibilityHint={tooLong ? t('profile.bio_too_long') : undefined}
        autoComplete="off"
        textContentType="none"
        style={[styles.input, direction ? { writingDirection: direction, textAlign: 'auto' } : null, tooLong && styles.inputError]}
        testID="bio-input"
      />
      <Text
        style={[styles.counter, tooLong && styles.counterError]}
        accessibilityLiveRegion="polite"
        testID="bio-counter"
      >
        {`\u2066${t('profile.bio_counter', { n: count, max: BIO_MAX_GRAPHEMES })}\u2069`}
      </Text>
      {tooLong ? (
        <Text style={styles.error} accessibilityRole="alert" testID="bio-too-long">
          {t('profile.bio_too_long')}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 6, marginBottom: 16 },
  label: { ...rtlText, fontFamily: font.medium, fontSize: 14, color: colors.textSecondary },
  input: {
    minHeight: LINE * 3 + 24,
    maxHeight: LINE * 5 + 24,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    backgroundColor: colors.sunken,
    color: colors.text,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: LINE,
    textAlignVertical: 'top',
  },
  inputError: { borderColor: colors.dangerText },
  counter: {
    direction: 'ltr',
    writingDirection: 'ltr',
    alignSelf: 'flex-end',
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  counterError: { color: colors.dangerText },
  error: { ...rtlText, fontFamily: font.medium, fontSize: 13, color: colors.dangerText },
});
