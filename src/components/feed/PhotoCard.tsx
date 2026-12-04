import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';
import type { FeedPhoto } from '@/lib/feed';
import { photoUrl } from '@/lib/feed';
import { deletionDeadline, formatRemaining, likesUntilGoal, stageBadge } from '@/lib/photo-rules';
import type { VoteValue } from '@/lib/votes';

type Props = {
  photo: FeedPhoto;
  nowMs: number;
  busy: boolean;
  onVote: (value: VoteValue) => void;
};

export function PhotoCard({ photo, nowMs, busy, onVote }: Props) {
  const deadline = deletionDeadline(photo);
  const remaining = deadline ? formatRemaining(deadline.at, nowMs) : null;
  const deficit = likesUntilGoal(photo.stage, photo.likes_count);
  const showDeficit = deficit !== null && deficit < 0;
  const downAllowed = photo.stage !== 'gold' && photo.stage !== 'star';
  const uri = photoUrl(photo.storage_path);

  return (
    <View style={styles.card}>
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
      {uri ? (
        <Image source={{ uri }} style={styles.photo} contentFit="cover" />
      ) : (
        <View style={styles.photo} />
      )}
      <View style={styles.meta}>
        {showDeficit ? <Text style={styles.deficit}>{deficit}</Text> : null}
        {remaining ? (
          <Text style={[styles.timer, deadline?.danger && styles.danger]}>
            {deadline?.danger ? `בסכנת מחיקה · ${remaining}` : remaining}
          </Text>
        ) : null}
        {photo.caption ? <Text style={styles.caption}>{photo.caption}</Text> : null}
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
      <Text style={styles.counts}>
        {photo.likes_count} wipe up · {photo.downs_count} wipe down
      </Text>
    </View>
  );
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
    paddingBottom: 28,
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
  photo: {
    width: '100%',
    aspectRatio: 4 / 5,
    backgroundColor: colors.surfaceMuted,
  },
  meta: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 6,
  },
  deficit: {
    ...rtlText,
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
  counts: {
    ...rtlText,
    paddingHorizontal: 16,
    paddingTop: 10,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
  },
});
