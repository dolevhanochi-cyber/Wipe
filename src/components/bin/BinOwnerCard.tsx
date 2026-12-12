import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { OwnPhotoDeleteConfirm } from '@/components/OwnPhotoDelete';
import { colors, font, rtlText } from '@/constants/theme';
import { helpShareMessage, hoursInBin, type OwnBinPhoto } from '@/lib/bin';
import { photoUrl } from '@/lib/feed';
import { canDeleteOwnPhoto } from '@/lib/own-photo-delete';
import { binTimeLeft } from '@/lib/photo-rules';

const binIcon = require('@/assets/brand/bin/bin-tab-on.png');

/** Web only. A copy on the device; the server copy is not touched and the timer keeps running. */
export async function savePhotoToDevice(url: string, name: string): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  try {
    const response = await fetch(url);
    if (!response.ok) return false;
    const blob = await response.blob();
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    return true;
  } catch {
    return false;
  }
}

export async function shareHelp(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const message = helpShareMessage(window.location.origin);
  const nav = navigator as Navigator & { share?: (data: { text: string; url: string }) => Promise<void> };
  try {
    if (typeof nav.share === 'function') {
      await nav.share(message);
      return true;
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${message.text} ${message.url}`);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/** Owner only (16a): everything. The numbers come from photo_private, which only the owner can read. */
export function BinOwnerCard({ item, nowMs, onRemoved }: { item: OwnBinPhoto; nowMs: number; onRemoved?: () => void }) {
  const { t } = useTranslation();
  const [note, setNote] = useState<string | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  // v7.8a item 1, spec 3 point 9: the owner's "הסרה עכשיו". Only this card is the owner's, so owner = viewer.
  const canRemove = Boolean(onRemoved) && canDeleteOwnPhoto(item.photo.owner_id, item.photo);
  const { photo, progress, frozenDowns } = item;
  const uri = photoUrl(photo.storage_path);
  const remaining = binTimeLeft(photo.bin_ends_at, nowMs);

  return (
    <View style={styles.card} testID="bin-owner-card">
      <View style={styles.frame}>
        {uri ? (
          <Image alt="" accessibilityLabel="" source={{ uri }} style={styles.photo} contentFit="cover" />
        ) : null}
        <View style={styles.badge} testID="bin-badge">
          <Image alt="" accessibilityLabel="" source={binIcon} style={styles.badgeIcon} contentFit="contain" />
          <Text style={styles.badgeText}>{t('bin.badge')}</Text>
        </View>
      </View>
      <View style={styles.panel}>
        <Text style={styles.title}>{t('bin.owner_title')}</Text>
        <Text style={styles.sub} testID="bin-owner-time">
          {remaining ?? ''}
        </Text>
        <Text style={styles.sub}>{t('bin.entered_ago', { n: hoursInBin(photo.bin_entered_at, nowMs) })}</Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statNum} testID="bin-total-likes">
              {photo.likes_count}
            </Text>
            <Text style={styles.statLabel}>{t('bin.likes_total')}</Text>
          </View>
          <View style={[styles.stat, styles.statMain]}>
            <Text style={[styles.statNum, { color: colors.like }]} testID="bin-progress-count">
              {`${progress.likesInBin}/${progress.goal}`}
            </Text>
            <Text style={styles.statLabel}>{t('bin.likes_in_bin')}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statNum} testID="bin-frozen-downs">
              {frozenDowns}
            </Text>
            <Text style={styles.statLabel}>{t('bin.downs_frozen')}</Text>
          </View>
        </View>
        <Text style={styles.missing} testID="bin-missing">
          {t('bin.missing_return', { n: progress.missing })}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(progress.ratio * 100)}%` }]} testID="bin-progress-bar" />
        </View>
        <View style={styles.buttons}>
          <Pressable
            accessibilityRole="button"
            testID="bin-ask-help"
            onPress={() => {
              void shareHelp().then((ok) => setNote(ok ? null : t('bin.share_failed')));
            }}
            style={({ pressed }) => [styles.help, pressed && styles.pressed]}
          >
            <Text style={styles.helpText}>{t('bin.ask_help')}</Text>
          </Pressable>
          {Platform.OS === 'web' && uri ? (
            <Pressable
              accessibilityRole="button"
              testID="bin-save-phone"
              onPress={() => {
                void savePhotoToDevice(uri, `wipe-${photo.id}.jpg`).then((ok) =>
                  setNote(ok ? t('bin.saved_toast') : t('bin.save_failed')),
                );
              }}
              style={({ pressed }) => [styles.save, pressed && styles.pressed]}
            >
              <Text style={styles.saveText}>{t('bin.save_phone')}</Text>
            </Pressable>
          ) : null}
          {canRemove && !removeOpen ? (
            <Pressable
              accessibilityRole="button"
              testID="bin-remove-now"
              onPress={() => setRemoveOpen(true)}
              style={({ pressed }) => [styles.save, pressed && styles.pressed]}
            >
              <Text style={[styles.saveText, styles.removeText]}>{t('bin.remove_now')}</Text>
            </Pressable>
          ) : null}
        </View>
        {canRemove && removeOpen ? (
          <OwnPhotoDeleteConfirm
            photoId={photo.id}
            onCancel={() => setRemoveOpen(false)}
            onDeleted={() => {
              setRemoveOpen(false);
              onRemoved?.();
            }}
          />
        ) : null}
        {note ? <Text style={styles.note}>{note}</Text> : null}
        <Text style={styles.private}>{t('common.only_you')}</Text>
      </View>
    </View>
  );
}

const green = colors.like;

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 20, gap: 12 },
  frame: { aspectRatio: 4 / 5, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.elevated },
  photo: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(11,20,36,0.82)',
    borderWidth: 1.5,
    borderColor: green,
  },
  badgeIcon: { width: 18, height: 18 },
  badgeText: { fontFamily: font.bold, fontSize: 13, color: green },
  panel: {
    gap: 8,
    padding: 14,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: 'rgba(74,222,168,0.4)',
  },
  title: { ...rtlText, fontFamily: font.bold, fontSize: 18, color: green },
  sub: { ...rtlText, fontFamily: font.regular, fontSize: 14, color: colors.muted },
  stats: { direction: 'ltr', flexDirection: 'row', gap: 8, marginTop: 4 },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.elevated },
  statMain: { backgroundColor: 'rgba(74,222,168,0.12)' },
  statNum: { fontFamily: font.bold, fontSize: 20, color: colors.text },
  statLabel: { ...rtlText, textAlign: 'center', fontFamily: font.regular, fontSize: 12, color: colors.muted },
  missing: { ...rtlText, fontFamily: font.bold, fontSize: 15, color: colors.text },
  track: { direction: 'ltr', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.elevated },
  fill: { height: '100%', borderRadius: 4, backgroundColor: green },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  help: { flexGrow: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 999, backgroundColor: colors.gold },
  helpText: { fontFamily: font.bold, fontSize: 15, color: colors.ink },
  save: { flexGrow: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 999, backgroundColor: colors.elevated },
  saveText: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  removeText: { color: colors.dangerText },
  note: { ...rtlText, fontFamily: font.medium, fontSize: 13, color: colors.link },
  private: { ...rtlText, fontFamily: font.regular, fontSize: 12, color: colors.muted },
  pressed: { opacity: 0.8 },
});
