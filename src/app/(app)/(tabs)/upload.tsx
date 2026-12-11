import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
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
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { copyText, profileLink } from '@/lib/profile-link';
import { agreeParts } from '@/lib/terms';
import { uploadStep, usesDefaultGoals, type UploadStep } from '@/lib/upload-flow';

export default function UploadScreen() {
  const { t } = useTranslation();
  const { session, profile } = useAuth();
  const [uri, setUri] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [uploading, setUploading] = useState(false);
  // F03: pick, then confirm (rules box), then "your photo is live".
  const [confirming, setConfirming] = useState(false);
  const [rulesOk, setRulesOk] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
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
    setConfirming(false);
    setRulesOk(false);
  }

  async function submit() {
    if (!uri || !session) {
      setError(configured ? t('err.pick_photo') : configMessage(getSupabaseConfigStatus()));
      return;
    }
    if (!rulesOk) {
      setError(t('upload.err_rules'));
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
      setConfirming(false);
      setRulesOk(false);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('err.photo_upload'));
    } finally {
      setUploading(false);
    }
  }

  const step: UploadStep = uploadStep({ uri, confirming, success });
  const defaults = usesDefaultGoals(goals);
  const rulesUrl = PRODUCT_CONFIG.rulesUrl.trim();

  async function share() {
    const url = profile?.username ? profileLink(profile.username) : '';
    const text = String(t('upload.share_help'));
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (data: { text: string; url: string }) => Promise<void> }) : null;
    try {
      if (nav && typeof nav.share === 'function') {
        await nav.share({ text, url });
        return;
      }
    } catch {
      return;
    }
    const copied = await copyText(`${text} ${url}`.trim());
    setShareNote(copied ? t('toast.link_copied') : t('err.generic'));
  }

  return (
    <ScrollView
      style={styles.screen}
      scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
      contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}
    >
      {step === 'live' ? (
        <View testID="upload-live">
          <Text style={styles.title}>{t('upload.live_title')}</Text>
          <Text style={styles.note}>
            {defaults
              ? t('upload.live_sub')
              : t('screen.upload_done', { hours: goals.newHours, likes: goals.s })}
          </Text>
          <Button label={t('upload.share_help')} onPress={() => void share()} testID="upload-live-share" />
          {shareNote ? <Text style={styles.note}>{shareNote}</Text> : null}
          <View style={styles.gap} />
          <Button
            label={t('upload.back_feed')}
            variant="secondary"
            onPress={() => {
              setSuccess(false);
              router.replace('/' as Href);
            }}
            testID="upload-live-feed"
          />
        </View>
      ) : step === 'confirm' && uri ? (
        <View testID="upload-confirm">
          <Text style={styles.title}>{t('upload.step2_title')}</Text>
          <Image alt="" accessibilityLabel="" source={{ uri }} style={styles.preview} contentFit="contain" />
          {defaults ? (
            <>
              <Text style={styles.goalTitle}>{t('upload.you_have_24')}</Text>
              <Text style={styles.note}>{t('upload.you_have_24_sub')}</Text>
            </>
          ) : (
            <Text style={styles.note}>
              {t('screen.upload_note', { hours: goals.newHours, likes: goals.s, edge: STAGE_CONFIG.photoMaxEdge })}
            </Text>
          )}
          <TextField
            label={t('screen.caption_optional')}
            value={caption}
            onChangeText={setCaption}
            testID="upload-caption"
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: rulesOk }}
            accessibilityLabel={agreeParts(String(t('upload.rules_check'))).map((part) => part.text).join('')}
            onPress={() => {
              setRulesOk((value) => !value);
              setError(null);
            }}
            style={styles.checkRow}
            testID="upload-rules"
          >
            <View style={[styles.box, rulesOk && styles.boxOn]} />
            <Text style={styles.checkText}>
              {agreeParts(String(t('upload.rules_check'))).map((part, index) =>
                part.link && rulesUrl ? (
                  <Text key={index} style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(rulesUrl)}>
                    {part.text}
                  </Text>
                ) : (
                  <Text key={index}>{part.text}</Text>
                ),
              )}
            </Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            label={t('upload.cta')}
            onPress={() => void submit()}
            loading={uploading}
            disabled={!rulesOk}
            testID="upload-submit"
          />
          <View style={styles.gap} />
          <Button
            label={t('common.back')}
            variant="secondary"
            onPress={() => {
              setConfirming(false);
              setError(null);
            }}
            testID="upload-confirm-back"
          />
        </View>
      ) : (
        <>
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
            <Image alt="" accessibilityLabel="" source={{ uri }} style={styles.preview} contentFit="contain" />
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            label={t('screen.upload_action')}
            onPress={() => {
              if (!uri || !session) {
                setError(configured ? t('err.pick_photo') : configMessage(getSupabaseConfigStatus()));
                return;
              }
              setError(null);
              setConfirming(true);
            }}
            testID="upload-next"
          />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  gap: { height: 12 },
  goalTitle: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 22,
    color: colors.text,
    marginTop: 12,
  },
  checkRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
  },
  boxOn: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  checkText: {
    ...rtlText,
    flex: 1,
    fontFamily: font.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  link: {
    color: colors.link,
    textDecorationLine: 'underline',
  },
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
