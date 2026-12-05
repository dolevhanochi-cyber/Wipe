import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { OverlayRoll } from '@/components/feed/OverlayRoll';
import { colors, font, rtlText } from '@/constants/theme';
import type { FeedPhoto } from '@/lib/feed';
import { photoUrl } from '@/lib/feed';
import {
  deletionDeadline,
  formatRemaining,
  missingToNextLabel,
  progressToNext,
  stageBadge,
  type PhotoStage,
} from '@/lib/photo-rules';
import {
  rubberBandDx,
  swipeDecision,
  swipeDxFromPage,
  swipeIntensity,
  swipeTiltDeg,
} from '@/lib/swipe';
import { feedCardAcceptsVote } from '@/lib/feed-visibility';
import { openUndo, type UndoWindow } from '@/lib/undo-window';
import { canCastVote, type VoteValue } from '@/lib/votes';

const upRoll = require('@/assets/brand/buttons/btn-up.webp');
const downRoll = require('@/assets/brand/buttons/btn-down.webp');

type Props = {
  photo: FeedPhoto;
  viewerId: string | null;
  nowMs: number;
  busy: boolean;
  ownerView: boolean;
  onVote: (value: VoteValue) => void;
  onUndo: (previous: VoteValue | null) => void;
};

export function PhotoCard({ photo, viewerId, nowMs, busy, ownerView, onVote, onUndo }: Props) {
  const { t } = useTranslation();
  const deadline = deletionDeadline({
    stage: photo.stage,
    expires_at: photo.expires_at,
    grace_until: ownerView ? photo.grace_until : null,
  });
  const remaining = deadline ? formatRemaining(deadline.at, nowMs) : null;
  const progress = ownerView ? progressToNext(photo.stage, photo.likes_count) : null;
  const missingLabel = ownerView ? missingToNextLabel(photo.stage, photo.likes_count) : null;
  const downAllowed = photo.stage !== 'gold' && photo.stage !== 'star';
  const voting = !ownerView && feedCardAcceptsVote(viewerId, photo.owner_id);
  const votingRef = useRef(voting);
  const uri = photo.localImage ? null : photoUrl(photo.storage_path);
  const [dx, setDx] = useState(0);
  const [cardWidth, setCardWidth] = useState(320);
  const [undoWindow, setUndoWindow] = useState<UndoWindow | null>(null);
  const [flyX, setFlyX] = useState(0);
  const undoPrevious = useRef<VoteValue | null>(null);
  const reduced = prefersReducedMotion();
  const dxRef = useRef(0);
  const widthRef = useRef(320);
  const originX = useRef<number | null>(null);
  const crossed = useRef({ light: false, commit: false });

  useEffect(() => {
    votingRef.current = voting;
  }, [voting]);

  useEffect(() => {
    if (!undoWindow) return undefined;
    const remaining = undoWindow.deadlineMs - Date.now();
    const timer = setTimeout(() => setUndoWindow(null), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [undoWindow]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: (event) => {
        originX.current = event.nativeEvent.pageX;
        return false;
      },
      onMoveShouldSetPanResponder: (_, gesture) =>
        votingRef.current &&
        Math.abs(gesture.dx) > 8 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderGrant: () => {
        if (!votingRef.current) return;
        crossed.current = { light: false, commit: false };
      },
      onPanResponderMove: (event) => {
        if (!votingRef.current) return;
        const next = swipeDxFromPage(
          event.nativeEvent.pageX,
          originX.current ?? event.nativeEvent.pageX,
        );
        dxRef.current = next;
        setDx(next);
        const fraction = Math.abs(next) / widthRef.current;
        if (!crossed.current.light && fraction >= 0.1) {
          crossed.current.light = true;
          buzz(false);
        }
        if (!crossed.current.commit && fraction >= 0.35) {
          crossed.current.commit = true;
          buzz(true);
        }
        if (fraction < 0.1) crossed.current = { light: false, commit: false };
      },
      onPanResponderRelease: (event) => {
        if (!votingRef.current) return;
        finishDrag(
          swipeDxFromPage(event.nativeEvent.pageX, originX.current ?? event.nativeEvent.pageX),
        );
      },
      onPanResponderTerminate: () => {
        dxRef.current = 0;
        setDx(0);
      },
    }),
  ).current;

  function commitVote(value: VoteValue) {
    if (busy || !votingRef.current) return;
    const blocked = canCastVote({
      voterId: viewerId ?? '',
      ownerId: photo.owner_id,
      stage: photo.stage,
      value,
    });
    if (blocked) return;
    armUndo(photo.my_vote);
    onVote(value);
  }

  function armUndo(previous: VoteValue | null) {
    undoPrevious.current = previous;
    setUndoWindow(openUndo(Date.now()));
  }

  function finishDrag(gestureDx: number) {
    if (!votingRef.current) return;
    const blockedLeft = !downAllowed && gestureDx < 0;
    if (blockedLeft) {
      buzz(false);
      dxRef.current = 0;
      setDx(0);
      return;
    }
    const decision = swipeDecision(gestureDx, widthRef.current);
    const blocked =
      decision &&
      canCastVote({
        voterId: viewerId ?? '',
        ownerId: photo.owner_id,
        stage: photo.stage,
        value: decision,
      });
    if (decision && !blocked && !busy) {
      const previous = photo.my_vote;
      const travel = decision === 'like' ? widthRef.current : -widthRef.current;
      if (!reduced) setFlyX(travel);
      setTimeout(
        () => {
          setFlyX(0);
          setDx(0);
          armUndo(previous);
          onVote(decision);
        },
        reduced ? 0 : 220,
      );
    } else {
      setDx(0);
    }
    dxRef.current = 0;
  }

  const blockedLeft = !downAllowed && dx < 0;
  const displayDx = flyX !== 0 ? flyX : rubberBandDx(dx, cardWidth, downAllowed);
  const intensity = blockedLeft ? 0 : swipeIntensity(dx, cardWidth);
  const direction = dx === 0 || blockedLeft ? null : dx > 0 ? 'like' : 'down';
  const tilt = blockedLeft ? 0 : swipeTiltDeg(dx, cardWidth, reduced);
  const activeSize = reduced ? 72 : cardWidth * (0.1 + intensity * 0.22);

  return (
    <View
      testID="feed-card"
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        widthRef.current = width;
        setCardWidth(width);
      }}
      style={[
        styles.card,
        !reduced && {
          transform: [{ translateX: displayDx }, { rotateZ: `${tilt}deg` }],
        },
      ]}
    >
      <View style={styles.header}>
        {photo.avatar_url ? (
          <Image
            alt=""
            accessibilityLabel=""
            source={{ uri: photo.avatar_url }}
            style={styles.avatar}
          />
        ) : (
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>
              {(photo.demo ? t('demo.badge') : photo.username).slice(0, 1)}
            </Text>
          </View>
        )}
        <Text style={styles.username}>{photo.demo ? t('demo.badge') : photo.username}</Text>
      </View>
      <View
        style={styles.photoSlot}
        onTouchStart={
          voting
            ? (event) => {
                originX.current = event.nativeEvent.pageX;
              }
            : undefined
        }
        onPointerDown={
          voting
            ? (event) => {
                originX.current = event.nativeEvent.pageX;
              }
            : undefined
        }
        {...(voting ? responder.panHandlers : {})}
      >
        {photo.localImage || uri ? (
          <Image
            alt=""
            accessibilityLabel=""
            pointerEvents="none"
            source={photo.localImage ?? { uri: uri ?? '' }}
            style={styles.photo}
            contentFit="cover"
          />
        ) : null}
        <OverlayRoll
          dx={dx}
          cardWidth={cardWidth}
          downAllowed={downAllowed && voting}
          reducedMotion={reduced}
        />
        <View style={styles.badgeOnPhoto} pointerEvents="none">
          {photo.demo ? (
            <Text testID="demo-badge" style={styles.demoBadge}>
              {t('demo.badge')}
            </Text>
          ) : (
            <StagePill stage={photo.stage} />
          )}
        </View>
        {intensity > 0 && direction ? (
          <Text
            pointerEvents="none"
            style={[styles.swipeLabel, direction === 'down' && styles.swipeLabelLeft]}
          >
            {direction === 'like' ? t('common.wipe_up') : t('common.wipe_down')}
          </Text>
        ) : null}
        {blockedLeft ? (
          <View pointerEvents="none" style={styles.lock}>
            <View style={styles.lockPlate}>
              <LockIcon />
            </View>
          </View>
        ) : null}
      </View>
      {remaining ? (
        <Text style={[styles.timer, ownerView && deadline?.danger && styles.danger]}>
          {ownerView && deadline?.danger ? t('time.danger', { t: remaining }) : remaining}
        </Text>
      ) : null}
      {photo.caption ? (
        <Text style={styles.caption} numberOfLines={2}>
          {photo.caption}
        </Text>
      ) : null}
      {ownerView ? null : (
        <View style={styles.actions}>
          {downAllowed ? (
            <RollButton
              label={t('card.aria_wipe_down')}
              testID="roll-down"
              source={downRoll}
              size={direction === 'down' && intensity > 0 ? Math.max(72, activeSize) : 72}
              selected={photo.my_vote === 'down'}
              disabled={busy}
              onPress={() => commitVote('down')}
            />
          ) : (
            <View style={styles.rollSpacer} />
          )}
          <View style={styles.likeCluster}>
            <Text style={styles.likeCount}>{photo.likes_count}</Text>
            <RollButton
              label={t('card.aria_wipe_up')}
              testID="roll-up"
              source={upRoll}
              size={direction === 'like' && intensity > 0 ? Math.max(72, activeSize) : 72}
              selected={photo.my_vote === 'like'}
              disabled={busy}
              onPress={() => commitVote('like')}
            />
          </View>
        </View>
      )}
      {ownerView && progress ? (
        <View style={styles.progressBlock}>
          {missingLabel ? <Text style={styles.missing}>{missingLabel}</Text> : null}
          {progress.target !== null ? (
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.round(progress.ratio * 100)}%`,
                    backgroundColor: fillColor(photo.stage),
                  },
                ]}
              />
            </View>
          ) : null}
          {photo.privateUnavailable ? (
            <Text style={styles.missing}>{t('err.private_counts')}</Text>
          ) : (
            <Text style={styles.ownerCounts}>
              {`${photo.likes_count} ${t('common.wipe_up')} · ${photo.downs_count ?? 0} ${t('common.wipe_down')}`}
            </Text>
          )}
        </View>
      ) : null}
      {undoWindow ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => {
            if (busy) return;
            setUndoWindow(null);
            onUndo(undoPrevious.current);
          }}
          style={[styles.undo, busy && styles.disabled]}
          testID="vote-undo"
        >
          <Text style={styles.undoText}>{t('home.undo')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function StagePill({ stage }: { stage: PhotoStage }) {
  return (
    <View
      style={[
        styles.pill,
        stage === 'new' && styles.pillNew,
        stage === 'silver' && styles.pillSilver,
        stage === 'gold' && styles.pillGold,
        stage === 'star' && styles.pillStar,
      ]}
    >
      <Text
        style={[
          styles.pillText,
          stage === 'new' && styles.pillTextNew,
          (stage === 'silver' || stage === 'gold' || stage === 'star') && styles.pillTextInk,
        ]}
      >
        {stageBadge(stage)}
      </Text>
    </View>
  );
}

function RollButton({
  label,
  source,
  size,
  selected,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  source: number;
  size: number;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && !disabled && styles.pressed, disabled && styles.disabled]}
    >
      <Image
        alt=""
        accessibilityLabel=""
        pointerEvents="none"
        source={source}
        style={[
          { width: size, height: size, borderRadius: size / 2 },
          selected && styles.rollSelected,
        ]}
        contentFit="cover"
      />
    </Pressable>
  );
}

function fillColor(stage: PhotoStage): string {
  if (stage === 'silver') return colors.stage.silver;
  if (stage === 'gold') return colors.stage.gold;
  if (stage === 'star') return colors.stage.star;
  return colors.gold;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function LockIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
      <Path d="M7 10V8a5 5 0 0 1 10 0v2" stroke="#FFC928" strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M6 10h12v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-9z" stroke="#FFC928" strokeWidth={1.6} />
    </Svg>
  );
}

function buzz(strong: boolean) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(strong ? 18 : 8);
  }
}

const noTextSelect = {
  userSelect: 'none' as const,
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
};

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 20,
    borderRadius: 20,
    backgroundColor: colors.card,
    overflow: 'hidden',
    boxShadow: '0 12px 32px rgba(0,0,0,0.55), 0 2px 8px rgba(0,0,0,0.4)',
    ...noTextSelect,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontFamily: font.bold,
    color: colors.text,
  },
  username: {
    ...rtlText,
    flex: 1,
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.text,
  },
  photoSlot: {
    aspectRatio: 1,
    backgroundColor: colors.elevated,
    touchAction: 'pan-y',
    ...noTextSelect,
  },
  photo: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    userSelect: 'none',
  },
  lock: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockPlate: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 20, 36, 0.88)',
  },
  rollSelected: {
    borderWidth: 3,
    borderColor: '#FFC928',
    boxShadow: '0 0 0 4px rgba(255,201,40,0.55)',
  },
  demoBadge: {
    borderRadius: 999,
    backgroundColor: colors.gold,
    color: colors.ink,
    fontFamily: font.bold,
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  badgeOnPhoto: {
    position: 'absolute',
    top: 12,
    left: 12,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1.5,
    borderColor: colors.stage.outline,
  },
  pillNew: {
    backgroundColor: colors.stage.fresh,
    borderColor: colors.ink,
    boxShadow: '0 0 0 2px #F7F2E8',
  },
  pillSilver: {
    backgroundColor: colors.stage.silver,
  },
  pillGold: {
    backgroundColor: colors.stage.gold,
    borderColor: colors.stage.goldOutline,
  },
  pillStar: {
    backgroundColor: '#F7F2E8',
    borderColor: '#F7F2E8',
  },
  pillText: {
    fontFamily: font.bold,
    fontSize: 13,
    color: colors.text,
  },
  pillTextNew: {
    color: colors.stage.newLabel,
  },
  pillTextInk: {
    color: colors.ink,
  },
  swipeLabel: {
    position: 'absolute',
    top: 18,
    right: 16,
    color: colors.like,
    fontFamily: font.bold,
    fontSize: 22,
  },
  swipeLabelLeft: {
    right: undefined,
    left: 16,
    color: colors.unlike,
  },
  timer: {
    ...rtlText,
    paddingHorizontal: 16,
    paddingTop: 12,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.muted,
  },
  danger: {
    color: colors.danger,
  },
  caption: {
    ...rtlText,
    paddingHorizontal: 16,
    paddingTop: 6,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  actions: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  likeCluster: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  likeCount: {
    writingDirection: 'ltr',
    direction: 'ltr',
    fontFamily: font.bold,
    fontSize: 15,
    color: colors.like,
  },
  rollSpacer: {
    width: 72,
  },
  progressBlock: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  missing: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
  },
  track: {
    direction: 'ltr',
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.elevated,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  ownerCounts: {
    writingDirection: 'ltr',
    direction: 'ltr',
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
  },
  undo: {
    alignSelf: 'center',
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.gold,
  },
  undoText: {
    fontFamily: font.bold,
    fontSize: 14,
    color: colors.ink,
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.45,
  },
});
