import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { swipeLabelFill, swipeLabelPill } from '@/constants/photo-scrim';
import { colors, font, rtlText } from '@/constants/theme';
import { binSwipeAction, hoursInBin, type BinPhoto } from '@/lib/bin';
import { photoUrl } from '@/lib/feed';
import { formatRemaining } from '@/lib/photo-rules';
import { swipeDxFromPage, swipeIntensity } from '@/lib/swipe';

const upRoll = require('@/assets/brand/buttons/btn-up.webp');
const binIcon = require('@/assets/brand/bin/bin-tab-on.png');

type Props = {
  photo: BinPhoto;
  nowMs: number;
  busy: boolean;
  /** Right swipe or the roll button: a normal like, which is the rescue. */
  onRescue: () => void;
  /** Left swipe or the skip button. Nothing is recorded. */
  onSkip: () => void;
};

/**
 * One bin photo (spec 3 item 3, 7). Everyone but the owner sees: the bin badge, the like
 * count, their own vote, and the timer. No wipe downs, no R, no "missing", no progress.
 * Physical sides, as in the rest of the app: rescue on the right, skip on the left.
 */
export function BinCard({ photo, nowMs, busy, onRescue, onSkip }: Props) {
  const { t } = useTranslation();
  const [dx, setDx] = useState(0);
  const [width, setWidth] = useState(320);
  const widthRef = useRef(320);
  const originX = useRef<number | null>(null);
  const handlers = useRef({ onRescue, onSkip, busy });
  useEffect(() => {
    handlers.current = { onRescue, onSkip, busy };
  }, [onRescue, onSkip, busy]);
  const uri = photoUrl(photo.storage_path);
  const remaining = formatRemaining(photo.bin_ends_at, nowMs);

  // The handlers only touch the refs when a gesture fires, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponderCapture: (event) => {
        originX.current = event.nativeEvent.pageX;
        return false;
      },
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderMove: (event) => {
        setDx(swipeDxFromPage(event.nativeEvent.pageX, originX.current ?? event.nativeEvent.pageX));
      },
      onPanResponderRelease: (event) => {
        const moved = swipeDxFromPage(
          event.nativeEvent.pageX,
          originX.current ?? event.nativeEvent.pageX,
        );
        setDx(0);
        const decision = binSwipeAction(moved, widthRef.current);
        if (!decision || handlers.current.busy) return;
        if (decision === 'rescue') handlers.current.onRescue();
        else handlers.current.onSkip();
      },
      onPanResponderTerminate: () => setDx(0),
    }),
  );

  const intensity = swipeIntensity(dx, width);
  const rescuing = intensity > 0 && dx > 0;
  const skipping = intensity > 0 && dx < 0;

  return (
    <View
      testID="bin-card"
      onLayout={(event) => {
        widthRef.current = event.nativeEvent.layout.width;
        setWidth(event.nativeEvent.layout.width);
      }}
      style={[styles.card, { transform: [{ translateX: dx * 0.6 }] }]}
    >
      <View style={styles.header}>
        <View style={styles.timer} testID="bin-timer">
          <Text style={styles.timerText}>{remaining}</Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1}>
            {photo.username}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {t('bin.entered_ago', { n: hoursInBin(photo.bin_entered_at, nowMs) })}
          </Text>
        </View>
      </View>
      <View style={styles.frame} {...responder.panHandlers} testID="bin-photo">
        {uri ? (
          <Image alt="" accessibilityLabel="" pointerEvents="none" source={{ uri }} style={styles.photo} contentFit="cover" />
        ) : null}
        <View style={styles.badge} pointerEvents="none" testID="bin-badge">
          <Image alt="" accessibilityLabel="" source={binIcon} style={styles.badgeIcon} contentFit="contain" />
          <Text style={styles.badgeText}>{t('bin.badge')}</Text>
        </View>
        {rescuing ? (
          <Text style={[styles.swipeLabel, styles.swipeRescue]} pointerEvents="none">
            {t('bin.rescue_pop')}
          </Text>
        ) : null}
        {skipping ? (
          <Text style={[styles.swipeLabel, styles.swipeSkip]} pointerEvents="none">
            {t('bin.skip')}
          </Text>
        ) : null}
      </View>
      {photo.caption ? (
        <Text style={styles.caption} numberOfLines={2}>
          {photo.caption}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('card.aria_skip')}
          testID="bin-skip"
          disabled={busy}
          onPress={onSkip}
          style={({ pressed }) => [styles.skip, pressed && styles.pressed, busy && styles.disabled]}
        >
          <Text style={styles.skipArrow}>←</Text>
          <Text style={styles.skipText}>{t('bin.skip')}</Text>
        </Pressable>
        <View style={styles.rescueSide}>
          <View style={styles.rescueCopy}>
            <Text style={styles.likes} testID="bin-likes">
              {photo.likes_count}
            </Text>
            <Text style={styles.rescueLabel}>{t('bin.rescue_label')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('card.aria_rescue')}
            accessibilityState={{ selected: photo.my_vote === 'like', disabled: busy }}
            testID="bin-rescue"
            disabled={busy}
            onPress={onRescue}
            style={({ pressed }) => [pressed && styles.pressed, busy && styles.disabled]}
          >
            <Image alt="" accessibilityLabel="" pointerEvents="none" source={upRoll} style={styles.roll} contentFit="cover" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const green = colors.like;

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 20,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    userSelect: 'none',
  },
  header: {
    direction: 'ltr',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
  },
  who: { flex: 1 },
  name: { ...rtlText, fontFamily: font.bold, fontSize: 16, color: colors.text },
  meta: { ...rtlText, fontFamily: font.regular, fontSize: 13, color: colors.muted },
  timer: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(74,222,168,0.14)',
  },
  timerText: { fontFamily: font.bold, fontSize: 14, color: green },
  frame: { aspectRatio: 4 / 5, backgroundColor: colors.elevated },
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
  swipeLabel: {
    ...swipeLabelPill,
    position: 'absolute',
    top: '45%',
    fontFamily: font.bold,
    fontSize: 28,
  },
  swipeRescue: { right: 20, backgroundColor: swipeLabelFill.up },
  swipeSkip: { left: 20, backgroundColor: swipeLabelFill.down },
  caption: { ...rtlText, paddingHorizontal: 14, paddingTop: 10, fontFamily: font.regular, fontSize: 15, color: colors.text },
  actions: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
  },
  skip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    backgroundColor: colors.elevated,
  },
  skipArrow: { fontFamily: font.bold, fontSize: 18, color: colors.text },
  skipText: { fontFamily: font.medium, fontSize: 14, color: colors.muted },
  rescueSide: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rescueCopy: { alignItems: 'flex-end' },
  likes: { fontFamily: font.bold, fontSize: 20, color: colors.text },
  rescueLabel: { fontFamily: font.medium, fontSize: 12, color: green },
  roll: { width: 64, height: 64, borderRadius: 32 },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
});
