import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackLink } from '@/components/ui/BackLink';
import { colors, font, rtlText } from '@/constants/theme';
import { adminScreenGate } from '@/lib/admin';
import { loadOpsAlerts, opsAlertKindKey, type OpsAlert } from '@/lib/ops-alerts';

/** Admin only, read only. The server checks the caller again (admin_ops_alerts); this gate only avoids a pointless call. */
export default function OpsAlertsScreen() {
  const { t } = useTranslation();
  const { isAuthed, isAdmin, adminKnown } = useAuth();
  const gate = adminScreenGate({ signedIn: isAuthed, adminKnown, isAdmin });
  const [alerts, setAlerts] = useState<OpsAlert[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (gate !== 'show') return undefined;
    let active = true;
    loadOpsAlerts()
      .then((rows) => {
        if (active) setAlerts(rows);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
        setAlerts([]);
      });
    return () => {
      active = false;
    };
  }, [gate]);

  if (gate === 'redirect') return <Redirect href={'/' as Href} />;
  if (gate === 'loading' || alerts === null) {
    return (
      <View style={styles.screen}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  return (
    <View style={styles.screen} testID="ops-alerts-screen">
      <BackLink href={'/admin' as Href} />
      <Text style={styles.title}>{t('ops.title')}</Text>
      {failed ? (
        <Text style={styles.empty} testID="ops-alerts-error">
          {t('ops.error')}
        </Text>
      ) : null}
      {!failed && alerts.length === 0 ? (
        <Text style={styles.empty} testID="ops-alerts-empty">
          {t('ops.empty')}
        </Text>
      ) : null}
      {alerts.map((alert) => (
        <View key={alert.kind} style={styles.row} testID={`ops-alert-${alert.kind}`}>
          <Text style={styles.kind}>{t(opsAlertKindKey(alert.kind))}</Text>
          {alert.detail ? <Text style={styles.meta}>{alert.detail}</Text> : null}
          <Text style={styles.meta}>
            {t('ops.count', { count: alert.seen_count })} ·{' '}
            {t('ops.last_seen', { when: new Date(alert.last_seen_at).toLocaleString() })}
          </Text>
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
  kind: {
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
