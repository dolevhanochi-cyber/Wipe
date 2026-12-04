import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { colors, font, rtlText } from '@/constants/theme';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { uploadPhoto } from '@/lib/feed';
import { notifyPhotosChanged } from '@/lib/photo-refresh';

export default function UploadScreen() {
  const { session } = useAuth();
  const [uri, setUri] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [uploading, setUploading] = useState(false);
  const configured = getSupabaseConfigStatus() === 'ready';

  async function pick(source: 'library' | 'camera') {
    setError(null);
    setSuccess(false);
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(
        source === 'camera'
          ? 'צריך לאשר את המצלמה כדי לצלם.'
          : 'צריך לאשר גישה לתמונות כדי לבחור מהגלריה.',
      );
      return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled) return;
    setUri(result.assets[0]?.uri ?? null);
  }

  async function submit() {
    if (!uri || !session) {
      setError(configured ? 'בחרו תמונה קודם.' : configMessage(getSupabaseConfigStatus()));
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
      setError(uploadError instanceof Error ? uploadError.message : 'לא הצלחנו להעלות את התמונה.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>העלאת תמונה</Text>
      <Text style={styles.note}>
        יש <Ltr>24</Ltr> שעות להגיע ל-<Ltr>100</Ltr> <Ltr>wipe ups</Ltr>. התמונה נשמרת כ-
        <Ltr>JPEG</Ltr> עד <Ltr>1600</Ltr> פיקסלים.
      </Text>
      {!configured ? (
        <Text style={styles.error}>{configMessage(getSupabaseConfigStatus())}</Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          label="גלריה"
          variant="secondary"
          onPress={() => void pick('library')}
          testID="upload-library"
        />
        <Button
          label="מצלמה"
          variant="secondary"
          onPress={() => void pick('camera')}
          testID="upload-camera"
        />
      </View>
      {uri ? <Image source={{ uri }} style={styles.preview} contentFit="cover" /> : null}
      <TextField
        label="כיתוב (אפשר בלי)"
        value={caption}
        onChangeText={setCaption}
        testID="upload-caption"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? (
        <Text style={styles.success}>
          התמונה עלתה. יש <Ltr>24</Ltr> שעות להגיע ל-<Ltr>100</Ltr> <Ltr>wipe ups</Ltr>.
        </Text>
      ) : null}
      <Button
        label="העלה"
        onPress={() => void submit()}
        loading={uploading}
        testID="upload-submit"
      />
    </ScrollView>
  );
}

function Ltr({ children }: { children: string }) {
  return <Text style={styles.ltr}>{`\u2066${children}\u2069`}</Text>;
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
  ltr: {
    writingDirection: 'ltr',
    direction: 'ltr',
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
