import type { Href } from 'expo-router';
import { Redirect, router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BioField } from '@/components/profile/BioField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TABBAR } from '@/constants/tabbar';
import { TextField } from '@/components/ui/TextField';
import { UserFace } from '@/components/ui/UserFace';
import { colors, font, rtlText } from '@/constants/theme';
import { avatarFacesEnabled } from '@/lib/avatar-face';
import { bioEnabled, checkBio, loadOwnBio, markProfileSaved, saveBio } from '@/lib/bio';
import {
  cleanDisplayName,
  displayNameDaysLeft,
  loadOwnNames,
  profileEditEnabled,
  saveDisplayName,
  type OwnNames,
} from '@/lib/edit-profile';

type LeaveEvent = { preventDefault: () => void; data: { action: unknown } };
type LeaveGuardNavigation = {
  addListener: (name: 'beforeRemove', listener: (event: LeaveEvent) => void) => () => void;
  dispatch: (action: unknown) => void;
};

/**
 * Edit profile (decisions 42, 50, 51, 68; spec 11.26, 11.35; handoff-bio-1212.md section 3).
 * 63 (display name, face, locked username) shows only with profileEditEnabled; the bio field shows with
 * bioEnabled, so the bio can be edited while 63 is still off. One "שמירה" saves everything shown, then the
 * profile opens with "הפרופיל נשמר". "ביטול", "חזרה" and leaving the screen ask first when something changed.
 */
export default function EditProfileScreen() {
  const { t } = useTranslation();
  const { session, profile } = useAuth();
  const navigation = useNavigation() as unknown as LeaveGuardNavigation;
  const params = useLocalSearchParams<{ focus?: string }>();
  const userId = session?.user.id ?? null;
  const username = profile?.username ?? '';
  const editNames = profileEditEnabled();
  const editBio = bioEnabled();
  const [names, setNames] = useState<OwnNames | null>(null);
  const [value, setValue] = useState('');
  const [bioOriginal, setBioOriginal] = useState<string | null>(null);
  const [bioText, setBioText] = useState('');
  const [bioLoaded, setBioLoaded] = useState(!editBio);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [nowMs] = useState(() => Date.now());
  const pendingLeave = useRef<(() => void) | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (!editNames || !userId) return undefined;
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
  }, [userId, t, editNames]);

  useEffect(() => {
    if (!editBio || !userId) return undefined;
    let active = true;
    loadOwnBio(userId)
      .then((bio) => {
        if (!active) return;
        setBioOriginal(bio);
        setBioText(bio ?? '');
        setBioLoaded(true);
      })
      .catch(() => {
        if (active) setError(t('err.generic'));
      });
    return () => {
      active = false;
    };
  }, [userId, t, editBio]);

  const daysLeft = names ? displayNameDaysLeft(names.changedAt, nowMs) : 0;
  const locked = daysLeft > 0;
  const bio = checkBio(bioText);
  const nameChanged = editNames && Boolean(names) && !locked && cleanDisplayName(value) !== (names?.displayName?.trim() || null);
  const bioChanged = editBio && bioLoaded && bio.clean !== (bioOriginal ?? null);
  const dirty = nameChanged || bioChanged;

  // Leaving with unsaved changes asks first (handoff-bio section 3), also for the system back.
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (!dirty || leaving.current) return;
      event.preventDefault();
      pendingLeave.current = () => navigation.dispatch(event.data.action);
      setAsking(true);
    });
    return unsubscribe;
  }, [navigation, dirty]);

  if (!editNames && !editBio) return <Redirect href={'/settings' as Href} />;

  function leave() {
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/profile' as Href);
  }

  function askToLeave() {
    if (!dirty) {
      leave();
      return;
    }
    pendingLeave.current = leave;
    setAsking(true);
  }

  async function onSave() {
    if (!userId || saving || bio.tooLong) return;
    setSaving(true);
    setError(null);
    if (nameChanged && names) {
      const result = await saveDisplayName(userId, value, names, Date.now());
      if (!result.ok) {
        setSaving(false);
        setError(result.message);
        return;
      }
      setNames({ displayName: result.displayName, changedAt: new Date().toISOString() });
    }
    if (bioChanged) {
      const result = await saveBio(bioText);
      if (!result.ok) {
        // Stay with the text (handoff-bio section 3).
        setSaving(false);
        setError(result.message);
        return;
      }
      setBioOriginal(result.bio);
    }
    setSaving(false);
    markProfileSaved();
    leave();
  }

  const loading = (editNames && !names && !error) || (editBio && !bioLoaded && !error);

  return (
    <Screen contentStyle={styles.tabPad}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        hitSlop={8}
        onPress={askToLeave}
        style={styles.back}
        testID="edit-profile-back"
      >
        <Text style={styles.backText}>{t('common.back')}</Text>
      </Pressable>
      <Text style={styles.title}>{t('profile.edit')}</Text>

      {editNames && avatarFacesEnabled() ? (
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

      {editNames ? (
        <>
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
                autoComplete="off"
                textContentType="none"
                testID="edit-profile-display-name"
              />
              <Text style={styles.hint}>{t('settings.display_name_hint')}</Text>
            </>
          )}
        </>
      ) : null}

      {editBio ? <BioField value={bioText} onChangeText={setBioText} autoFocus={params.focus === 'bio'} /> : null}

      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite" testID="edit-profile-error">
          {error}
        </Text>
      ) : null}

      {asking ? (
        <View style={styles.ask} accessibilityRole="alert" testID="edit-profile-discard">
          <Text style={styles.askTitle}>{t('profile.discard_title')}</Text>
          <Text style={styles.hint}>{t('profile.discard_sub')}</Text>
          <View style={styles.row}>
            <Button
              label={t('profile.discard_cta')}
              variant="secondary"
              testID="edit-profile-discard-yes"
              onPress={() => {
                setAsking(false);
                leaving.current = true;
                const go = pendingLeave.current;
                pendingLeave.current = null;
                go?.();
              }}
            />
            <Button
              label={t('common.cancel')}
              variant="secondary"
              testID="edit-profile-discard-no"
              onPress={() => {
                pendingLeave.current = null;
                setAsking(false);
              }}
            />
          </View>
        </View>
      ) : null}

      <View style={styles.row}>
        <Button
          label={t('common.save')}
          onPress={() => void onSave()}
          loading={saving}
          disabled={Boolean(loading) || bio.tooLong || (editNames && !editBio && locked)}
          testID="edit-profile-save"
        />
        <Button label={t('common.cancel')} variant="secondary" onPress={askToLeave} testID="edit-profile-cancel" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    marginBottom: 12,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  backText: {
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
    writingDirection: 'rtl',
  },
  error: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.dangerText,
    marginBottom: 12,
  },
  ask: {
    gap: 6,
    padding: 14,
    marginBottom: 16,
    borderRadius: 16,
    backgroundColor: colors.sunken,
  },
  askTitle: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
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
