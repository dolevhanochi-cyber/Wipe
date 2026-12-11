import type { Href } from 'expo-router';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { FacePicker } from '@/components/account/FacePicker';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font, rtlText } from '@/constants/theme';
import { uploadAvatar } from '@/lib/auth-actions';
import { afterAvatarPath } from '@/lib/onboarding';
import {
  avatarFacesEnabled,
  DEFAULT_AVATAR_FACE,
  faceSource,
  normalizeFace,
  saveAvatarFace,
  type AvatarFace,
} from '@/lib/avatar-face';

export default function AvatarScreen() {
  const params = useLocalSearchParams<{ change?: string }>();
  if (avatarFacesEnabled()) return <FaceAvatarScreen change={params.change === '1'} />;
  return <UploadAvatarScreen />;
}

/**
 * Decision 24: pick one of the 8 roll faces. In onboarding (after sign-up) skip keeps the
 * Classic face; from settings ("החלפת פרצוף", ?change=1) it saves and goes back.
 */
function FaceAvatarScreen({ change }: { change: boolean }) {
  const { t } = useTranslation();
  const { session, profile, refreshProfile, needsAvatar, finishAvatar } = useAuth();
  const [face, setFace] = useState<AvatarFace>(() => normalizeFace(profile?.avatar_face ?? DEFAULT_AVATAR_FACE));
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (leaving && !needsAvatar) router.replace(afterAvatarPath() as Href);
  }, [leaving, needsAvatar]);

  function leave() {
    if (change) {
      if (router.canGoBack()) router.back();
      else router.replace('/settings' as Href);
      return;
    }
    finishAvatar();
    setLeaving(true);
  }

  async function save() {
    if (!session) {
      setError(t('err.avatar_server'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveAvatarFace(session.user.id, face);
      await refreshProfile();
      setNote(t('avatar.saved'));
      leave();
    } catch {
      setError(t('err.generic'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen edges={['bottom']}>
      <Text style={styles.title}>{t(change ? 'avatar.title' : 'onb.avatar_title')}</Text>
      <Text style={styles.subtitle}>{t(change ? 'avatar.sub' : 'onb.avatar_sub')}</Text>
      <View style={styles.previewWrap}>
        <Image
          source={faceSource(face)}
          style={styles.preview}
          accessibilityLabel={t('avatar.my_face')}
          testID="avatar-face-preview"
        />
      </View>
      <FacePicker value={face} onChange={setFace} disabled={saving} />
      {!change ? <Text style={styles.subtitle}>{t('avatar.default_note')}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {note ? (
        <Text style={styles.subtitle} accessibilityLiveRegion="polite" testID="avatar-face-saved">
          {note}
        </Text>
      ) : null}
      <Button label={t('avatar.this_is_me')} onPress={() => void save()} loading={saving} testID="avatar-face-save" />
      <View style={styles.gap} />
      <Button
        label={t(change ? 'common.cancel' : 'common.skip')}
        variant="secondary"
        onPress={leave}
        testID="avatar-face-skip"
      />
    </Screen>
  );
}

/** Before decision 24 ships (faces off): the gallery upload, unchanged. */
function UploadAvatarScreen() {
  const { t } = useTranslation();
  const { session, refreshProfile, needsAvatar, finishAvatar } = useAuth();
  const [uri, setUri] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (leaving && !needsAvatar) router.replace(afterAvatarPath() as Href);
  }, [leaving, needsAvatar]);

  function leave() {
    finishAvatar();
    setLeaving(true);
  }

  async function pick() {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t('err.avatar_permission'));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    setUri(asset.uri);
    setMimeType(asset.mimeType ?? null);
  }

  async function save() {
    if (!uri || !session) {
      setError(t('err.avatar_server'));
      return;
    }
    setSaving(true);
    const result = await uploadAvatar(session.user.id, uri, mimeType);
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await refreshProfile();
    leave();
  }

  return (
    <Screen edges={['bottom']}>
      <Text style={styles.title}>{t('screen.avatar_title')}</Text>
      <Text style={styles.subtitle}>{t('screen.avatar_sub')}</Text>
      <View style={styles.previewWrap}>
        {uri ? (
          <Image source={{ uri }} style={styles.preview} />
        ) : (
          <View style={styles.preview}>
            <Text style={styles.previewHint}>{t('err.no_avatar')}</Text>
          </View>
        )}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label={t('screen.choose_photo')}
        variant="secondary"
        onPress={() => void pick()}
        testID="avatar-pick"
      />
      <View style={styles.gap} />
      {uri ? (
        <>
          <Button
            label={t('common.save')}
            onPress={() => void save()}
            loading={saving}
            testID="avatar-save"
          />
          <View style={styles.gap} />
        </>
      ) : null}
      <Button label={t('common.skip')} variant="secondary" onPress={leave} testID="avatar-skip" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 32,
    color: colors.text,
  },
  subtitle: {
    ...rtlText,
    marginTop: 8,
    marginBottom: 20,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
  },
  previewWrap: {
    alignItems: 'center',
    marginBottom: 20,
  },
  preview: {
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewHint: {
    fontFamily: font.medium,
    color: colors.muted,
    writingDirection: 'rtl',
  },
  error: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
    marginBottom: 12,
  },
  gap: {
    height: 12,
  },
});
