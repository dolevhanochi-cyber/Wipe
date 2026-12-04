import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackLink } from '@/components/ui/BackLink';
import { colors, font, rtlText } from '@/constants/theme';
import { adminScreenGate, loadReports, type ReportRow } from '@/lib/admin';

const STATUS_LABEL: Record<ReportRow['status'], string> = {
  open: 'פתוח',
  reviewed: 'נבדק',
  dismissed: 'נדחה',
};

export default function AdminScreen() {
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
        setError('לא הצלחנו לטעון את הדיווחים.');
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
      <Text style={styles.title}>דיווחים</Text>
      {error ? <Text style={styles.empty}>{error}</Text> : null}
      {!error && reports.length === 0 ? (
        <Text style={styles.empty} testID="admin-empty">
          אין דיווחים כרגע
        </Text>
      ) : null}
      {reports.map((report) => (
        <View key={report.id} style={styles.row}>
          <Text style={styles.reason}>{report.reason}</Text>
          <Text style={styles.meta}>{STATUS_LABEL[report.status] ?? report.status}</Text>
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
