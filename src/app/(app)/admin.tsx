import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackLink } from '@/components/ui/BackLink';
import { colors, font, rtlText } from '@/constants/theme';
import { adminScreenGate, loadReports, restoreHiddenPhoto, type ReportRow } from '@/lib/admin';
import { Button } from '@/components/ui/Button';

const STATUS_KEY: Record<ReportRow['status'], string> = {
  open: 'err.admin_open',
  reviewed: 'err.admin_reviewed',
  dismissed: 'err.admin_dismissed',
};

export default function AdminScreen() {
  const { t } = useTranslation();
  const { isAuthed, isAdmin, adminKnown } = useAuth();
  const gate = adminScreenGate({ signedIn: isAuthed, adminKnown, isAdmin });
  const [reports, setReports] = useState<ReportRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (gate !== 'show') return undefined;
    let active = true;
    loadReports()
      .then((next) => {
        if (!active) return;
        setReports(next);
      })
      .catch(() => {
        if (!active) return;
        setError(t('err.reports'));
        setReports([]);
      });
    return () => {
      active = false;
    };
  }, [gate]);

  if (gate === 'redirect') return <Redirect href={'/' as Href} />;
  if (gate === 'loading' || reports === null) {
    return (
      <View style={styles.screen}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <BackLink href={'/profile' as Href} />
      <Text style={styles.title}>{t('screen.reports')}</Text>
      {error ? <Text style={styles.empty}>{error}</Text> : null}
      {!error && reports.length === 0 ? (
        <Text style={styles.empty} testID="admin-empty">
          {t('err.admin_empty')}
        </Text>
      ) : null}
      {reports.map((report) => (
        <View key={report.id} style={styles.row}>
          <Text style={styles.reason}>{report.reason}</Text>
          <Text style={styles.meta}>{t(STATUS_KEY[report.status])}</Text>
          <Button
            label={t('auth.restore_photo')}
            variant="secondary"
            onPress={() => void restoreHiddenPhoto(report.photo_id)}
            testID={`restore-${report.photo_id}`}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 32,
    color: colors.text,
    marginBottom: 16,
  },
  empty: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
  },
  row: {
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  reason: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
  },
  meta: {
    ...rtlText,
    marginTop: 4,
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
  },
});
