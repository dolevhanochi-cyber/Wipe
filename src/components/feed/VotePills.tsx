import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { votePillPieces, voteRowStyle, VOTE_PILLS } from '@/constants/vote-pills';
import { GOLD_BUTTON_GRADIENT } from '@/constants/colors';
import { colors, font } from '@/constants/theme';
import type { VoteValue } from '@/lib/votes';

const voteUp = require('@/assets/brand/buttons/vote-up.png');
const voteDown = require('@/assets/brand/buttons/vote-down.png');

type Props = {
  locale: 'he' | 'en';
  likes: number;
  myVote: VoteValue | null;
  downAllowed: boolean;
  busy: boolean;
  reducedMotion: boolean;
  label: string;
  likeLabel: string;
  unlikeLabel: string;
  onVote: (value: VoteValue) => void;
};

export function VotePills(props: Props) {
  return (
    <View testID="vote-row" style={voteRowStyle}>
      <VotePill kind="down" {...props} />
      <VotePill kind="like" {...props} />
    </View>
  );
}

function VotePill({
  kind,
  locale,
  likes,
  myVote,
  downAllowed,
  busy,
  reducedMotion,
  label,
  likeLabel,
  unlikeLabel,
  onVote,
}: Props & { kind: 'like' | 'down' }) {
  const like = kind === 'like';
  const locked = !like && !downAllowed;
  const disabled = busy || locked;
  const selected = !disabled && myVote === (like ? 'like' : 'down');
  const order = votePillPieces(locale, like || locked);
  const icon = (
    <View
      key="icon"
      testID={like ? 'vote-icon-like' : 'vote-icon-down'}
      style={[
        styles.circle,
        like ? styles.likeCircle : styles.unlikeCircle,
        selected && like && styles.likeCircleOn,
        locked && styles.iconMuted,
      ]}
    >
      <Image
        alt=""
        accessibilityLabel=""
        pointerEvents="none"
        source={like ? voteUp : voteDown}
        style={styles.icon}
        contentFit="contain"
      />
    </View>
  );
  const word = (
    <Text
      key="label"
      testID={like ? 'vote-label-like' : 'vote-label-down'}
      style={[styles.word, selected && like && styles.wordOnLike, locked && styles.wordMuted]}
    >
      {label}
    </Text>
  );
  const extra = like ? (
    <View key="extra" testID="vote-count" style={[styles.count, selected && styles.countOnLike]}>
      <Text style={[styles.countText, selected && styles.countTextOnLike]}>{likes}</Text>
    </View>
  ) : locked ? (
    <View key="extra" testID="vote-lock">
      <LockGlyph />
    </View>
  ) : null;
  const piece = { icon, label: word, extra };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={like ? likeLabel : unlikeLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      testID={like ? 'roll-up' : 'roll-down'}
      onPress={() => {
        if (disabled) return;
        onVote(like ? 'like' : 'down');
      }}
      style={({ pressed }) => [
        styles.pill,
        like ? styles.likePill : styles.unlikePill,
        selected && (like ? styles.likeOn : styles.unlikeOn),
        disabled && styles.pillOff,
        pressed && !disabled && styles.pressedDark,
        pressed && !disabled && !reducedMotion && styles.pressedScale,
      ]}
    >
      {selected ? (
        <View testID={like ? 'vote-check-like' : 'vote-check-down'} style={styles.check} pointerEvents="none">
          <CheckGlyph />
        </View>
      ) : null}
      <View testID={like ? 'vote-inner-like' : 'vote-inner-down'} style={styles.inner} pointerEvents="none">
        {order.map((name) => piece[name])}
      </View>
    </Pressable>
  );
}

function CheckGlyph() {
  return (
    <Svg width={12} height={12} viewBox="0 0 12 12">
      <Path
        d="M2 6.2 4.6 9 10 3"
        stroke={colors.onGold}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function LockGlyph() {
  return (
    <Svg width={VOTE_PILLS.lock} height={VOTE_PILLS.lock} viewBox="0 0 24 24" fill="none">
      <Path d="M8 11V8a4 4 0 0 1 8 0v3" stroke={colors.textSecondary} strokeWidth={1.8} strokeLinecap="round" />
      <Path
        d="M6.5 11h11v8.2a1.2 1.2 0 0 1-1.2 1.2H7.7a1.2 1.2 0 0 1-1.2-1.2V11z"
        stroke={colors.textSecondary}
        strokeWidth={1.8}
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  pill: {
    direction: 'ltr',
    flex: 1,
    height: VOTE_PILLS.rowHeight,
    minWidth: VOTE_PILLS.touchMin,
    minHeight: VOTE_PILLS.touchMin,
    borderRadius: VOTE_PILLS.pillRadius,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.unlikePill,
    boxShadow: '0 6px 14px rgba(8,14,30,.35), inset 0 1px 0 rgba(255,255,255,.08)',
  },
  likePill: { backgroundColor: colors.likePill, borderColor: colors.gold },
  unlikePill: { backgroundColor: colors.unlikePill, borderColor: 'rgba(255,255,255,.18)' },
  likeOn: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
    experimental_backgroundImage: GOLD_BUTTON_GRADIENT,
    boxShadow: `0 8px 22px rgba(255,201,40,.28), 0 0 0 3px ${colors.cardTop}, 0 0 0 5px ${colors.gold}`,
  },
  unlikeOn: {
    backgroundColor: 'rgba(255,107,107,0.22)',
    borderColor: colors.badgeBg,
    boxShadow: `0 6px 14px rgba(8,14,30,.35), 0 0 0 3px ${colors.cardTop}, 0 0 0 5px ${colors.gold}`,
  },
  pillOff: { opacity: 0.45, borderColor: 'rgba(225,231,240,0.45)' },
  pressedDark: { filter: 'brightness(0.8)' },
  pressedScale: { transform: [{ scale: 0.97 }] },
  inner: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VOTE_PILLS.iconGap,
  },
  circle: {
    width: VOTE_PILLS.iconCircle,
    height: VOTE_PILLS.iconCircle,
    borderRadius: VOTE_PILLS.iconCircle / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeCircle: { backgroundColor: 'rgba(74,222,168,0.20)', borderColor: 'rgba(74,222,168,0.55)' },
  unlikeCircle: { backgroundColor: 'rgba(255,107,107,0.22)', borderColor: 'rgba(255,107,107,0.60)' },
  likeCircleOn: { backgroundColor: colors.toast, borderColor: colors.toast },
  iconMuted: { filter: 'grayscale(0.7)' },
  icon: { width: VOTE_PILLS.icon, height: VOTE_PILLS.icon },
  word: {
    fontFamily: font.englishBold,
    fontSize: VOTE_PILLS.labelSize,
    fontWeight: '700',
    color: colors.text,
  },
  wordOnLike: { color: colors.onGold },
  wordMuted: { color: colors.textSecondary },
  count: {
    height: VOTE_PILLS.countHeight,
    minWidth: VOTE_PILLS.countMinWidth,
    paddingHorizontal: VOTE_PILLS.countPadX,
    borderRadius: VOTE_PILLS.countRadius,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** On the gold (liked) pill the count turns dark so it stays a chip. */
  countOnLike: { backgroundColor: colors.toast },
  countText: { fontFamily: font.englishBold, fontSize: 13, fontWeight: '700', color: colors.onGold },
  countTextOnLike: { color: colors.link },
  check: {
    position: 'absolute',
    left: 4,
    top: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.gold,
    borderWidth: 2,
    borderColor: colors.cardTop,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
});
