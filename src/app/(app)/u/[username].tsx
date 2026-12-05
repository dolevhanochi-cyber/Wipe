import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BlockDialog } from '@/components/account/BlockDialog';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors, font, rtlText } from '@/constants/theme';
import { emailIsVerified } from '@/lib/account-gate';
import { blockErrorMessage, blockUser, isBlockLimit, loadBlockPeer, unblockUser } from '@/lib/blocks';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { getSupabase } from '@/lib/supabase';

type Person = { id: string; username: string; display_name: string | null };

export default function OtherProfileScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ username: string }>();
  const username = Array.isArray(params.username) ? params.username[0] : params.username;
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [person, setPerson] = useState<Person | null | undefined>(undefined);
  const [blocked, setBlocked] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitSub, setLimitSub] = useState<string | null>(null);
  const mine = Boolean(userId && person && person.id === userId);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !username) return undefined;
    let active = true;
    void supabase
      .from('profiles')
      .select('id, username, display_name')
      .eq('username', username)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!active) return;
        if (data) {
          setPerson(data as Person);
          setBlocked(false);
          return;
        }
        if (!userId) {
          setPerson(null);
          return;
        }
        const { data: peers } = await supabase.rpc('my_block_list');
        const match = ((peers ?? []) as { blocked_id: string; username: string; display_name: string | null }[]).find(
          (row) => row.username === username,
        );
        if (!active) return;
        if (match) {
          setPerson({ id: match.blocked_id, username: match.username, display_name: match.display_name });
          setBlocked(true);
          return;
        }
        setPerson(null);
      });
    return () => {
      active = false;
    };
  }, [username, userId]);

  const name = person?.display_name || person?.username || username || '';
  const unavailable = !username || !getSupabase() || person === null;

  return (
    <Screen>
      {person === undefined && !unavailable ? null : unavailable ? (
        <Text style={styles.title} testID="profile-unavailable">
          {t('blocked.profile_unavailable_title')}
        </Text>
      ) : blocked ? (
        <View testID="profile-blocked">
          <Text style={styles.title}>{t('other.blocked_title', { u: name })}</Text>
          <Text style={styles.body}>{t('other.blocked_sub')}</Text>
          <Button
            label={t('other.unblock')}
            testID="profile-unblock"
            onPress={() => {
              if (!userId || !person) return;
              void unblockUser(userId, person.id).then(() => setBlocked(false));
            }}
          />
        </View>
      ) : (
        <View>
          <Text style={styles.title}>{name}</Text>
          {!mine ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.more')}
              testID="other-menu"
              onPress={() => setMenu((open) => !open)}
              style={styles.hit}
            >
              <Text style={styles.more}>···</Text>
            </Pressable>
          ) : null}
          {menu && !mine ? (
            <View testID="other-menu-box">
              <Text style={styles.body}>{t('other.menu_report')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('card.aria_block')}
                testID="other-block"
                onPress={() => {
                  if (!emailIsVerified(session?.user.email_confirmed_at)) {
                    setError(t('err.email_unverified'));
                    return;
                  }
                  setConfirm(true);
                }}
                style={styles.hit}
              >
                <Text style={styles.body}>{t('other.menu_block')}</Text>
              </Pressable>
              <Text style={styles.body}>{t('other.menu_copy')}</Text>
            </View>
          ) : null}
          {confirm && person && userId ? (
            <BlockDialog
              username={name}
              error={error}
              limitSub={limitSub}
              onCancel={() => setConfirm(false)}
              onConfirm={(alsoReport) => {
                void blockUser(userId, person.id)
                  .then(async () => {
                    setBlocked(true);
                    setConfirm(false);
                    if (alsoReport) setError(t('report.title_user'));
                    await loadBlockPeer(person.id);
                  })
                  .catch((caught) => {
                    setError(blockErrorMessage(caught));
                    setLimitSub(
                      isBlockLimit(caught)
                        ? t('blocked.limit_sub', { n: PRODUCT_CONFIG.blockDailyLimit })
                        : null,
                    );
                  });
              }}
            />
          ) : null}
        </View>
      )}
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
    marginBottom: 8,
  },
  more: {
    color: colors.muted,
    fontSize: 22,
  },
  hit: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
  },
});
