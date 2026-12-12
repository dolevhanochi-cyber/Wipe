import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { StagePill } from '@/components/feed/PhotoCard';
import { cubeFrame, PHOTO_CUBE } from '@/constants/photo-cube';
import { photoScrimPill } from '@/constants/photo-scrim';
import { colors } from '@/constants/theme';
import { photoUrl, type FeedPhoto } from '@/lib/feed';

/**
 * v7.8a item 2: the profile pieces shared by my profile (screen 7) and someone else's (screen 8),
 * moved out of profile.tsx so both screens use the same ones (handoff-other-profile section 0).
 */

export function Stat({ n, label, family, strong }: { n: number; label: string; family: string; strong: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statN, { fontFamily: strong }]}>{`\u2066${n}\u2069`}</Text>
      <Text style={[styles.statLabel, { fontFamily: family }]}>{label}</Text>
    </View>
  );
}

export function Achieve({
  n,
  label,
  color,
  strong,
  family,
}: {
  n: number;
  label: string;
  color: string;
  strong: string;
  family: string;
}) {
  return (
    <View style={styles.achieveCell}>
      <Text style={[styles.achieveN, { fontFamily: strong }]}>{`\u2066${n}\u2069`}</Text>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.achieveLabel, { fontFamily: family }]}>{label}</Text>
    </View>
  );
}

/** Three cubes per row: (grid - 2 * padding - 2 * gap) / 3 (sep.photo_cube.S). */
export function galleryTileSize(gridWidth: number): number | undefined {
  if (gridWidth <= 0) return undefined;
  const { galleryGap, galleryPadding } = PHOTO_CUBE.S;
  return Math.floor((gridWidth - galleryPadding * 2 - galleryGap * 2) / 3);
}

/** Cube S: likes bottom-left; withStage adds the stage badge top-right (screen 8). Never downs. */
export function GalleryTile({
  photo,
  family,
  size,
  withStage = false,
}: {
  photo: FeedPhoto;
  family: string;
  size?: number;
  withStage?: boolean;
}) {
  const uri = photo.localImage ? null : photoUrl(photo.storage_path);
  return (
    <View testID="gallery-cube" style={[styles.tile, size ? { width: size } : null]}>
      <View style={styles.tileClip}>
        {photo.localImage ? (
          <Image source={photo.localImage} style={styles.tileImage} contentFit="cover" />
        ) : uri ? (
          <Image source={{ uri }} style={styles.tileImage} contentFit="cover" />
        ) : (
          <View style={styles.tileImage} />
        )}
      </View>
      {withStage ? (
        <View style={styles.tileStage} testID="gallery-cube-stage">
          <StagePill stage={photo.stage} />
        </View>
      ) : null}
      <Text style={[styles.tileLikes, { fontFamily: family }]}>{`\u2066${photo.likes_count}\u2069`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stat: {
    alignItems: 'center',
    gap: 2,
  },
  statN: {
    color: colors.text,
    fontSize: 20,
  },
  statLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  achieveCell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  achieveN: {
    color: colors.text,
    fontSize: 18,
  },
  achieveLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  /** Raised cube S (decision 66): the tile itself stays unclipped so the thickness and shadow show. */
  tile: {
    width: '30%',
    aspectRatio: 1,
    backgroundColor: colors.sunken,
    ...cubeFrame('S'),
  },
  tileClip: {
    flex: 1,
    borderRadius: PHOTO_CUBE.S.radius - PHOTO_CUBE.S.borderWidth,
    overflow: 'hidden',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  /** Physical top-right in both languages (handoff section 9). */
  tileStage: {
    position: 'absolute',
    top: 6,
    right: 6,
    transform: [{ scale: 0.8 }],
    transformOrigin: 'top right',
  },
  tileLikes: {
    ...photoScrimPill,
    position: 'absolute',
    left: 6,
    bottom: 6,
    fontSize: 12,
  },
});
