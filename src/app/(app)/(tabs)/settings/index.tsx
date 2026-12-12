import { router } from 'expo-router';
import type { Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useAuth } from '@/auth/AuthProvider';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { FloatingSurface } from '@/components/shell/FloatingSurface';
import { SectionLabel } from '@/components/shell/SectionLabel';
import { feedSep } from '@/constants/feed-sep';
import { TAB_SCROLL_INDICATOR_INSETS, tabScrollPaddingStyle } from '@/constants/tabbar';
import { avatarFacesEnabled } from '@/lib/avatar-face';
import { profileEditEnabled } from '@/lib/edit-profile';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { privacyPageCanShow } from '@/lib/privacy-text';
import { APP_RELEASE } from '@/lib/release';
import { colors, font } from '@/constants/theme';
import type { LocaleChoice } from '@/i18n/locale';

const CHOICES: LocaleChoice[] = ['auto', 'he', 'en'];

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { choice, setChoice, locale } = useLocale();
  const { session, profile, preview, signOut } = useAuth();
  const family = locale === 'en' ? font.english : font.regular;
  const strong = locale === 'en' ? font.englishBold : font.medium;
  const heading = locale === 'en' ? font.englishBold : font.heading;
  const username = profile?.username ?? (preview ? t('err.preview_name') : '');
  const verified = Boolean(session?.user.email);
  const insets = useSafeAreaInsets();
  const [confirmLogout, setConfirmLogout] = useState(false);

  return (
    <ScrollView
      style={styles.screen}
      scrollIndicatorInsets={TAB_SCROLL_INDICATOR_INSETS}
      contentContainerStyle={[styles.content, { paddingBottom: tabScrollPaddingStyle(insets.bottom, Platform.OS) as number }]}
      testID="settings-screen"
    >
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
        <Text style={[styles.title, { fontFamily: heading }]}>{t('settings.title')}</Text>
        <View style={styles.back} />
      </View>

      <SectionLabel title={t('settings.group_account')} />
      <FloatingSurface>
        <SettingsRow
          label={t('auth.username')}
          sub={t('settings.username_locked_hint')}
          value={username ? `\u2066@${username}\u2069` : ''}
          locale={locale}
          family={family}
          strong={strong}
        />
        {profileEditEnabled() ? (
          <SettingsRow
            label={t('profile.edit')}
            sub={t('settings.display_name_hint')}
            locale={locale}
            family={family}
            strong={strong}
            testID="open-edit-profile"
            onPress={() => router.push('/settings/profile' as Href)}
          />
        ) : PRODUCT_CONFIG.placeholderSettingsEnabled ? (
          <SettingsRow
            label={t('auth.display_name')}
            sub={t('settings.display_name_hint')}
            value={username ? `\u2066${username}\u2069` : ''}
            locale={locale}
            family={family}
            strong={strong}
          />
        ) : null}
        <SettingsRow
          label={t('avatar.change')}
          locale={locale}
          family={family}
          strong={strong}
          testID="open-change-face"
          onPress={() => router.push((avatarFacesEnabled() ? '/avatar?change=1' : '/avatar') as Href)}
        />
        {PRODUCT_CONFIG.placeholderSettingsEnabled ? (
          <SettingsRow
            label={t('auth.password')}
            locale={locale}
            family={family}
            strong={strong}
          />
        ) : null}
        <SettingsRow
          label={t('auth.email')}
          value={verified ? t('settings.email_verified') : ''}
          valueColor={colors.like}
          locale={locale}
          family={family}
          strong={strong}
          last
        />
      </FloatingSurface>

      <SectionLabel title={t('settings.group_prefs')} />
      <FloatingSurface>
        <Text style={[styles.langLabel, { fontFamily: strong }]}>{t('settings.language')}</Text>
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
              style={[styles.langRow, selected && styles.langRowOn]}
            >
              <View style={[styles.radio, selected && styles.radioOn]}>
                {selected ? <View style={styles.radioDot} /> : null}
              </View>
              <Text
                style={[
                  styles.langText,
                  { fontFamily: family, textAlign: locale === 'en' ? 'left' : 'right' },
                ]}
              >
                {t(`lang.${item}`)}
              </Text>
            </Pressable>
          );
        })}
        {PRODUCT_CONFIG.placeholderSettingsEnabled ? (
          <>
            <View style={[styles.divider, { marginStart: feedSep.grouped.insetSettings }]} />
            <SettingsRow
              label={t('settings.notifications')}
              value={t('settings.notifications_val')}
              locale={locale}
              family={family}
              strong={strong}
              last
            />
          </>
        ) : null}
      </FloatingSurface>

      {PRODUCT_CONFIG.blockingEnabled ? (
        <>
          <SectionLabel title={t('settings.group_safety')} />
          <FloatingSurface>
            <SettingsRow
              label={t('settings.blocked')}
              locale={locale}
              family={family}
              strong={strong}
              last
              testID="open-blocked"
              onPress={() => router.push('/settings/blocked' as Href)}
            />
          </FloatingSurface>
        </>
      ) : null}

      {PRODUCT_CONFIG.placeholderSettingsEnabled ? (
        <>
          <FloatingSurface>
            <SettingsRow
              label={t('settings.my_reports')}
              locale={locale}
              family={family}
              strong={strong}
            />
            <SettingsRow
              label={t('settings.rules')}
              locale={locale}
              family={family}
              strong={strong}
              last
            />
          </FloatingSurface>
        </>
      ) : null}

      {privacyPageCanShow(PRODUCT_CONFIG.privacyPageEnabled, PRODUCT_CONFIG.contactEmail) ||
      PRODUCT_CONFIG.placeholderSettingsEnabled ? (
        <>
          <View testID="settings-part-2">
            <SectionLabel title={t('settings.group_info')} />
          </View>
          <FloatingSurface>
            {privacyPageCanShow(PRODUCT_CONFIG.privacyPageEnabled, PRODUCT_CONFIG.contactEmail) ? (
              <SettingsRow
                label={t('settings.privacy')}
                locale={locale}
                family={family}
                strong={strong}
                testID="open-privacy"
                onPress={() => router.push('/privacy' as Href)}
              />
            ) : null}
            {PRODUCT_CONFIG.placeholderSettingsEnabled ? (
              <>
                <SettingsRow label={t('settings.terms')} locale={locale} family={family} strong={strong} />
                <SettingsRow
                  label={t('settings.help')}
                  locale={locale}
                  family={family}
                  strong={strong}
                  last
                />
              </>
            ) : null}
          </FloatingSurface>
        </>
      ) : (
        <View testID="settings-part-2" />
      )}

      {/* B28 (v7.8a): no "יציאה" header right above the "יציאה" row; only the group spacing stays. */}
      <View style={styles.logoutGap} testID="settings-logout-gap" />
      <FloatingSurface>
        <SettingsRow
          label={t('settings.logout')}
          locale={locale}
          family={family}
          strong={strong}
          last
          testID="sign-out"
          onPress={() => setConfirmLogout(true)}
        />
      </FloatingSurface>
      {/* F27: one tap no longer signs out. */}
      {confirmLogout ? (
        <FloatingSurface testID="logout-confirm">
          <View style={styles.confirm}>
            <Text style={[styles.confirmTitle, { fontFamily: strong }]}>{t('settings.logout_confirm')}</Text>
            <View style={styles.confirmRow}>
              <Pressable
                accessibilityRole="button"
                testID="logout-cancel"
                onPress={() => setConfirmLogout(false)}
                style={styles.confirmButton}
              >
                <Text style={[styles.confirmText, { fontFamily: strong }]}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                testID="logout-confirm-yes"
                onPress={() => {
                  setConfirmLogout(false);
                  void signOut();
                }}
                style={[styles.confirmButton, styles.confirmDanger]}
              >
                <Text style={[styles.confirmText, styles.confirmDangerText, { fontFamily: strong }]}>{t('settings.logout')}</Text>
              </Pressable>
            </View>
          </View>
        </FloatingSurface>
      ) : null}

      {PRODUCT_CONFIG.accountDeletionEnabled ? (
        <>
          <FloatingSurface>
            <SettingsRow
              label={t('settings.delete_account')}
              sub={t('settings.delete_account_sub')}
              danger
              locale={locale}
              family={family}
              strong={strong}
              last
              testID="open-delete-account"
              onPress={() => router.push('/delete-account' as Href)}
            />
          </FloatingSurface>
          <Text style={[styles.note, { fontFamily: family }]} testID="settings-delete-note">
            {t('settings.delete_account_note')}
          </Text>
        </>
      ) : null}
      <Text style={[styles.version, { fontFamily: family }]} testID="settings-version">
        {t('settings.version', { v: APP_RELEASE })}
      </Text>
    </ScrollView>
  );
}

function SettingsRow({
  label,
  sub,
  value,
  valueColor,
  danger,
  last,
  locale,
  family,
  strong,
  onPress,
  testID,
}: {
  label: string;
  sub?: string;
  value?: string;
  valueColor?: string;
  danger?: boolean;
  last?: boolean;
  locale: 'he' | 'en';
  family: string;
  strong: string;
  onPress?: () => void;
  testID?: string;
}) {
  const body = (
    <View style={[styles.row, sub ? styles.rowSub : null]}>
      <View style={[styles.icon, danger && styles.iconDanger]} />
      <View style={styles.copy}>
        <Text style={[styles.rowLabel, { fontFamily: strong }, danger && styles.dangerText]}>
          {label}
        </Text>
        {sub ? <Text style={[styles.rowSubText, { fontFamily: family }]}>{sub}</Text> : null}
      </View>
      {value ? (
        <Text style={[styles.value, { fontFamily: family, color: valueColor ?? feedSep.settingsRow.valueColor }]}>
          {value}
        </Text>
      ) : null}
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
        <Path
          d={locale === 'he' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
          stroke={colors.muted}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
  return (
    <View>
      {onPress ? (
        <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
          {body}
        </Pressable>
      ) : (
        <View testID={testID}>{body}</View>
      )}
      {last ? null : <View style={[styles.divider, { marginStart: feedSep.grouped.insetSettings }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  // Same top space as a section header (feedSep.sectionHeader.paddingTop), without the label.
  logoutGap: { height: feedSep.sectionHeader.paddingTop },
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: feedSep.grouped.gap,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 8,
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
  row: {
    minHeight: feedSep.settingsRow.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  rowSub: {
    minHeight: feedSep.settingsRow.heightWithSub,
    paddingVertical: 8,
  },
  icon: {
    width: feedSep.settingsRow.icon,
    height: feedSep.settingsRow.icon,
    borderRadius: feedSep.settingsRow.iconRadius,
    /** theme_b row_icon_tile. */
    backgroundColor: colors.unlikePill,
  },
  iconDanger: {
    backgroundColor: colors.dangerTile,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontSize: feedSep.settingsRow.labelSize,
    color: colors.text,
  },
  rowSubText: {
    fontSize: 12,
    color: colors.muted,
  },
  value: {
    fontSize: feedSep.settingsRow.valueSize,
  },
  dangerText: {
    color: feedSep.settingsRow.deleteColor,
  },
  divider: {
    height: 1,
    backgroundColor: feedSep.grouped.divider,
  },
  langLabel: {
    paddingHorizontal: 14,
    paddingTop: 12,
    color: colors.text,
    fontSize: feedSep.settingsRow.labelSize,
  },
  langRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  langRowOn: {
    backgroundColor: 'rgba(255,201,40,0.08)',
  },
  langText: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.gold,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.gold,
  },
  note: {
    paddingHorizontal: 20,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  confirm: {
    padding: 16,
    gap: 12,
  },
  confirmTitle: {
    fontSize: 16,
    color: colors.text,
    writingDirection: 'rtl',
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 12,
  },
  confirmButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
  },
  confirmDanger: {
    backgroundColor: colors.dangerFill,
  },
  confirmText: {
    fontSize: 16,
    color: colors.text,
  },
  confirmDangerText: {
    color: colors.onDanger,
  },
  version: {
    textAlign: 'center',
    color: colors.muted,
    fontSize: 13,
    marginBottom: 12,
  },
});
