import type { Href } from 'expo-router';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BlockDialog } from '@/components/account/BlockDialog';
import { ReportReasons } from '@/components/account/ReportReasons';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font, rtlText } from '@/constants/theme';
import { emailIsVerified } from '@/lib/account-gate';
import { captureOwnerPhotoId, fileProfileReport } from '@/lib/admin';
import { blockErrorMessage, blockUser, isBlockLimit, loadBlockList, loadBlockPeer, unblockUser } from '@/lib/blocks';
import { reportErrorMessage } from '@/lib/report-errors';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { copyText, profileLink } from '@/lib/profile-link';
import { loadPublicProfile } from '@/lib/public-profile';
import { getSupabase } from '@/lib/supabase';

type Person = { id: string; username: string; display_name: string | null };

export default function OtherProfileScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ username: string }>();
  const username = Array.isArray(params.username) ? params.username[0] : params.username;
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [person, setPerson] = useState<Person | null | undefined>(undefined);
  const [blocked, setBlocked] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitSub, setLimitSub] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSent, setReportSent] = useState(false);
  const [reportPhotoId, setReportPhotoId] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [blockBusy, setBlockBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mine = Boolean(userId && person && person.id === userId);

  useEffect(() => {
    if (!username || !getSupabase()) return undefined;
    let active = true;
    void loadPublicProfile(username).then(async (result) => {
      if (!active) return;
      if (result.status === 'error') {
        setProfileError(result.message);
        setPerson(undefined);
        return;
      }
      setProfileError(null);
      if (result.status === 'found') {
        setPerson(result.person);
        setBlocked(false);
        return;
      }
      if (PRODUCT_CONFIG.blockingEnabled && userId) {
        try {
          const peers = await loadBlockList();
          const match = peers.find((row) => row.username === username);
          if (!active) return;
          if (match?.username) {
            setPerson({
              id: match.blocked_id,
              username: match.username,
              display_name: match.display_name,
            });
            setBlocked(true);
            return;
          }
        } catch {
          if (!active) return;
          setProfileError(t('err.generic'));
          return;
        }
      }
      if (!active) return;
      setPerson(null);
    });
    return () => {
      active = false;
    };
  }, [username, userId, t]);

  const name = person?.display_name || person?.username || username || '';
  const unavailable = !profileError && (!username || !getSupabase() || person === null);

  return (
    <Screen>
      {/* F20: always a way back. */}
      <BackLink href={'/' as Href} />
      {profileError ? (
        <Text style={styles.title} testID="profile-error">
          {t('err.generic')}
        </Text>
      ) : person === undefined && !unavailable ? null : unavailable ? (
        <View testID="profile-unavailable">
          {/* Spec 11.31: blocked and missing profiles look the same, so the wording stays. */}
          <Text style={styles.title}>{t('blocked.profile_unavailable_title')}</Text>
          <Button
            label={t('upload.back_feed')}
            variant="secondary"
            testID="profile-unavailable-feed"
            onPress={() => router.replace('/' as Href)}
          />
        </View>
      ) : blocked ? (
        <View testID="profile-blocked">
          <Text style={styles.title}>{t('other.blocked_title', { u: name })}</Text>
          <Text style={styles.body}>{t('other.blocked_sub')}</Text>
          {/* B28-1: block + "also report" lands here, so the report outcome is shown here too. */}
          {reportSent ? (
            <View testID="profile-blocked-report-sent" accessibilityLiveRegion="polite">
              <Text style={styles.body}>{t('report.sent_title')}</Text>
              <Text style={styles.body}>{t('report.sent_sub')}</Text>
            </View>
          ) : null}
          {reportError ? (
            <Text style={styles.body} accessibilityLiveRegion="polite" testID="profile-blocked-report-error">
              {reportError}
            </Text>
          ) : null}
          {error ? (
            <Text style={styles.body} testID="profile-unblock-error">
              {error}
            </Text>
          ) : null}
          <Button
            label={t('other.unblock')}
            testID="profile-unblock"
            onPress={() => {
              if (!userId || !person) return;
              setError(null);
              void unblockUser(userId, person.id)
                .then(() => setBlocked(false))
                .catch((caught) => setError(blockErrorMessage(caught)));
            }}
          />
        </View>
      ) : (
        <View>
          <Text style={styles.title}>{name}</Text>
          {PRODUCT_CONFIG.blockingEnabled && !mine ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.more')}
              testID="other-menu"
              onPress={() => setMenu((open) => !open)}
              style={styles.hit}
            >
              <Text style={styles.more}>···</Text>
            </Pressable>
          ) : null}
          {PRODUCT_CONFIG.blockingEnabled && menu && !mine ? (
            <View testID="other-menu-box">
              <Pressable
                accessibilityRole="button"
                testID="other-report"
                onPress={() => {
                  if (!userId || !person) return;
                  if (!emailIsVerified(session?.user.email_confirmed_at)) {
                    setError(t('err.email_unverified'));
                    return;
                  }
                  setMenu(false);
                  setReportSent(false);
                  setReportError(null);
                  setReportOpen(true);
                  // Bug 5: only a fallback now; the person is reported even with no photo.
                  void captureOwnerPhotoId(person.id)
                    .then((photoId) => setReportPhotoId(photoId))
                    .catch(() => setReportPhotoId(null));
                }}
                style={styles.hit}
              >
                <Text style={styles.body}>{t('other.menu_report')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('card.aria_block')}
                testID="other-block"
                onPress={() => {
                  if (!emailIsVerified(session?.user.email_confirmed_at)) {
                    setError(t('err.email_unverified'));
                    return;
                  }
                  setConfirm(true);
                }}
                style={styles.hit}
              >
                <Text style={styles.body}>{t('other.menu_block')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                testID="other-copy"
                onPress={() => {
                  if (!person) return;
                  void copyText(profileLink(person.username)).then((ok) => {
                    setMenu(false);
                    setNote(ok ? t('toast.link_copied') : t('err.generic'));
                  });
                }}
                style={styles.hit}
              >
                <Text style={styles.body}>{t('other.menu_copy')}</Text>
              </Pressable>
            </View>
          ) : null}
          {note ? (
            <Text style={styles.body} accessibilityLiveRegion="polite" testID="other-note">
              {note}
            </Text>
          ) : null}
          {PRODUCT_CONFIG.blockingEnabled && menu && !mine && error && !confirm ? (
            <Text style={styles.body} testID="other-menu-error">
              {error}
            </Text>
          ) : null}
          {PRODUCT_CONFIG.blockingEnabled && confirm && person && userId ? (
            <BlockDialog
              username={name}
              busy={blockBusy}
              error={error}
              limitSub={limitSub}
              onCancel={() => setConfirm(false)}
              onConfirm={(alsoReport, reason) => {
                const ownerId = person.id;
                setBlockBusy(true);
                setError(null);
                void (async () => {
                  // Read before the block: afterwards RLS hides their photos (fallback only).
                  const photoId = alsoReport ? await captureOwnerPhotoId(ownerId).catch(() => null) : null;
                  await blockUser(userId, ownerId);
                  setBlocked(true);
                  setConfirm(false);
                  if (alsoReport && reason) {
                    // Bug 5: one press sends both. The report goes out right after the block.
                    setReportPhotoId(photoId);
                    setReportOpen(true);
                    setReportSent(false);
                    setReportError(null);
                    setReportBusy(true);
                    await fileProfileReport({ reporterId: userId, ownerId, reason, fallbackPhotoId: photoId })
                      .then(() => setReportSent(true))
                      .catch((caught) => setReportError(reportErrorMessage(caught, 'user')))
                      .finally(() => setReportBusy(false));
                  }
                  await loadBlockPeer(ownerId);
                })().catch((caught) => {
                  setError(blockErrorMessage(caught));
                  setLimitSub(
                    isBlockLimit(caught)
                      ? t('blocked.limit_sub', { n: PRODUCT_CONFIG.blockDailyLimit })
                      : null,
                  );
                }).finally(() => setBlockBusy(false));
              }}
            />
          ) : null}
          {reportOpen && userId && person ? (
            <ReportReasons
              title={t('report.title_user')}
              busy={reportBusy}
              error={reportError}
              success={reportSent}
              onPick={(reason) => {
                setReportBusy(true);
                setReportError(null);
                void fileProfileReport({ reporterId: userId, ownerId: person.id, reason, fallbackPhotoId: reportPhotoId })
                  .then(() => setReportSent(true))
                  .catch((caught) => setReportError(reportErrorMessage(caught, 'user')))
                  .finally(() => setReportBusy(false));
              }}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 28,
    color: colors.text,
    marginBottom: 12,
  },
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    marginBottom: 8,
  },
  more: {
    color: colors.muted,
    fontSize: 22,
  },
  hit: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
  },
});
