import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { REPORT_REASON_KEYS } from '@/components/account/ReportReasons';
import { colors, font, rtlText } from '@/constants/theme';

type Props = {
  username: string;
  busy?: boolean;
  error?: string | null;
  limitSub?: string | null;
  onCancel: () => void;
  /**
   * Bug 5: with "also report" ticked the reason is picked here, so one press sends both the
   * block and the report. reason is null when the box is not ticked.
   */
  onConfirm: (alsoReport: boolean, reason: string | null) => void;
};

/** Confirmation before a user-to-user block. Cancel writes nothing. */
export function BlockDialog({ username, busy = false, error, limitSub, onCancel, onConfirm }: Props) {
  const { t } = useTranslation();
  const [alsoReport, setAlsoReport] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const waiting = alsoReport && !reason;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={t('a11y.block_dialog')}
      testID="block-dialog"
      style={styles.card}
    >
      <Text style={styles.title}>{t('other.block_confirm_title', { u: username })}</Text>
      <Text style={styles.body}>{t('other.block_confirm_sub')}</Text>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: alsoReport }}
        testID="block-also-report"
        onPress={() => setAlsoReport((value) => !value)}
        style={styles.checkRow}
      >
        <View style={[styles.box, alsoReport && styles.boxOn]} />
        <Text style={styles.check}>{t('blocked.also_report')}</Text>
      </Pressable>
      {alsoReport ? (
        <View accessibilityRole="radiogroup" testID="block-report-reasons">
          <Text style={styles.body}>{t('report.title_user')}</Text>
          {REPORT_REASON_KEYS.map((key) => {
            const sentence = String(t(`report.${key}`));
            const on = reason === sentence;
            return (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                testID={`block-reason-${key}`}
                onPress={() => setReason(sentence)}
                style={styles.checkRow}
              >
                <View style={[styles.radio, on && styles.boxOn]} />
                <Text style={styles.body}>{sentence}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {limitSub ? <Text style={styles.body}>{limitSub}</Text> : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('card.aria_block')}
          testID="block-confirm"
          disabled={busy || waiting}
          accessibilityState={{ disabled: busy || waiting }}
          onPress={() => {
            if (waiting) return;
            onConfirm(alsoReport, alsoReport ? reason : null);
          }}
          style={styles.block}
        >
          <Text style={styles.blockLabel}>{t('other.block_confirm_cta')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="block-cancel"
          disabled={busy}
          onPress={onCancel}
          style={styles.cancel}
        >
          <Text style={styles.cancelLabel}>{t('common.cancel')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.card,
    gap: 8,
  },
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 22,
    color: colors.text,
  },
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  checkRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.text,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.text,
  },
  boxOn: {
    backgroundColor: colors.badgeBg,
  },
  check: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
  },
  error: {
    ...rtlText,
    fontFamily: font.medium,
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  block: {
    minHeight: 48,
    minWidth: 48,
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.dangerFill,
  },
  blockLabel: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.onDanger,
  },
  cancel: {
    minHeight: 48,
    minWidth: 48,
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelLabel: {
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
  },
});
