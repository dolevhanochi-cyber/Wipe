import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, font, rtlText } from '@/constants/theme';
import type { FeedPhoto } from '@/lib/feed';
import { photoUrl } from '@/lib/feed';
import {
  deletionDeadline,
  feedCardHeight,
  formatRemaining,
  missingToFirstGoal,
  progressToNext,
  stageBadge,
  type PhotoStage,
} from '@/lib/photo-rules';
import type { VoteValue } from '@/lib/votes';

type Props = {
  photo: FeedPhoto;
  nowMs: number;
  busy: boolean;
  onVote: (value: VoteValue) => void;
};

export function PhotoCard({ photo, nowMs, busy, onVote }: Props) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cardHeight = feedCardHeight(windowHeight, insets.top, insets.bottom);
  const deadline = deletionDeadline(photo);
  const remaining = deadline ? formatRemaining(deadline.at, nowMs) : null;
  const progress = progressToNext(photo.stage, photo.likes_count);
  const missing = missingToFirstGoal(photo.stage, photo.likes_count);
  const downAllowed = photo.stage !== 'gold' && photo.stage !== 'star';
  const uri = photoUrl(photo.storage_path);

  return (
    <View style={[styles.card, { height: cardHeight }]}>
      <View style={styles.header}>
        {photo.avatar_url ? (
          <Image source={{ uri: photo.avatar_url }} style={styles.avatar} />
        ) : (
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>{photo.username.slice(0, 1)}</Text>
          </View>
        )}
        <Text style={styles.username}>{photo.username}</Text>
        <Text style={styles.badge}>{stageBadge(photo.stage)}</Text>
      </View>
      <View style={styles.photoSlot}>
        {uri ? <Image source={{ uri }} style={styles.photo} contentFit="cover" /> : null}
      </View>
      <View style={styles.meta}>
        {missing !== null ? (
          <Text style={styles.missing}>{`\u2066\u200E${missing}\u2069`}</Text>
        ) : null}
        {remaining ? (
          <Text style={[styles.timer, deadline?.danger && styles.danger]}>
            {deadline?.danger ? `בסכנת מחיקה · ${remaining}` : remaining}
          </Text>
        ) : null}
        {photo.caption ? (
          <Text style={styles.caption} numberOfLines={2}>
            {photo.caption}
          </Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        <VoteButton
          label="Wipe up"
          selected={photo.my_vote === 'like'}
          disabled={busy}
          onPress={() => onVote('like')}
        />
        {downAllowed ? (
          <VoteButton
            label="Wipe down"
            selected={photo.my_vote === 'down'}
            disabled={busy}
            onPress={() => onVote('down')}
          />
        ) : null}
      </View>
      <View style={styles.progressBlock}>
        <Text style={styles.countNumber}>{progress.likes}</Text>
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
      </View>
      <View style={styles.countLine}>
        <Text style={styles.countNumber}>{photo.likes_count}</Text>
        <Text style={styles.countLabel}>wipe up</Text>
      </View>
      <View style={styles.countLine}>
        <Text style={styles.countNumber}>{photo.downs_count}</Text>
        <Text style={styles.countLabel}>wipe down</Text>
      </View>
    </View>
  );
}

function fillColor(stage: PhotoStage): string {
  if (stage === 'silver') return colors.stage.silver;
  if (stage === 'gold') return colors.stage.gold;
  if (stage === 'star') return colors.stage.star;
  return colors.stage.fresh;
}

function VoteButton({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.vote,
        selected && styles.voteSelected,
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.voteLabel, selected && styles.voteLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceMuted,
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
  badge: {
    fontSize: 22,
  },
  photoSlot: {
    flex: 1,
    minHeight: 80,
    backgroundColor: colors.surfaceMuted,
  },
  photo: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  meta: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 6,
  },
  missing: {
    writingDirection: 'ltr',
    direction: 'ltr',
    alignSelf: 'flex-start',
    fontFamily: font.bold,
    fontSize: 22,
    color: colors.text,
  },
  timer: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.muted,
  },
  danger: {
    color: colors.danger,
  },
  caption: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  vote: {
    flex: 1,
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  voteSelected: {
    backgroundColor: colors.text,
  },
  voteLabel: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.text,
  },
  voteLabelSelected: {
    color: colors.background,
  },
  pressed: {
    opacity: 0.75,
  },
  disabled: {
    opacity: 0.45,
  },
  progressBlock: {
    direction: 'ltr',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  track: {
    direction: 'ltr',
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  countLine: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  countNumber: {
    writingDirection: 'ltr',
    direction: 'ltr',
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.text,
  },
  countLabel: {
    writingDirection: 'ltr',
    direction: 'ltr',
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
  },
});
