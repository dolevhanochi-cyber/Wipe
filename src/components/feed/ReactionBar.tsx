import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font } from '@/constants/theme';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { reactionChips } from '@/lib/reactions';

export const FACE_IMAGES: Record<number, number> = {
  1: require('@/assets/brand/faces/face-1-classic.webp'),
  2: require('@/assets/brand/faces/face-2-smile.webp'),
  3: require('@/assets/brand/faces/face-3-cool.webp'),
  4: require('@/assets/brand/faces/face-4-love.webp'),
  5: require('@/assets/brand/faces/face-5-laugh.webp'),
  6: require('@/assets/brand/faces/face-6-calm.webp'),
  8: require('@/assets/brand/faces/face-8-star.webp'),
};

type ButtonProps = {
  open: boolean;
  myFace: number | null;
  busy: boolean;
  onToggle: () => void;
  onChoose: (face: number) => void;
  onTouchFirst: () => void;
};

/** "+" at the photo's bottom physical-left, and the 7-face strip above it (rules.md). */
export function ReactionPicker({ open, myFace, busy, onToggle, onChoose, onTouchFirst }: ButtonProps) {
  const { t } = useTranslation();
  return (
    <>
      {open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
          testID="reaction-backdrop"
          onPointerDown={onTouchFirst}
          onTouchStart={onTouchFirst}
          onPress={onToggle}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {open ? (
        <View style={styles.strip} testID="reaction-strip" onPointerDown={onTouchFirst} onTouchStart={onTouchFirst}>
          {PRODUCT_CONFIG.reactionFaces.map((face) => {
            const name = t(`face.${face}`);
            const selected = myFace === face;
            return (
              <Pressable
                key={face}
                accessibilityRole="button"
                accessibilityLabel={selected ? t('reaction.aria_selected', { name }) : t('reaction.aria_choose', { name })}
                accessibilityState={{ selected, disabled: busy }}
                testID={`reaction-face-${face}`}
                disabled={busy}
                onPress={() => onChoose(face)}
                style={[styles.faceHit, selected && styles.faceSelected]}
              >
                <Image alt="" accessibilityLabel="" source={FACE_IMAGES[face]} style={styles.stripFace} contentFit="contain" />
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('reaction.aria_add')}
        accessibilityState={{ expanded: open }}
        testID="reaction-add"
        onPointerDown={onTouchFirst}
        onTouchStart={onTouchFirst}
        onPress={onToggle}
        style={styles.add}
      >
        <Image
          alt=""
          accessibilityLabel=""
          source={FACE_IMAGES[myFace ?? 1] ?? FACE_IMAGES[1]}
          style={styles.addFace}
          contentFit="contain"
        />
        <View style={styles.plus}>
          <Text style={styles.plusText}>+</Text>
        </View>
      </Pressable>
      {/* F11: the gold roll gets a visible word, not only an aria label. */}
      {!open ? (
        <View style={styles.addLabel} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
          <Text style={styles.addLabelText} testID="reaction-add-label">
            {t('reaction.add')}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** Counts row under the photo. Same for everyone, no names; the viewer's face is ringed gold. */
export function ReactionCounts({
  counts,
  myFace,
}: {
  counts: Record<string, number> | null | undefined;
  myFace: number | null;
}) {
  const { t } = useTranslation();
  const chips = reactionChips(counts);
  if (chips.length === 0) return null;
  return (
    <View style={styles.counts} testID="reaction-counts">
      {chips.map((chip) => (
        <View
          key={chip.face}
          testID={`reaction-count-${chip.face}`}
          accessibilityLabel={t('reaction.aria_count', { name: t(`face.${chip.face}`), n: chip.n })}
          style={[styles.countChip, myFace === chip.face && styles.countMine]}
        >
          <Text style={styles.countText}>{chip.n}</Text>
          <Image alt="" accessibilityLabel="" source={FACE_IMAGES[chip.face]} style={styles.countFace} contentFit="contain" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  add: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
  },
  addLabel: {
    position: 'absolute',
    left: 4,
    bottom: 60,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: colors.gold,
  },
  addLabelText: {
    fontFamily: font.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  addFace: {
    width: 38,
    height: 38,
  },
  plus: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
    borderWidth: 1.5,
    borderColor: colors.gold,
  },
  plusText: {
    fontFamily: font.bold,
    fontSize: 13,
    lineHeight: 15,
    color: colors.link,
  },
  strip: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 64,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(11,20,36,0.82)',
  },
  faceHit: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceSelected: {
    borderWidth: 2,
    borderColor: colors.gold,
  },
  stripFace: {
    width: 38,
    height: 38,
  },
  counts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  countChip: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 3,
    paddingStart: 10,
    paddingEnd: 4,
    borderRadius: 999,
    backgroundColor: colors.elevated,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  countMine: {
    borderColor: colors.gold,
  },
  countText: {
    fontFamily: font.bold,
    fontSize: 13,
    color: colors.text,
  },
  countFace: {
    width: 22,
    height: 22,
  },
});
