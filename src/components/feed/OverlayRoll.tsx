import { Asset } from 'expo-asset';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { OVERLAY_FULL_WIDTH, overlayRoll, type OverlayFace, type OverlaySide } from '@/lib/swipe';

const faces: Record<OverlaySide, Record<OverlayFace, number>> = {
  like: {
    mild: require('@/assets/brand/overlay/like-1-mild.webp'),
    medium: require('@/assets/brand/overlay/like-2-medium.webp'),
    full: require('@/assets/brand/overlay/like-3-full.webp'),
  },
  down: {
    mild: require('@/assets/brand/overlay/unlike-1-mild.webp'),
    medium: require('@/assets/brand/overlay/unlike-2-medium.webp'),
    full: require('@/assets/brand/overlay/unlike-3-full.webp'),
  },
};

const sources = Object.values(faces).flatMap((side) => Object.values(side));

let warmed = false;

/** Decode the six rolls once so the first drag does not pop an empty frame. */
export function preloadOverlayRolls(): void {
  if (warmed) return;
  warmed = true;
  try {
    for (const source of sources) {
      try {
        const uri = Asset.fromModule(source).uri;
        if (uri) void Image.prefetch(uri).catch(() => undefined);
      } catch {
        // One missing face must not stop the others, or the feed.
      }
    }
  } catch {
    // react-native-web has no Image.resolveAssetSource. Preload must never throw.
  }
}

export function OverlayRoll({
  dx,
  cardWidth,
  downAllowed,
  reducedMotion,
}: {
  dx: number;
  cardWidth: number;
  downAllowed: boolean;
  reducedMotion: boolean;
}) {
  useEffect(() => {
    try {
      preloadOverlayRolls();
    } catch {
      // The feed still renders if a roll cannot be decoded.
    }
  }, []);

  const roll = overlayRoll(dx, cardWidth, downAllowed, reducedMotion);
  if (!roll) return null;
  const full = Math.max(cardWidth, 0) * OVERLAY_FULL_WIDTH;

  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Image
        pointerEvents="none"
        source={faces[roll.side][roll.face]}
        style={{
          width: full,
          height: full,
          opacity: roll.opacity,
          transform: [{ scale: roll.scale }],
        }}
        contentFit="contain"
        transition={reducedMotion ? 0 : 110}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
