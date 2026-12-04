import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLocale } from '@/components/i18n/LocaleProvider';
import { BackLink } from '@/components/ui/BackLink';
import { colors, font } from '@/constants/theme';
import type { LocaleChoice } from '@/i18n/locale';

const CHOICES: LocaleChoice[] = ['auto', 'he', 'en'];

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { choice, setChoice, locale } = useLocale();
  const family = locale === 'en' ? font.english : font.regular;
  const heading = locale === 'en' ? font.englishBold : font.heading;

  return (
    <View style={styles.screen}>
      <BackLink href="/profile" />
      <Text style={[styles.title, { fontFamily: heading }]}>{t('settings.title')}</Text>
      <Text style={[styles.sub, { fontFamily: family }]}>{t('lang.sub')}</Text>
      {CHOICES.map((item) => {
        const selected = choice === item;
        return (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            testID={`locale-${item}`}
            onPress={() => void setChoice(item)}
            style={[styles.row, selected && styles.rowOn]}
          >
            <Text style={[styles.rowLabel, { fontFamily: family }]}>{t(`lang.${item}`)}</Text>
            {item === 'auto' ? (
              <Text style={[styles.rowSub, { fontFamily: family }]}>{t('lang.auto_sub')}</Text>
            ) : null}
          </Pressable>
        );
      })}
      <Text style={[styles.note, { fontFamily: family }]}>{t('lang.note')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    padding: 20,
    gap: 10,
  },
  title: {
    fontSize: 28,
    color: colors.text,
  },
  sub: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    marginBottom: 8,
  },
  row: {
    borderRadius: 16,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 4,
  },
  rowOn: {
    borderWidth: 1,
    borderColor: colors.gold,
  },
  rowLabel: {
    fontSize: 16,
    color: colors.text,
  },
  rowSub: {
    fontSize: 13,
    color: colors.muted,
  },
  note: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
});
