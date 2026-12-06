import type { Href } from 'expo-router';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font, rtlText } from '@/constants/theme';
import { uploadAvatar } from '@/lib/auth-actions';

export default function AvatarScreen() {
  const { t } = useTranslation();
  const { session, refreshProfile, needsAvatar, finishAvatar } = useAuth();
  const [uri, setUri] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (leaving && !needsAvatar) router.replace('/' as Href);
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
