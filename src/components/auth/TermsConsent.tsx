import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, font, rtlText } from '@/constants/theme';
import { agreeParts, consentLinks } from '@/lib/terms';

type Props = { checked: boolean; onChange: (next: boolean) => void };

/** A4: the consent box at sign-up, with age.agree and its three links. Render only when termsConsentCanShow(). */
export function TermsConsent({ checked, onChange }: Props) {
  const { t } = useTranslation();
  const links = consentLinks();
  const sentence = String(t('age.agree'));
  const plain = agreeParts(sentence).map((part) => part.text).join('');
  const open = (link: 'terms' | 'rules' | 'privacy') => {
    const target = links[link];
    if (!target) return;
    if (target.startsWith('/')) router.push(target as Href);
    else void Linking.openURL(target);
  };

  return (
    <View style={styles.row} testID="signup-terms">
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={plain}
        onPress={() => onChange(!checked)}
        style={styles.hit}
        testID="signup-terms-box"
      >
        <View style={[styles.box, checked && styles.boxOn]} />
      </Pressable>
      <Text style={styles.text}>
        {agreeParts(sentence).map((part, index) =>
          part.link && links[part.link] ? (
            <Text
              key={index}
              accessibilityRole="link"
              style={styles.link}
              onPress={() => open(part.link as 'terms' | 'rules' | 'privacy')}
              testID={`signup-terms-${part.link}`}
            >
              {part.text}
            </Text>
          ) : (
            <Text key={index}>{part.text}</Text>
          ),
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  hit: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
  },
  boxOn: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  text: {
    ...rtlText,
    flex: 1,
    fontFamily: font.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  link: {
    color: colors.link,
    textDecorationLine: 'underline',
  },
});
