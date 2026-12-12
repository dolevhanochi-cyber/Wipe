import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { BinCard } from '@/components/bin/BinCard';
import { BinOwnerCard } from '@/components/bin/BinOwnerCard';
import { colors, font, rtlText } from '@/constants/theme';
import type { BinPhoto, OwnBinPhoto } from '@/lib/bin';

type Props = {
  deck: BinPhoto[];
  own: OwnBinPhoto[];
  nowMs: number;
  busyId: string | null;
  /** A like. The caller records it and drops the photo from the deck. */
  onRescue: (photo: BinPhoto) => void;
  /** Local only. Nothing is written. */
  onSkip: (photo: BinPhoto) => void;
  /** v7.8a item 1: the owner removed one of their own bin photos (already soft-deleted on the server). */
  onRemoved?: (photo: OwnBinPhoto) => void;
  toast: string | null;
};

/** The fourth home tab (spec 11.15): the owner's own bin photos on top, then one deck, least time left first. */
export function BinTab({ deck, own, nowMs, busyId, onRescue, onSkip, onRemoved, toast }: Props) {
  const { t } = useTranslation();
  return (
    <View testID="bin-tab">
      <View style={styles.intro}>
        <Text style={styles.introTitle}>{t('bin.title')}</Text>
        <Text style={styles.introBody}>{t('bin.intro')}</Text>
      </View>
      {own.map((item) => (
        <BinOwnerCard
          key={item.photo.id}
          item={item}
          nowMs={nowMs}
          onRemoved={onRemoved ? () => onRemoved(item) : undefined}
        />
      ))}
      {deck.length === 0 && own.length === 0 ? (
        <Text style={styles.empty} testID="bin-empty">
          {t('bin.empty')}
        </Text>
      ) : null}
      {deck.map((photo) => (
        <BinCard
          key={photo.id}
          photo={photo}
          nowMs={nowMs}
          busy={busyId === photo.id}
          onRescue={() => onRescue(photo)}
          onSkip={() => onSkip(photo)}
        />
      ))}
      {toast ? (
        <Text style={styles.toast} accessibilityLiveRegion="polite" testID="bin-toast">
          {toast}
        </Text>
      ) : null}
    </View>
  );
}

/** Photos the viewer skipped in this session. Not stored: a skip is not a vote. */
export function useSkipped() {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  return {
    skipped,
    skip: (id: string) => setSkipped((current) => new Set(current).add(id)),
  };
}

const styles = StyleSheet.create({
  intro: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 14,
    gap: 4,
    borderRadius: 16,
    backgroundColor: 'rgba(74,222,168,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(74,222,168,0.35)',
  },
  introTitle: { ...rtlText, fontFamily: font.bold, fontSize: 17, color: colors.text },
  introBody: { ...rtlText, fontFamily: font.regular, fontSize: 14, color: colors.muted },
  empty: { ...rtlText, marginTop: 40, textAlign: 'center', fontFamily: font.regular, fontSize: 16, color: colors.faint },
  toast: { ...rtlText, textAlign: 'center', fontFamily: font.bold, fontSize: 14, color: colors.like, marginBottom: 12 },
});
