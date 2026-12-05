import { router } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useLocale } from '@/components/i18n/LocaleProvider';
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
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          hitSlop={4}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/profile' as Href);
          }}
          style={styles.back}
        >
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
            <Path
              d={locale === 'he' ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'}
              stroke={colors.text}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>
        <Text style={[styles.title, { fontFamily: heading }]}>{t('lang.title')}</Text>
        <View style={styles.back} />
      </View>
      <Text style={[styles.sub, { fontFamily: family }]}>{t('lang.sub')}</Text>
      {CHOICES.map((item) => {
        const selected = choice === item;
        return (
          <Pressable
            key={item}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            testID={`locale-${item}`}
            onPress={() => void setChoice(item)}
            style={[styles.row, locale === 'en' && styles.rowLtr, selected && styles.rowOn]}
          >
            <View style={[styles.rowMain, locale === 'en' && styles.rowLtr]}>
              <View style={[styles.radio, selected && styles.radioOn]}>
                {selected ? <View style={styles.radioDot} /> : null}
              </View>
              <View style={styles.rowCopy}>
                <Text
                  style={[
                    styles.rowLabel,
                    { fontFamily: family },
                    locale === 'en' && styles.rowLtr,
                  ]}
                >
                  {locale === 'en' && item === 'he' ? '\u200E' : ''}
                  {t(`lang.${item}`)}
                </Text>
                {item === 'auto' ? (
                  <Text style={[styles.rowSub, { fontFamily: family }]}>{t('lang.auto_sub')}</Text>
                ) : null}
              </View>
            </View>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    color: colors.text,
  },
  sub: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    marginBottom: 8,
  },
  rowLtr: {
    direction: 'ltr',
    writingDirection: 'ltr',
    textAlign: 'left',
    alignSelf: 'stretch',
  },
  row: {
    borderRadius: 16,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 10,
  },
  rowOn: {
    borderWidth: 1,
    borderColor: colors.gold,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowCopy: {
    flex: 1,
    gap: 4,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.gold,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.gold,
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
