import { StyleSheet, Text, View } from 'react-native';

import { BackLink } from '@/components/ui/BackLink';
import { colors, font, rtlText } from '@/constants/theme';

type Props = {
  title: string;
  body: string;
  showBack?: boolean;
};

export function PlaceholderScreen({ title, body, showBack = false }: Props) {
  return (
    <View style={styles.screen}>
      {showBack ? <BackLink href="/" /> : null}
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 24,
    paddingTop: 20,
  },
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 28,
    color: colors.text,
    marginBottom: 10,
  },
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
  },
});
