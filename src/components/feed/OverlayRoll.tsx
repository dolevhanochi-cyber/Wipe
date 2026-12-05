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

const sides: OverlaySide[] = ['like', 'down'];
const steps: OverlayFace[] = ['mild', 'medium', 'full'];
const sources = sides.flatMap((side) => steps.map((face) => faces[side][face]));

let warmed = false;

/** Decode the six rolls once so the first face change can cross-fade. */
export function preloadOverlayRolls(): void {
  if (warmed) return;
  warmed = true;
  try {
    const uris: string[] = [];
    for (const source of sources) {
      try {
        const uri = Asset.fromModule(source).uri;
        if (uri) uris.push(uri);
      } catch {
        // One missing face must not stop the others, or the feed.
      }
    }
    if (uris.length > 0) void Image.prefetch(uris, 'memory-disk').catch(() => undefined);
  } catch {
    // A preload failure must never take down the feed.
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
  const full = Math.max(cardWidth, 0) * OVERLAY_FULL_WIDTH;
  const scale = roll?.scale ?? 1;

  return (
    <View pointerEvents="none" style={styles.wrap}>
      <View pointerEvents="none" style={{ width: full, height: full, transform: [{ scale }] }}>
        {sides.flatMap((side) =>
          steps.map((face) => {
            const visible = roll?.side === side && roll.face === face;
            return (
              <Image
                key={`${side}-${face}`}
                pointerEvents="none"
                source={faces[side][face]}
                testID={`overlay-${side}-${face}`}
                style={[
                  styles.face,
                  { width: full, height: full },
                  {
                    opacity: visible ? roll.opacity : 0,
                    transitionProperty: 'opacity',
                    transitionDuration: reducedMotion ? '0ms' : '110ms',
                  },
                ]}
                contentFit="contain"
                cachePolicy="memory-disk"
                alt=""
                accessibilityLabel=""
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
            );
          }),
        )}
      </View>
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
  face: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
