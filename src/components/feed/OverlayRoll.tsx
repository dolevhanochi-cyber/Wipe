import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Image as NativeImage, StyleSheet, View } from 'react-native';

import { overlayRoll, type OverlayFace, type OverlaySide } from '@/lib/swipe';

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
  for (const source of sources) {
    const resolved = NativeImage.resolveAssetSource(source);
    if (resolved?.uri) void Image.prefetch(resolved.uri);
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
    preloadOverlayRolls();
  }, []);

  const roll = overlayRoll(dx, cardWidth, downAllowed, reducedMotion);
  if (!roll) return null;
  const size = cardWidth * roll.widthFraction;

  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Image
        pointerEvents="none"
        source={faces[roll.side][roll.face]}
        style={{ width: size, height: size, opacity: roll.opacity }}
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
