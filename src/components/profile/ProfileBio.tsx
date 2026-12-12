import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, type TextStyle } from 'react-native';

import { colors } from '@/constants/theme';
import { bioDirection } from '@/lib/bio';

type Props = {
  bio: string | null | undefined;
  /** My profile: an empty bio shows the muted "הוספת ביו". Someone else's: nothing at all. */
  own: boolean;
  onAdd?: () => void;
  family: string;
};

/** Web: dir="auto" on the element, and a long word breaks anywhere (handoff-bio section 1, 6). */
const WEB_TEXT = (Platform.OS === 'web' ? { overflowWrap: 'anywhere', wordBreak: 'break-word' } : {}) as TextStyle;
const WEB_DIR = (Platform.OS === 'web' ? { dir: 'auto' } : {}) as Record<string, string>;

/** v7.8a item 3: the bio under the name, same component on both profiles. Plain text, never links. */
export function ProfileBio({ bio, own, onAdd, family }: Props) {
  const { t } = useTranslation();
  const text = bio?.trim() ? bio : null;
  if (text) {
    const direction = bioDirection(text);
    return (
      <Text
        {...WEB_DIR}
        numberOfLines={3}
        ellipsizeMode="tail"
        accessibilityLabel={`${t('profile.bio_label')}: ${text}`}
        style={[styles.bio, { fontFamily: family }, direction ? { writingDirection: direction } : null, WEB_TEXT]}
        testID="profile-bio"
      >
        {text}
      </Text>
    );
  }
  if (!own || !onAdd) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('profile.bio_add')}
      onPress={onAdd}
      style={styles.addHit}
      testID="profile-bio-add"
    >
      <Text style={[styles.bio, styles.add, { fontFamily: family }]}>{t('profile.bio_add')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bio: {
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 15 * 1.45,
    color: colors.text,
    textAlign: 'auto',
    paddingHorizontal: 14,
    marginTop: 4,
    marginBottom: 10,
  },
  add: {
    color: colors.textSecondary,
    marginTop: 0,
    marginBottom: 0,
  },
  addHit: {
    minHeight: 44,
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 10,
    alignSelf: 'stretch',
  },
});
