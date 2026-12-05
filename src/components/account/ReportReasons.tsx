import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';

export const REPORT_REASON_KEYS = [
  'r_nudity',
  'r_bullying',
  'r_violence',
  'r_hate',
  'r_spam',
  'r_consent',
  'r_minor',
  'r_other',
] as const;

type Props = {
  title: string;
  busy: boolean;
  error: string | null;
  success: boolean;
  onPick: (reason: string) => void;
};

/** The full report reason list. The caller sends the sentence the person picked. */
export function ReportReasons({ title, busy, error, success, onPick }: Props) {
  const { t } = useTranslation();
  if (success) {
    return (
      <View testID="report-success">
        <Text style={styles.title}>{t('report.sent_title')}</Text>
        <Text style={styles.body}>{t('report.sent_sub')}</Text>
      </View>
    );
  }
  return (
    <View testID="report-reasons">
      <Text style={styles.title}>{title}</Text>
      {error ? (
        <Text style={styles.error} testID="report-error">
          {error}
        </Text>
      ) : null}
      {REPORT_REASON_KEYS.map((key) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          disabled={busy}
          testID={`report-reason-${key}`}
          onPress={() => onPick(t(`report.${key}`))}
          style={styles.hit}
        >
          <Text style={styles.body}>{t(`report.${key}`)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.text,
    marginBottom: 8,
  },
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  error: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.danger,
    marginBottom: 8,
  },
  hit: {
    minHeight: 48,
    justifyContent: 'center',
  },
});
