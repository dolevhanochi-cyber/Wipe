import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { colors, font, rtlText } from '@/constants/theme';
import { resendConfirmation, resendWaitSeconds } from '@/lib/email-check';

type Props = {
  email: string;
  /** Full screen after sign-up; compact under the login error. */
  compact?: boolean;
  onChangeEmail?: () => void;
  /** The sign-up already sent one link, so the first resend waits too. */
  sentAtStart?: boolean;
};

/**
 * F01: "check your email", with a resend that cannot be double-tapped: the button is disabled
 * while a request runs and for 60 seconds after each send, with the seconds shown.
 */
export function CheckEmail({ email, compact = false, onChangeEmail, sentAtStart = true }: Props) {
  const { t } = useTranslation();
  const [lastSent, setLastSent] = useState<number | null>(() => (sentAtStart ? Date.now() : null));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const wait = resendWaitSeconds(lastSent, nowMs);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [wait]);

  async function resend() {
    if (inFlight.current || resendWaitSeconds(lastSent, Date.now()) > 0) return;
    inFlight.current = true;
    setBusy(true);
    setNote(null);
    const result = await resendConfirmation(email);
    inFlight.current = false;
    setBusy(false);
    if (result.ok) {
      setLastSent(Date.now());
      setNowMs(Date.now());
      setNote(t('auth.verify_resent'));
    } else {
      setNote(result.message);
    }
  }

  const label = wait > 0 ? `${t('auth.verify_resend')} \u2066(${wait})\u2069` : t('auth.verify_resend');

  return (
    <View testID="check-email" style={compact ? styles.compact : undefined}>
      {!compact ? <Text style={styles.title}>{t('auth.verify_title')}</Text> : null}
      {!compact ? (
        <Text style={styles.body} testID="check-email-sub">
          {t('auth.verify_sub', { email: `\u2066${email}\u2069` })}
        </Text>
      ) : null}
      {note ? (
        <Text style={styles.body} accessibilityLiveRegion="polite" testID="check-email-note">
          {note}
        </Text>
      ) : null}
      <Button
        label={label}
        variant="secondary"
        onPress={() => void resend()}
        loading={busy}
        disabled={busy || wait > 0}
        testID="check-email-resend"
      />
      {onChangeEmail ? (
        <>
          <View style={styles.gap} />
          <Button label={t('auth.verify_change_email')} variant="secondary" onPress={onChangeEmail} testID="check-email-change" />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  compact: { marginBottom: 12 },
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 32,
    color: colors.text,
    marginBottom: 12,
  },
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    marginBottom: 16,
  },
  gap: { height: 12 },
});
