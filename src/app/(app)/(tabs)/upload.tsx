import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle } from '@/constants/tabbar';
import { colors, font, rtlText } from '@/constants/theme';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { binBarCopyVisible } from '@/lib/photo-rules';
import { STAGE_CONFIG } from '@/lib/stage-config';
import { defaultUploadThresholds, loadUploadThresholds, type UploadThresholds } from '@/lib/thresholds';
import { uploadPhoto } from '@/lib/feed';
import { notifyPhotosChanged } from '@/lib/photo-refresh';

export default function UploadScreen() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const [uri, setUri] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [uploading, setUploading] = useState(false);
  const configured = getSupabaseConfigStatus() === 'ready';
  const insets = useSafeAreaInsets();
  // Decision 23: S and B a photo uploaded now would lock. Not a fixed 100.
  const [goals, setGoals] = useState<UploadThresholds>(defaultUploadThresholds);

  useEffect(() => {
    let active = true;
    loadUploadThresholds()
      .then((next) => {
        if (active) setGoals(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function pick(source: 'library' | 'camera') {
    setError(null);
    setSuccess(false);
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(source === 'camera' ? t('err.camera_permission') : t('err.library_permission'));
      return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 1,
            exif: false,
          });
    if (result.canceled) return;
    setUri(result.assets[0]?.uri ?? null);
  }

  async function submit() {
    if (!uri || !session) {
      setError(configured ? t('err.pick_photo') : configMessage(getSupabaseConfigStatus()));
      return;
    }
    setUploading(true);
    setError(null);
    setSuccess(false);
    try {
      await uploadPhoto({ userId: session.user.id, uri, caption });
      notifyPhotosChanged();
      setSuccess(true);
      setUri(null);
      setCaption('');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('err.photo_upload'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
      contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}
    >
      <Text testID="upload-screen" style={styles.title}>
        {t('upload.title')}
      </Text>
      <Text style={styles.note}>
        {t('screen.upload_note', {
          hours: goals.newHours,
          likes: goals.s,
          edge: STAGE_CONFIG.photoMaxEdge,
        })}
      </Text>
      {binBarCopyVisible() ? (
        <Text testID="upload-bar" style={styles.note}>
          {t('screen.upload_bar', { hours: goals.barHours, b: goals.b })}
        </Text>
      ) : null}
      {!configured ? (
        <Text style={styles.error}>{configMessage(getSupabaseConfigStatus())}</Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={t('screen.gallery')}
          variant="secondary"
          onPress={() => void pick('library')}
          testID="upload-library"
        />
        <Button
          label={t('upload.camera')}
          variant="secondary"
          onPress={() => void pick('camera')}
          testID="upload-camera"
        />
      </View>
      {uri ? (
        <Image
          alt=""
          accessibilityLabel=""
          source={{ uri }}
          style={styles.preview}
          contentFit="contain"
        />
      ) : null}
      <TextField
        label={t('screen.caption_optional')}
        value={caption}
        onChangeText={setCaption}
        testID="upload-caption"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? (
        <Text style={styles.success}>
          {t('screen.upload_done', {
            hours: goals.newHours,
            likes: goals.s,
          })}
        </Text>
      ) : null}
      <Button
        label={t('screen.upload_action')}
        onPress={() => void submit()}
        loading={uploading}
        testID="upload-submit"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 20,
    gap: 14,
  },
  title: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 28,
    color: colors.text,
  },
  note: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
  },
  actions: {
    gap: 10,
  },
  preview: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 16,
    backgroundColor: colors.surfaceMuted,
  },
  error: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
  success: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
});
