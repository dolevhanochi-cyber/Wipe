import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';

const wowFace = require('@/assets/brand/faces/face-7-wow.webp');

export type WowDialogState =
  | { mode: 'loading' }
  | { mode: 'ready'; left: number }
  | { mode: 'locked' }
  | { mode: 'limit'; limit: number }
  | { mode: 'own' }
  | { mode: 'error'; message: string };

type Props = {
  state: WowDialogState;
  busy: boolean;
  onSend: () => void;
  onClose: () => void;
};

/** Spec 11.17: centred on the photo. A tap outside the box cancels. */
export function WowDialog({ state, busy, onSend, onClose }: Props) {
  const { t } = useTranslation();
  const gray = state.mode === 'locked' || state.mode === 'limit' || state.mode === 'own';
  let title = t('wow.pop_title');
  let sub: string | null = null;
  if (state.mode === 'locked') {
    title = t('wow.locked_title');
    sub = t('wow.locked_sub');
  } else if (state.mode === 'limit') {
    title = t('wow.limit_title');
    sub = t('wow.limit_sub', { n: state.limit });
  } else if (state.mode === 'own') {
    title = t('wow.err_own');
  } else if (state.mode === 'error') {
    sub = state.message;
  }

  return (
    <View style={StyleSheet.absoluteFill} testID="wow-dialog">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}
        testID="wow-dialog-backdrop"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, styles.backdrop]}
      />
      <View style={styles.center} pointerEvents="box-none">
        <View style={styles.box} accessibilityRole="alert" testID={`wow-dialog-${state.mode}`}>
          <Image
            alt=""
            accessibilityLabel=""
            source={wowFace}
            style={[styles.face, gray && styles.faceGray]}
            contentFit="contain"
          />
          <Text style={styles.title}>{title}</Text>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          {state.mode === 'ready' ? (
            <>
              <Pressable
                accessibilityRole="button"
                testID="wow-send"
                disabled={busy}
                onPress={onSend}
                style={({ pressed }) => [styles.send, (pressed || busy) && styles.pressed]}
              >
                <Text style={styles.sendText}>{t('wow.send')}</Text>
              </Pressable>
              <Text style={styles.left}>{t('wow.left', { n: state.left })}</Text>
            </>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function WowChip({ count, label }: { count: number; label: string }) {
  return (
    <View style={styles.chip} accessibilityLabel={label} testID="wow-chip">
      <Image alt="" accessibilityLabel="" source={wowFace} style={styles.chipFace} contentFit="contain" />
      <Text style={styles.chipText}>{count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(11,20,36,0.55)',
  },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  box: {
    width: '82%',
    maxWidth: 300,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
  },
  face: {
    width: 96,
    height: 96,
  },
  faceGray: {
    opacity: 0.45,
    filter: 'grayscale(1)',
  },
  title: {
    ...rtlText,
    textAlign: 'center',
    fontFamily: font.bold,
    fontSize: 18,
    color: colors.text,
  },
  sub: {
    ...rtlText,
    textAlign: 'center',
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.muted,
  },
  send: {
    alignSelf: 'stretch',
    alignItems: 'center',
    marginTop: 4,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: colors.gold,
  },
  sendText: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.ink,
  },
  left: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.8,
  },
  chip: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 3,
    paddingStart: 3,
    paddingEnd: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(11,20,36,0.72)',
  },
  chipFace: {
    width: 22,
    height: 22,
  },
  chipText: {
    fontFamily: font.bold,
    fontSize: 13,
    color: colors.text,
  },
});
