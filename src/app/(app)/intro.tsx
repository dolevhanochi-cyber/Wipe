import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { colors, font, rtlText } from '@/constants/theme';
import { INTRO_KEY, introCards, markSeen } from '@/lib/onboarding';
import { defaultUploadThresholds, loadUploadThresholds } from '@/lib/thresholds';
import { usesDefaultGoals } from '@/lib/upload-flow';

/** F06: three short cards after the avatar step, each with big "הבא" and "דילוג". */
export default function IntroScreen() {
  const { t } = useTranslation();
  const [goals, setGoals] = useState(defaultUploadThresholds);
  const [index, setIndex] = useState(0);
  const cards = introCards(usesDefaultGoals(goals));
  const card = cards[Math.min(index, cards.length - 1)];
  const last = index >= cards.length - 1;

  useEffect(() => {
    let active = true;
    void loadUploadThresholds()
      .then((value) => {
        if (active) setGoals(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function finish() {
    markSeen(INTRO_KEY);
    router.replace('/' as Href);
  }

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.card} testID={`intro-card-${index}`}>
        <Text style={styles.title}>{t(card.title)}</Text>
        {card.body ? <Text style={styles.body}>{t(card.body)}</Text> : null}
      </View>
      <Button
        label={last ? t('onb.done_cta') : t('common.next')}
        onPress={() => (last ? finish() : setIndex((value) => value + 1))}
        testID="intro-next"
      />
      {!last ? (
        <>
          <View style={styles.gap} />
          <Button label={t('common.skip')} variant="secondary" onPress={finish} testID="intro-skip" />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    minHeight: 220,
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 30,
    lineHeight: 38,
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 18,
    lineHeight: 26,
    color: colors.text,
    textAlign: 'center',
    marginTop: 12,
  },
  gap: { height: 12 },
});
