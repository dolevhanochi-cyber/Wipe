import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/constants/theme';
import { AVATAR_FACES, faceSource, normalizeFace, type AvatarFace } from '@/lib/avatar-face';

type Props = {
  value: number | null | undefined;
  onChange: (face: AvatarFace) => void;
  disabled?: boolean;
};

/** The 8 roll faces as one radio group (decision 24). Each option is at least 48×48. */
export function FacePicker({ value, onChange, disabled = false }: Props) {
  const { t } = useTranslation();
  const selected = normalizeFace(value);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('avatar.choose')} style={styles.grid} testID="face-picker">
      {AVATAR_FACES.map((face) => {
        const on = face === selected;
        return (
          <Pressable
            key={face}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={t('avatar.aria_option', { n: face, name: t(`face.${face}`) })}
            accessibilityHint={on ? t('avatar.aria_selected') : undefined}
            disabled={disabled}
            onPress={() => onChange(face)}
            style={[styles.option, on && styles.optionOn]}
            testID={`face-option-${face}`}
          >
            <Image alt="" accessibilityLabel="" source={faceSource(face)} style={styles.face} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 20,
  },
  option: {
    minWidth: 64,
    minHeight: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionOn: {
    borderColor: colors.goldLight,
  },
  face: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
});
