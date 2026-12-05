import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font, rtlText } from '@/constants/theme';
import { loadBlockList, unblockUser, type BlockedPerson } from '@/lib/blocks';

export default function BlockedUsersScreen() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [people, setPeople] = useState<BlockedPerson[] | null>(null);
  const [pending, setPending] = useState<BlockedPerson | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(() => {
    if (!userId) {
      setPeople([]);
      return;
    }
    loadBlockList()
      .then(setPeople)
      .catch(() => setPeople([]));
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  return (
    <Screen>
      <ScrollView>
        <Text style={styles.title}>{t('blocked.title')}</Text>
        {note ? (
          <Text style={styles.body} testID="unblock-toast">
            {note}
          </Text>
        ) : null}
        {people && people.length === 0 ? (
          <Text style={styles.body} testID="blocked-empty">
            {t('blocked.empty')}
          </Text>
        ) : null}
        {people?.map((person) => {
          const label = person.username
            ? person.display_name || person.username
            : t('blocked.profile_unavailable_title');
          const unavailable = !person.username;
          return (
            <View
              key={person.blocked_id}
              style={styles.row}
              testID={unavailable ? 'blocked-row-unavailable' : `blocked-row-${person.username}`}
            >
              <View style={styles.avatar}>
                <Text style={styles.letter}>{unavailable ? '' : label.slice(0, 1)}</Text>
              </View>
              <Text style={styles.name}>{label}</Text>
              <Pressable
                accessibilityRole="button"
                testID={unavailable ? 'unblock-unavailable' : `unblock-${person.username}`}
                onPress={() => setPending(person)}
                style={styles.unblock}
              >
                <Text style={styles.unblockLabel}>{t('blocked.unblock')}</Text>
              </Pressable>
            </View>
          );
        })}
        {pending ? (
          <View
            accessibilityRole="alert"
            accessibilityLabel={t('a11y.unblock_dialog')}
            testID="unblock-dialog"
            style={styles.dialog}
          >
            <Text style={styles.title}>
              {t('blocked.unblock_confirm_title', {
                u: pending.username
                  ? pending.display_name || pending.username
                  : t('blocked.profile_unavailable_title'),
              })}
            </Text>
            <Text style={styles.body}>{t('blocked.unblock_confirm_sub')}</Text>
            <Button
              label={t('blocked.unblock_confirm_cta')}
              testID="unblock-confirm"
              onPress={() => {
                if (!userId) return;
                const person = pending;
                void unblockUser(userId, person.blocked_id).then(() => {
                  setPeople((current) =>
                    (current ?? []).filter((item) => item.blocked_id !== person.blocked_id),
                  );
                  setNote(
                    t('blocked.unblocked_toast', {
                      u: person.username
                        ? person.display_name || person.username
                        : t('blocked.profile_unavailable_title'),
                    }),
                  );
                  setPending(null);
                });
              }}
            />
            <Button
              label={t('common.cancel')}
              variant="secondary"
              testID="unblock-cancel"
              onPress={() => setPending(null)}
            />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...rtlText,
    fontFamily: font.heading,
    fontSize: 28,
    color: colors.text,
    marginBottom: 12,
  },
  body: {
    ...rtlText,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    marginBottom: 12,
  },
  row: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    color: colors.text,
    fontFamily: font.bold,
  },
  name: {
    ...rtlText,
    flex: 1,
    color: colors.text,
    fontFamily: font.medium,
    fontSize: 16,
  },
  unblock: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
  },
  unblockLabel: {
    color: colors.unlike,
    fontFamily: font.medium,
  },
  dialog: {
    gap: 8,
    marginTop: 12,
  },
});
