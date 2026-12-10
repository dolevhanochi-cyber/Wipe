import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { FloatingSurface } from '@/components/shell/FloatingSurface';
import { SectionLabel } from '@/components/shell/SectionLabel';
import { feedSep } from '@/constants/feed-sep';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle } from '@/constants/tabbar';
import { colors, font } from '@/constants/theme';

type Accent = 'gold' | 'danger';

type Notice = {
  id: string;
  text: string;
  meta: string;
  accent?: Accent;
  action?: string;
};

function plain(value: string): string {
  return value.replace(/<\/?b>/g, '');
}

export default function NotificationsScreen() {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { preview, profile } = useAuth();
  const family = locale === 'en' ? font.english : font.regular;
  const strong = locale === 'en' ? font.englishBold : font.bold;
  const name = profile?.username ?? t('err.preview_name');
  const photo = t('stars.photo_of_week');
  const tr = (key: string, options?: Record<string, unknown>) => String(t(key, options as never));
  const groups = preview ? previewGroups(tr, name, photo) : [];
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.screen}
      scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
      contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}
      testID="notif-screen"
    >
      {groups.length === 0 ? (
        <>
          <SectionLabel compact title={t('common.today')} />
          <FloatingSurface>
            <Text style={[styles.empty, { fontFamily: family }]}>{t('notif.empty')}</Text>
          </FloatingSurface>
        </>
      ) : (
        groups.map((group) => (
          <View key={group.title} style={styles.group}>
            <SectionLabel compact title={group.title} />
            <FloatingSurface>
              {group.rows.map((row, index) => (
                <View key={row.id}>
                  <View style={styles.row}>
                    <View
                      style={[
                        styles.accent,
                        locale === 'he' ? styles.accentHe : styles.accentEn,
                        row.accent === 'gold' && styles.accentGold,
                        row.accent === 'danger' && styles.accentDanger,
                      ]}
                    />
                    <View
                      style={[
                        styles.thumb,
                        row.accent === 'danger' && styles.thumbDanger,
                      ]}
                    />
                    <View style={styles.copy}>
                      <Text style={[styles.text, { fontFamily: family }]}>{row.text}</Text>
                      <Text style={[styles.meta, { fontFamily: family }]}>{row.meta}</Text>
                    </View>
                    {row.action ? (
                      <Pressable accessibilityRole="button" style={styles.action}>
                        <Text style={[styles.actionText, { fontFamily: strong }]}>{row.action}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {index < group.rows.length - 1 ? (
                    <View
                      style={[
                        styles.divider,
                        { marginStart: feedSep.grouped.insetNotifications },
                      ]}
                    />
                  ) : null}
                </View>
              ))}
            </FloatingSurface>
          </View>
        ))
      )}
    </ScrollView>
  );
}

function previewGroups(
  t: (key: string, options?: Record<string, unknown>) => string,
  name: string,
  photo: string,
): { title: string; rows: Notice[] }[] {
  return [
    {
      title: t('common.today'),
      rows: [
        {
          id: 'gold',
          text: plain(t('notif.gold', { t: photo })),
          meta: t('notif.when_hour'),
          accent: 'gold',
          action: t('notif.to_story'),
        },
        {
          id: 'wow',
          text: t('notif.wow_many', { n: 3, t: photo }),
          meta: t('notif.when_2h'),
        },
        {
          id: 'danger',
          text: plain(t('notif.danger')),
          meta: `${t('common.only_you')} · ${t('notif.when_2h')}`,
          accent: 'danger',
        },
      ],
    },
    {
      title: t('common.this_week'),
      rows: [
        {
          id: 'follow',
          text: plain(t('notif.follow', { u: `\u2066${name}\u2069` })),
          meta: t('notif.day_wed'),
          action: t('notif.follow_back'),
        },
        {
          id: 'react',
          text: t('reaction.notif', { n: 5, t: photo }),
          meta: t('reaction.digest_title'),
        },
      ],
    },
    {
      title: t('common.earlier'),
      rows: [
        {
          id: 'silver',
          text: plain(t('notif.silver', { t: photo })),
          meta: t('notif.when_days', { n: 9 }),
        },
        {
          id: 'hidden',
          text: t('notif.hidden_pending', { t: photo }),
          meta: `${t('common.only_you')} · ${t('notif.when_days', { n: 12 })}`,
        },
      ],
    },
  ];
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: feedSep.grouped.gap,
  },
  group: {
    gap: 0,
  },
  empty: {
    padding: 16,
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
  },
  row: {
    minHeight: feedSep.notificationRow.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  accent: {
    position: 'absolute',
    width: feedSep.notificationRow.accent,
    top: 10,
    bottom: 10,
  },
  accentHe: {
    right: 0,
  },
  accentEn: {
    left: 0,
  },
  accentGold: {
    backgroundColor: feedSep.notificationRow.accentGold,
  },
  accentDanger: {
    backgroundColor: feedSep.notificationRow.accentDanger,
  },
  thumb: {
    width: feedSep.notificationRow.thumb,
    height: feedSep.notificationRow.thumb,
    borderRadius: feedSep.notificationRow.thumbRadius,
    backgroundColor: colors.elevated,
  },
  thumbDanger: {
    backgroundColor: colors.dangerTile,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  text: {
    fontSize: feedSep.notificationRow.textSize,
    lineHeight: feedSep.notificationRow.textSize * feedSep.notificationRow.line,
    color: colors.text,
  },
  meta: {
    fontSize: feedSep.notificationRow.metaSize,
    color: feedSep.notificationRow.metaColor,
  },
  action: {
    backgroundColor: colors.gold,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  actionText: {
    color: colors.ink,
    fontSize: 13,
  },
  divider: {
    height: 1,
    backgroundColor: feedSep.grouped.divider,
  },
});
