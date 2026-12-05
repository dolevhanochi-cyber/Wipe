import type { Href } from 'expo-router';
import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { Screen } from '@/components/ui/Screen';
import privacyEn from '@/content/privacy-beta-en.md';
import privacyHe from '@/content/privacy-beta-he.md';
import { colors, font, rtlText } from '@/constants/theme';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { privacyPageCanShow, visiblePrivacyText } from '@/lib/privacy-text';
import { turnstileEnabled } from '@/lib/turnstile';

export default function PrivacyScreen() {
  const { locale } = useLocale();
  if (!privacyPageCanShow(PRODUCT_CONFIG.privacyPageEnabled, PRODUCT_CONFIG.contactEmail)) {
    return <Redirect href={'/' as Href} />;
  }
  const source = locale === 'en' ? privacyEn : privacyHe;
  const text = visiblePrivacyText(source, {
    turnstile: turnstileEnabled(),
    push: PRODUCT_CONFIG.pushNotificationsEnabled,
    contactEmail: PRODUCT_CONFIG.contactEmail,
  });
  const family = locale === 'en' ? font.english : font.regular;

  return (
    <Screen>
      <Pressable
        accessibilityRole="link"
        testID="privacy-delete-account"
        onPress={() => router.push('/delete-account' as Href)}
      >
        <Text style={[styles.line, { fontFamily: family }]}>/delete-account</Text>
      </Pressable>
      <ScrollView testID="privacy-body">
        {text.split('\n').map((line, index) => (
          <Text key={`${index}-${line.slice(0, 24)}`} style={[styles.line, { fontFamily: family }]}>
            {line.length > 0 ? line : ' '}
          </Text>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: {
    ...rtlText,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
});
