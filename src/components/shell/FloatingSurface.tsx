import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { feedSep } from '@/constants/feed-sep';

export function FloatingSurface({
  children,
  testID,
  style,
}: {
  children: ReactNode;
  testID?: string;
  /** Layout only (for example flex in a row of cards). The surface look stays the same. */
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: feedSep.grouped.marginX,
    borderRadius: feedSep.grouped.radius,
    borderWidth: 1,
    borderColor: feedSep.grouped.borderColor,
    backgroundColor: feedSep.grouped.surfaceTop,
    boxShadow: feedSep.grouped.shadow,
    overflow: 'hidden',
    experimental_backgroundImage: `linear-gradient(180deg, ${feedSep.grouped.surfaceTop}, ${feedSep.grouped.surfaceBottom})`,
  },
});
