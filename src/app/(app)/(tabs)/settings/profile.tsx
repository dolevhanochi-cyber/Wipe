import type { Href } from 'expo-router';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackLink } from '@/components/ui/BackLink';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TABBAR } from '@/constants/tabbar';
import { TextField } from '@/components/ui/TextField';
import { UserFace } from '@/components/ui/UserFace';
import { colors, font, rtlText } from '@/constants/theme';
import { avatarFacesEnabled } from '@/lib/avatar-face';
import {
  displayNameDaysLeft,
  loadOwnNames,
  profileEditEnabled,
  saveDisplayName,
  type OwnNames,
} from '@/lib/edit-profile';

/**
 * Edit profile (decisions 42, 50, 51; spec 11.26): the display name and the face.
 * The username is shown locked. No bio (still open with Dolev).
 */
export default function EditProfileScreen() {
  const { t } = useTranslation();
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? null;
  const username = profile?.username ?? '';
  const [names, setNames] = useState<OwnNames | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!profileEditEnabled() || !userId) return undefined;
    let active = true;
    loadOwnNames(userId)
      .then((next) => {
        if (!active) return;
        setNames(next);
        setValue(next.displayName ?? '');
      })
      .catch(() => {
        if (active) setError(t('err.generic'));
      });
    return () => {
      active = false;
    };
  }, [userId, t]);

  if (!profileEditEnabled()) return <Redirect href={'/settings' as Href} />;

  const daysLeft = names ? displayNameDaysLeft(names.changedAt, nowMs) : 0;
  const locked = daysLeft > 0;

  async function onSave() {
    if (!userId || !names) return;
    setSaving(true);
    setError(null);
    setNote(null);
    const result = await saveDisplayName(userId, value, names, Date.now());
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const changed = result.displayName !== (names.displayName?.trim() || null);
    setNames({ displayName: result.displayName, changedAt: changed ? new Date().toISOString() : names.changedAt });
    setNote(t('profile.saved'));
  }

  return (
    <Screen contentStyle={styles.tabPad}>
      <BackLink />
      <Text style={styles.title}>{t('profile.edit')}</Text>

      {avatarFacesEnabled() ? (
        <View style={styles.faceRow} testID="edit-profile-face">
          <UserFace face={profile?.avatar_face} letter="" style={styles.face} />
          <Button
            label={t('avatar.change')}
            variant="secondary"
            testID="edit-profile-change-face"
            onPress={() => router.push('/avatar?change=1' as Href)}
          />
        </View>
      ) : null}

      <View testID="edit-profile-username">
        <Text style={styles.label}>{t('auth.username')}</Text>
        <Text style={styles.value}>{`\u2066@${username}\u2069`}</Text>
        <Text style={styles.hint}>{t('profile.username_locked')}</Text>
      </View>

      {locked ? (
        <View testID="edit-profile-display-name-locked">
          <Text style={styles.label}>{t('auth.display_name')}</Text>
          <Text style={styles.value}>{`\u2068${names?.displayName || username}\u2069`}</Text>
          <Text style={styles.hint}>{t('profile.display_name_change_wait', { n: daysLeft })}</Text>
        </View>
      ) : (
        <>
          <TextField
            label={t('auth.display_name')}
            value={value}
            onChangeText={setValue}
            error={error ?? undefined}
            autoComplete="off"
            textContentType="none"
            testID="edit-profile-display-name"
          />
          <Text style={styles.hint}>{t('settings.display_name_hint')}</Text>
        </>
      )}
      {locked && error ? <Text style={styles.hint}>{error}</Text> : null}
      {note ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite" testID="edit-profile-saved">
          {note}
        </Text>
      ) : null}
      {!locked ? (
        <Button
          label={t('common.save')}
          onPress={() => void onSave()}
          loading={saving}
          disabled={!names}
          testID="edit-profile-save"
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // F32: clear of the floating tab bar.
  tabPad: {
    paddingBottom: TABBAR.listPaddingBottom,
  },
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 28,
    color: colors.text,
    marginBottom: 16,
  },
  faceRow: {
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
  },
  face: {
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  label: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.textSecondary,
  },
  value: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 18,
    color: colors.text,
    marginTop: 4,
  },
  hint: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: 16,
  },
});
