import { Image } from 'expo-image';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { UserFace } from '@/components/ui/UserFace';
import { StageIcon } from '@/components/feed/StageIcon';
import { OverlayRoll } from '@/components/feed/OverlayRoll';
import { PageCurl, useCurlMode, type PageCurlHandle, type PhotoRect } from '@/components/feed/PageCurl';
import type { CurlSide } from '@/lib/page-curl';
import { VotePills } from '@/components/feed/VotePills';
import { ReactionCounts, ReactionPicker } from '@/components/feed/ReactionBar';
import { WowChip, WowDialog, type WowDialogState } from '@/components/feed/WowDialog';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { feedSep } from '@/constants/feed-sep';
import { CARD_GRADIENT, gradientBg } from '@/constants/colors';
import { CUBE_SHEEN, PHOTO_CUBE } from '@/constants/photo-cube';
import { photoFrameStyle, VOTE_PILLS } from '@/constants/vote-pills';
import { swipeLabelFill, swipeLabelPill } from '@/constants/photo-scrim';
import { colors, font, rtlText } from '@/constants/theme';
import { BlockDialog } from '@/components/account/BlockDialog';
import { OwnPhotoDeleteConfirm } from '@/components/OwnPhotoDelete';
import { REPORT_REASON_KEYS } from '@/components/account/ReportReasons';
import { fileReport } from '@/lib/admin';
import { blockErrorMessage, blockUser, isBlockLimit } from '@/lib/blocks';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { reportErrorMessage } from '@/lib/report-errors';
import { avatarSource } from '@/lib/avatar-url';
import type { FeedPhoto } from '@/lib/feed';
import { photoUrl } from '@/lib/feed';
import { useSocialSchemaMissing } from '@/lib/social-schema';
import {
  deletionDeadline,
  formatRemaining,
  missingToNextLabel,
  nextGoal,
  ownerBarLabel,
  progressToNext,
  stageBadge,
  type PhotoStage,
} from '@/lib/photo-rules';
import {
  rubberBandDx,
  swipeDecision,
  swipeDxFromPage,
  swipeIntensity,
  swipeTiltDeg,
} from '@/lib/swipe';
import { agedLabel, feedCardAcceptsVote } from '@/lib/feed-visibility';
import { openUndo, type UndoWindow } from '@/lib/undo-window';
import { canDeleteOwnPhoto } from '@/lib/own-photo-delete';
import { profileHref } from '@/lib/profile-link';
import { canCastVote, type VoteValue } from '@/lib/votes';
import { applyReaction, nextReaction, setReaction } from '@/lib/reactions';
import { createLongPress, effectiveLikes, giveWow, loadWowStatus, WowError } from '@/lib/wow';

const upRoll = require('@/assets/brand/buttons/btn-up.webp');
const downRoll = require('@/assets/brand/buttons/btn-down.webp');

type Props = {
  photo: FeedPhoto;
  viewerId: string | null;
  nowMs: number;
  busy: boolean;
  ownerView: boolean;
  onVote: (value: VoteValue) => void;
  onUndo: (previous: VoteValue | null) => void;
  emailVerified?: boolean;
  /** reason: the report picked in the block dialog (bug 5), or null for a block only. */
  onBlocked?: (photo: FeedPhoto, alsoReport: boolean, reason: string | null) => void;
  /** v7.8a item 1: the owner deleted this photo (the server already soft-deleted it). */
  onDeleted?: (photo: FeedPhoto) => void;
  /** Home feed only. Profile keeps the previous card. */
  floating?: boolean;
  /** Decision 54: the card under this page (the next one in the feed). */
  nextPhoto?: FeedPhoto | null;
  /** Decision 54: set on the next card right after a swipe hand-off, so it plays the arrival. */
  arrival?: { side: CurlSide; key: number } | null;
  /** Decision 54: after the flip and pop, the feed moves to the next card. Return true if it did. */
  onSwipeHandOff?: (side: CurlSide, previous: VoteValue | null, value?: VoteValue) => boolean;
};

export function PhotoCard({
  photo,
  viewerId,
  nowMs,
  busy,
  ownerView,
  onVote,
  onUndo,
  emailVerified = true,
  onBlocked,
  onDeleted,
  floating = false,
  nextPhoto = null,
  arrival = null,
  onSwipeHandOff,
}: Props) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const deadline = deletionDeadline({
    stage: photo.stage,
    expires_at: photo.expires_at,
    grace_until: ownerView ? photo.grace_until : null,
  });
  const remaining = deadline ? formatRemaining(deadline.at, nowMs) : null;
  const socialMissing = useSocialSchemaMissing();
  const wowAllowed = Boolean(
    PRODUCT_CONFIG.wowEnabled && !socialMissing && viewerId && viewerId !== 'preview' && !photo.demo,
  );
  const reactionsShown = Boolean(
    PRODUCT_CONFIG.reactionsEnabled && !socialMissing && viewerId && viewerId !== 'preview' && !photo.demo,
  );
  const canReact = reactionsShown && viewerId !== photo.owner_id;
  const [reactionCounts, setReactionCounts] = useState(photo.reaction_counts ?? {});
  const [myFace, setMyFace] = useState<number | null>(photo.my_reaction ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reactBusy, setReactBusy] = useState(false);
  const reactionTouchRef = useRef(false);
  // A fresh feed row replaces what this card shows (adjusting state while rendering, not in an effect).
  const [seenReactions, setSeenReactions] = useState([photo.reaction_counts, photo.my_reaction]);
  if (seenReactions[0] !== photo.reaction_counts || seenReactions[1] !== photo.my_reaction) {
    setSeenReactions([photo.reaction_counts, photo.my_reaction]);
    setReactionCounts(photo.reaction_counts ?? {});
    setMyFace(photo.my_reaction ?? null);
  }
  const [wowCount, setWowCount] = useState(photo.wow_count ?? 0);
  const [seenWow, setSeenWow] = useState(photo.wow_count);
  if (seenWow !== photo.wow_count) {
    setSeenWow(photo.wow_count);
    setWowCount(photo.wow_count ?? 0);
  }
  // Owner only: progress and "missing" use likes + capped wow points (spec 11.17). Others never see them.
  const ownerLikes =
    ownerView && wowAllowed
      ? effectiveLikes(photo.likes_count, wowCount, nextGoal(photo.stage, photo.thresholds) ?? 0)
      : photo.likes_count;
  // Decision 23: the goals are the thresholds locked on this photo at upload.
  const progress = ownerView ? progressToNext(photo.stage, ownerLikes, photo.thresholds) : null;
  const missingLabel = ownerView ? missingToNextLabel(photo.stage, ownerLikes, photo.thresholds) : null;
  const barLabel = ownerView
    ? ownerBarLabel(photo.stage, photo.thresholds, { createdAt: photo.created_at, nowMs })
    : null;
  const downAllowed = photo.stage !== 'gold' && photo.stage !== 'star';
  const voting = !ownerView && feedCardAcceptsVote(viewerId, photo.owner_id);
  const votingRef = useRef(voting);
  const uri = photo.localImage ? null : photoUrl(photo.storage_path);
  const [dx, setDx] = useState(0);
  const [cardWidth, setCardWidth] = useState(320);
  const [undoWindow, setUndoWindow] = useState<UndoWindow | null>(null);
  const [flyX, setFlyX] = useState(0);
  const undoPrevious = useRef<VoteValue | null>(null);
  // B28-4 (F18): the vote just cast, so the undo shows "אהבת" / "לא אהבת" with it.
  const [undoVoteValue, setUndoVoteValue] = useState<VoteValue | null>(null);
  const reduced = prefersReducedMotion();
  const curlMode = useCurlMode(reduced);
  const curlRef = useRef<PageCurlHandle | null>(null);
  const curlOnRef = useRef(false);
  const [photoRect, setPhotoRect] = useState<PhotoRect | null>(null);
  const dxRef = useRef(0);
  const widthRef = useRef(320);
  const originX = useRef<number | null>(null);
  const crossed = useRef({ light: false, commit: false });
  const [wowDialog, setWowDialog] = useState<WowDialogState | null>(null);
  const [wowBusy, setWowBusy] = useState(false);
  const [wowNote, setWowNote] = useState<string | null>(null);
  const wowOpenRef = useRef(false);
  const openWowRef = useRef<() => void>(() => undefined);
  openWowRef.current = () => {
    if (!wowAllowed || wowOpenRef.current) return;
    wowOpenRef.current = true;
    dxRef.current = 0;
    setDx(0);
    buzz(false);
    if (viewerId === photo.owner_id) {
      setWowDialog({ mode: 'own' });
      return;
    }
    setWowDialog({ mode: 'loading' });
    void loadWowStatus()
      .then((status) => {
        if (!wowOpenRef.current) return;
        if (!status.unlocked) setWowDialog({ mode: 'locked' });
        else if (status.leftToday <= 0) setWowDialog({ mode: 'limit', limit: status.dailyLimit });
        else setWowDialog({ mode: 'ready', left: status.leftToday });
      })
      .catch((error) => {
        if (!wowOpenRef.current) return;
        setWowDialog({ mode: 'error', message: error instanceof Error ? error.message : String(error) });
      });
  };
  const longPress = useRef(createLongPress(() => openWowRef.current())).current;

  function chooseReaction(face: number) {
    if (reactBusy) return;
    const previous = myFace;
    const next = nextReaction(previous, face);
    const before = reactionCounts;
    setMyFace(next);
    setReactionCounts(applyReaction(before, previous, next));
    setPickerOpen(false);
    setReactBusy(true);
    void setReaction(photo.id, next)
      .then((result) => {
        setReactionCounts(result.counts);
        setMyFace(result.myFace);
      })
      .catch((error) => {
        setMyFace(previous);
        setReactionCounts(before);
        setWowNote(error instanceof Error ? error.message : String(error));
        setTimeout(() => setWowNote(null), 2500);
      })
      .finally(() => setReactBusy(false));
  }

  function releasePress() {
    longPress.up();
    reactionTouchRef.current = false;
  }

  function closeWow() {
    wowOpenRef.current = false;
    setWowDialog(null);
  }

  function sendWow() {
    if (wowBusy) return;
    setWowBusy(true);
    void giveWow(photo.id)
      .then((result) => {
        setWowCount(result.wowCount);
        closeWow();
        setWowNote(t('wow.sent'));
        setTimeout(() => setWowNote(null), 2500);
      })
      .catch((error) => {
        const kind = error instanceof WowError ? error.kind : 'other';
        if (kind === 'locked') setWowDialog({ mode: 'locked' });
        else if (kind === 'limit') setWowDialog({ mode: 'limit', limit: PRODUCT_CONFIG.wowDailyLimit });
        else if (kind === 'own') setWowDialog({ mode: 'own' });
        else setWowDialog({ mode: 'error', message: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => setWowBusy(false));
  }

  useEffect(() => {
    votingRef.current = voting;
  }, [voting]);

  useEffect(() => {
    if (!undoWindow) return undefined;
    const remaining = undoWindow.deadlineMs - Date.now();
    const timer = setTimeout(() => setUndoWindow(null), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [undoWindow]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: (event) => {
        originX.current = event.nativeEvent.pageX;
        return false;
      },
      onMoveShouldSetPanResponder: (_, gesture) =>
        votingRef.current &&
        !wowOpenRef.current &&
        !reactionTouchRef.current &&
        Math.abs(gesture.dx) > 8 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderGrant: () => {
        if (!votingRef.current) return;
        crossed.current = { light: false, commit: false };
      },
      onPanResponderMove: (event) => {
        if (!votingRef.current) return;
        if (curlRef.current?.busy()) return;
        const next = swipeDxFromPage(
          event.nativeEvent.pageX,
          originX.current ?? event.nativeEvent.pageX,
        );
        dxRef.current = next;
        setDx(next);
        const fraction = Math.abs(next) / widthRef.current;
        if (!crossed.current.light && fraction >= 0.1) {
          crossed.current.light = true;
          buzz(false);
        }
        if (!crossed.current.commit && fraction >= 0.35) {
          crossed.current.commit = true;
          buzz(true);
        }
        if (fraction < 0.1) crossed.current = { light: false, commit: false };
      },
      onPanResponderRelease: (event) => {
        if (!votingRef.current) return;
        if (curlRef.current?.busy()) return;
        finishDrag(
          swipeDxFromPage(event.nativeEvent.pageX, originX.current ?? event.nativeEvent.pageX),
        );
      },
      onPanResponderTerminate: () => {
        dxRef.current = 0;
        setDx(0);
      },
    }),
  ).current;

  function commitVote(value: VoteValue) {
    if (busy || !votingRef.current) return;
    const blocked = canCastVote({
      voterId: viewerId ?? '',
      ownerId: photo.owner_id,
      stage: photo.stage,
      value,
    });
    if (blocked) return;
    armUndo(photo.my_vote, value);
    onVote(value);
  }

  function armUndo(previous: VoteValue | null, value: VoteValue) {
    setUndoVoteValue(value);
    undoPrevious.current = previous;
    setUndoWindow(openUndo(Date.now()));
  }

  function finishDrag(gestureDx: number) {
    if (!votingRef.current) return;
    const blockedLeft = !downAllowed && gestureDx < 0;
    if (blockedLeft) {
      buzz(false);
      dxRef.current = 0;
      setDx(0);
      return;
    }
    const decision = swipeDecision(gestureDx, widthRef.current);
    const blocked =
      decision &&
      canCastVote({
        voterId: viewerId ?? '',
        ownerId: photo.owner_id,
        stage: photo.stage,
        value: decision,
      });
    if (curlOnRef.current) {
      // Decision 54: the page curl replaces the tilt and fly-out.
      if (decision && !blocked && !busy) {
        const previous = photo.my_vote;
        armUndo(previous, decision);
        onVote(decision);
        curlRef.current?.commit(gestureDx, (side) => {
          const handed = onSwipeHandOff ? onSwipeHandOff(side, previous, decision) : false;
          // The feed shows the undo for a handed-off card; this one has scrolled away.
          if (handed) setUndoWindow(null);
          return handed;
        });
      } else {
        curlRef.current?.snapBack(gestureDx);
      }
      dxRef.current = 0;
      setDx(0);
      return;
    }
    if (decision && !blocked && !busy) {
      const previous = photo.my_vote;
      const travel = decision === 'like' ? widthRef.current : -widthRef.current;
      if (!reduced) setFlyX(travel);
      setTimeout(
        () => {
          setFlyX(0);
          setDx(0);
          armUndo(previous, decision);
          onVote(decision);
        },
        reduced ? 0 : 220,
      );
    } else {
      setDx(0);
    }
    dxRef.current = 0;
  }

  const blockedLeft = !downAllowed && dx < 0;
  const curlOn = floating && voting;
  curlOnRef.current = curlOn;
  const displayDx = flyX !== 0 ? flyX : rubberBandDx(dx, cardWidth, downAllowed);
  const intensity = blockedLeft ? 0 : swipeIntensity(dx, cardWidth);
  const direction = dx === 0 || blockedLeft ? null : dx > 0 ? 'like' : 'down';
  const tilt = blockedLeft ? 0 : swipeTiltDeg(dx, cardWidth, reduced);
  const rollSize = floating ? feedSep.card.rollSize : 72;
  const activeSize = reduced ? rollSize : cardWidth * (0.1 + intensity * 0.22);
  const [menuOpen, setMenuOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [blockLimit, setBlockLimit] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState<string | null>(null);
  const [ownMenuOpen, setOwnMenuOpen] = useState(false);
  const [ownDeleteOpen, setOwnDeleteOpen] = useState(false);
  const canDelete = canDeleteOwnPhoto(viewerId, photo);
  // v7.8a item 2: the face, name and handle open the profile (not on demo cards or in preview).
  const canOpenProfile = Boolean(!photo.demo && photo.username && viewerId !== 'preview');
  const shownName = photo.demo ? t('demo.badge') : photo.username;
  const canReport = Boolean(
    viewerId && viewerId !== 'preview' && viewerId !== photo.owner_id && !photo.demo,
  );
  const avatarUri = avatarSource(photo.avatar_url);
  const hours = hoursAgo(photo.created_at, nowMs);

  return (
    <CardShell
      curlOn={curlOn}
      curlRef={curlRef}
      mode={curlMode}
      dx={blockedLeft ? 0 : dx}
      blockedShift={blockedLeft ? rubberBandDx(dx, cardWidth, downAllowed) : 0}
      downAllowed={downAllowed}
      photoRect={photoRect}
      photoUri={uri}
      next={
        nextPhoto
          ? {
              source: nextPhoto.localImage ?? nextSource(nextPhoto.storage_path),
              name: nextPhoto.demo ? t('demo.badge') : nextPhoto.username,
            }
          : null
      }
      arrival={arrival}
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        widthRef.current = width;
        setCardWidth(width);
      }}
      cardStyle={[
        styles.card,
        floating && styles.cardFloating,
        !curlOn && !reduced && {
          transform: [{ translateX: displayDx }, { rotateZ: `${tilt}deg` }],
        },
      ]}
    >
      <View
        style={[
          styles.header,
          floating && styles.headerFloating,
        ]}
      >
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={shownName}
          disabled={!canOpenProfile}
          onPress={() => router.push(profileHref(photo.username, photo.owner_id, viewerId) as Href)}
          style={[styles.whoHit, floating && { gap: feedSep.card.headerGap }]}
          testID={`card-who-${photo.id}`}
        >
          <UserFace
            face={photo.avatar_face}
            uri={photo.avatar_url ? (avatarUri ?? photo.avatar_url) : null}
            letter={shownName.slice(0, 1)}
            style={[styles.avatar, floating && styles.avatarFloating]}
            letterStyle={styles.avatarLetter}
            testID={`card-avatar-${photo.id}`}
          />
          {floating ? (
            <View style={styles.who}>
              <Text
                style={[styles.displayName, locale === 'en' && styles.englishName]}
                numberOfLines={1}
              >
                {shownName}
              </Text>
              <Text style={styles.metaLine} numberOfLines={1}>
                <Text style={styles.handle}>{`\u2066@${shownName}\u2069`}</Text>
                {` · ${agedLabel(hours)}`}
              </Text>
              {/* F10: the clock gets its own line so the name and age are not cut off. */}
              {remaining ? (
                <Text testID={`card-timer-${photo.id}`} style={[styles.timerChip, styles.timerLine, deadline?.danger && styles.danger]}>
                  {remaining}
                </Text>
              ) : null}
            </View>
          ) : (
            <Text style={styles.username}>{shownName}</Text>
          )}
        </Pressable>
        {floating && canReport ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.more')}
            testID={`report-open-${photo.id}`}
            onPress={() => {
              setMenuOpen((open) => !open);
              setBlockOpen(false);
            }}
            style={styles.menuHit}
          >
            <Text style={styles.more}>···</Text>
          </Pressable>
        ) : floating && canDelete ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.more')}
            testID={`own-menu-open-${photo.id}`}
            onPress={() => {
              setOwnMenuOpen((open) => !open);
              setOwnDeleteOpen(false);
            }}
            style={styles.menuHit}
          >
            <Text style={styles.more}>···</Text>
          </Pressable>
        ) : floating ? (
          <Text accessibilityLabel={t('common.more')} style={styles.more}>
            ···
          </Text>
        ) : null}
      </View>
      {ownMenuOpen && canDelete ? (
        <View style={styles.reportBox} testID={`own-menu-${photo.id}`}>
          <Pressable
            accessibilityRole="button"
            testID={`own-delete-${photo.id}`}
            onPress={() => {
              setOwnMenuOpen(false);
              setOwnDeleteOpen(true);
            }}
            style={styles.menuHit}
          >
            <Text style={[styles.reportReason, styles.deleteLabel]}>{t('common.delete')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID={`own-menu-cancel-${photo.id}`}
            onPress={() => setOwnMenuOpen(false)}
            style={styles.menuHit}
          >
            <Text style={[styles.reportReason, styles.menuCancel]}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
      ) : null}
      {ownDeleteOpen && canDelete ? (
        <OwnPhotoDeleteConfirm
          photoId={photo.id}
          onCancel={() => setOwnDeleteOpen(false)}
          onDeleted={() => {
            setOwnDeleteOpen(false);
            onDeleted?.(photo);
          }}
        />
      ) : null}
      {menuOpen && canReport ? (
        <View style={styles.reportBox} testID={`card-menu-${photo.id}`}>
          <Pressable
            accessibilityRole="button"
            testID={`card-report-${photo.id}`}
            onPress={() => {
              setReportOpen(true);
              setMenuOpen(false);
            }}
            style={styles.menuHit}
          >
            <Text style={styles.reportReason}>{t('card.menu_report')}</Text>
          </Pressable>
          {wowAllowed ? (
            <Pressable
              accessibilityRole="button"
              testID={`card-wow-${photo.id}`}
              onPress={() => {
                setMenuOpen(false);
                openWowRef.current();
              }}
              style={styles.menuHit}
            >
              <Text style={styles.reportReason}>{t('wow.menu')}</Text>
            </Pressable>
          ) : null}
          {PRODUCT_CONFIG.blockingEnabled ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('card.aria_block')}
            testID={`card-block-${photo.id}`}
            onPress={() => {
              if (!emailVerified) {
                setReportNote(t('err.email_unverified'));
                setMenuOpen(false);
                return;
              }
              setBlockError(null);
              setBlockLimit(null);
              setBlockOpen(true);
              setMenuOpen(false);
            }}
            style={styles.menuHit}
          >
            <Text style={styles.reportReason}>{t('card.menu_block')}</Text>
          </Pressable>
          ) : null}
          {/* F09: a way out of the menu. */}
          <Pressable
            accessibilityRole="button"
            testID={`card-menu-cancel-${photo.id}`}
            onPress={() => setMenuOpen(false)}
            style={styles.menuHit}
          >
            <Text style={[styles.reportReason, styles.menuCancel]}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
      ) : null}
      {PRODUCT_CONFIG.blockingEnabled && blockOpen && canReport && viewerId ? (
        <BlockDialog
          username={shownName}
          busy={blockBusy}
          error={blockError}
          limitSub={blockLimit}
          onCancel={() => setBlockOpen(false)}
          onConfirm={(alsoReport, reason) => {
            setBlockBusy(true);
            setBlockError(null);
            void blockUser(viewerId, photo.owner_id)
              .then(() => {
                setBlockOpen(false);
                onBlocked?.(photo, alsoReport, reason);
              })
              .catch((error) => {
                setBlockError(blockErrorMessage(error));
                setBlockLimit(
                  isBlockLimit(error)
                    ? t('blocked.limit_sub', { n: PRODUCT_CONFIG.blockDailyLimit })
                    : null,
                );
              })
              .finally(() => setBlockBusy(false));
          }}
        />
      ) : null}
      {reportOpen && canReport && viewerId ? (
        <View style={styles.reportBox} testID={`report-box-${photo.id}`}>
          <Text style={styles.reportTitle}>{t('report.title')}</Text>
          {PRODUCT_CONFIG.blockingEnabled ? (
          <Pressable
            accessibilityRole="button"
            testID={`report-block-user-${photo.id}`}
            onPress={() => {
              setReportOpen(false);
              setBlockOpen(true);
            }}
            style={styles.menuHit}
          >
            <Text style={styles.reportReason}>{t('report.block_user', { u: shownName })}</Text>
          </Pressable>
          ) : null}
          {REPORT_REASON_KEYS.map((reason) => (
            <Pressable
              key={reason}
              accessibilityRole="button"
              testID={`report-${photo.id}-${reason}`}
              onPress={() => {
                void fileReport({
                  reporterId: viewerId,
                  photoId: photo.id,
                  reason: t(`report.${reason}`),
                })
                  .then(() => {
                    setReportNote(t('report.sent_title'));
                    setReportOpen(false);
                  })
                  .catch((error) => setReportNote(reportErrorMessage(error)));
              }}
            >
              <Text style={styles.reportReason}>{t(`report.${reason}`)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {reportNote ? <Text style={styles.reportNote}>{reportNote}</Text> : null}
      {wowNote ? (
        <Text style={styles.reportNote} accessibilityLiveRegion="polite" testID="wow-sent">
          {wowNote}
        </Text>
      ) : null}
      <View
        testID={floating ? 'photo-frame' : undefined}
        style={floating ? photoFrameStyle : styles.photoSlot}
        onLayout={
          floating
            ? (event) => {
                const { x, y, width, height } = event.nativeEvent.layout;
                const inset = VOTE_PILLS.framePadding + VOTE_PILLS.frameBorder;
                setPhotoRect({ x: x + inset, y: y + inset, width: width - inset * 2, height: height - inset * 2 });
              }
            : undefined
        }
        onTouchStart={
          voting || wowAllowed
            ? (event) => {
                originX.current = event.nativeEvent.pageX;
                if (wowAllowed && !reactionTouchRef.current) {
                  longPress.down(event.nativeEvent.pageX, event.nativeEvent.pageY);
                }
              }
            : undefined
        }
        onPointerDown={
          voting || wowAllowed
            ? (event) => {
                originX.current = event.nativeEvent.pageX;
                if (wowAllowed && !reactionTouchRef.current) {
                  longPress.down(event.nativeEvent.pageX, event.nativeEvent.pageY);
                }
              }
            : undefined
        }
        onTouchMove={
          wowAllowed
            ? (event) => longPress.move(event.nativeEvent.pageX, event.nativeEvent.pageY)
            : undefined
        }
        onPointerMove={
          wowAllowed
            ? (event) => longPress.move(event.nativeEvent.pageX, event.nativeEvent.pageY)
            : undefined
        }
        onTouchEnd={wowAllowed || canReact ? () => releasePress() : undefined}
        onPointerUp={wowAllowed || canReact ? () => releasePress() : undefined}
        onPointerCancel={wowAllowed || canReact ? () => releasePress() : undefined}
        {...(voting ? responder.panHandlers : {})}
      >
        <View style={floating ? styles.photoInner : styles.photoFill}>
        {photo.localImage || uri ? (
          <Image
            alt=""
            accessibilityLabel=""
            pointerEvents="none"
            source={photo.localImage ?? { uri: uri ?? '' }}
            style={styles.photo}
            contentFit="cover"
          />
        ) : null}
        {floating ? <View testID="photo-cube-sheen" pointerEvents="none" style={styles.cubeSheen} /> : null}
        {curlOn ? null : (
        <OverlayRoll
          dx={dx}
          cardWidth={cardWidth}
          downAllowed={downAllowed && voting}
          reducedMotion={reduced}
        />
        )}
        <View
          style={floating ? styles.badgePhysicalRight : styles.badgeOnPhoto}
          pointerEvents="none"
        >
          {photo.demo ? (
            <Text testID="demo-badge" style={styles.demoBadge}>
              {t('demo.badge')}
            </Text>
          ) : (
            <StagePill stage={photo.stage} />
          )}
        </View>
        {!curlOn && intensity > 0 && direction ? (
          <Text
            pointerEvents="none"
            style={[styles.swipeLabel, direction === 'down' && styles.swipeLabelLeft]}
          >
            {direction === 'like' ? t('common.wipe_up') : t('common.wipe_down')}
          </Text>
        ) : null}
        {wowAllowed && wowCount > 0 ? (
          <View style={styles.wowChipSpot} pointerEvents="none">
            <WowChip count={wowCount} label={t('wow.count_aria', { n: wowCount })} />
          </View>
        ) : null}
        {canReact ? (
          <ReactionPicker
            open={pickerOpen}
            myFace={myFace}
            busy={reactBusy}
            onToggle={() => setPickerOpen((open) => !open)}
            onChoose={chooseReaction}
            onTouchFirst={() => {
              reactionTouchRef.current = true;
              longPress.up();
            }}
          />
        ) : null}
        {wowDialog ? (
          <WowDialog state={wowDialog} busy={wowBusy} onSend={sendWow} onClose={closeWow} />
        ) : null}
        {blockedLeft ? (
          <View pointerEvents="none" style={styles.lock}>
            <View style={styles.lockPlate}>
              <LockIcon />
            </View>
          </View>
        ) : null}
        </View>
      </View>
      {reactionsShown ? <ReactionCounts counts={reactionCounts} myFace={myFace} /> : null}
      {remaining && !floating ? (
        <Text style={[styles.timer, ownerView && deadline?.danger && styles.danger]}>
          {ownerView && deadline?.danger ? t('time.danger', { t: remaining }) : remaining}
        </Text>
      ) : null}
      {!floating && photo.caption ? (
        <Text style={styles.caption} numberOfLines={2}>
          {photo.caption}
        </Text>
      ) : null}
      {ownerView ? null : floating ? (
        <VotePills
          locale={locale}
          likes={photo.likes_count}
          myVote={photo.my_vote}
          downAllowed={downAllowed}
          busy={busy}
          reducedMotion={reduced}
          label={t('card.vote_label')}
          likeLabel={t('card.aria_wipe_up')}
          unlikeLabel={t('card.aria_wipe_down')}
          onVote={commitVote}
        />
      ) : (
        <View style={styles.actions}>
          {downAllowed ? (
            <View style={styles.voteSide}>
              <RollButton
                label={t('card.aria_wipe_down')}
                testID="roll-down"
                source={downRoll}
                size={
                  direction === 'down' && intensity > 0 ? Math.max(rollSize, activeSize) : rollSize
                }
                selected={photo.my_vote === 'down'}
                disabled={busy}
                onPress={() => commitVote('down')}
              />
            </View>
          ) : (
            <View style={styles.rollSpacer} />
          )}
          <View style={styles.actionMiddle} />
          <View style={styles.likeCluster}>
            <Text style={styles.likeCount}>{photo.likes_count}</Text>
            <RollButton
              label={t('card.aria_wipe_up')}
              testID="roll-up"
              source={upRoll}
              size={
                direction === 'like' && intensity > 0 ? Math.max(rollSize, activeSize) : rollSize
              }
              selected={photo.my_vote === 'like'}
              disabled={busy}
              onPress={() => commitVote('like')}
            />
          </View>
        </View>
      )}
      {floating && photo.caption ? (
        <Text
          testID="card-caption"
          style={[styles.caption, styles.captionFloating, ownerView && styles.captionAfterPhoto]}
          numberOfLines={2}
        >
          <Text style={styles.captionName}>{shownName} </Text>
          {photo.caption}
        </Text>
      ) : null}
      {ownerView && progress ? (
        <View style={styles.progressBlock}>
          {missingLabel ? <Text style={styles.missing}>{missingLabel}</Text> : null}
          {barLabel ? (
            <Text testID="owner-bar-12h" style={styles.missing}>
              {barLabel}
            </Text>
          ) : null}
          {wowAllowed && wowCount > 0 ? (
            <Text style={styles.ownerCounts} testID="wow-owner-note">
              {t('wow.owner_note', { v: PRODUCT_CONFIG.wowValue })}
            </Text>
          ) : null}
          {progress.target !== null ? (
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.round(progress.ratio * 100)}%`,
                    backgroundColor: fillColor(photo.stage),
                  },
                ]}
              />
            </View>
          ) : null}
          {photo.privateUnavailable ? (
            <Text style={styles.missing}>{t('err.private_counts')}</Text>
          ) : (
            <Text style={styles.ownerCounts}>
              {`${photo.likes_count} ${t('common.wipe_up')} · ${photo.downs_count ?? 0} ${t('common.wipe_down')}`}
            </Text>
          )}
        </View>
      ) : null}
      {undoWindow ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => {
            if (busy) return;
            setUndoWindow(null);
            onUndo(undoPrevious.current);
          }}
          style={[styles.undo, busy && styles.disabled]}
          testID="vote-undo"
        >
          {undoVoteValue ? (
            <Text style={styles.undoText} testID="vote-feedback">
              {`${t(undoVoteValue === 'like' ? 'home.voted_up' : 'home.voted_down')} · `}
            </Text>
          ) : null}
          <Text style={styles.undoText}>{t('home.undo')}</Text>
        </Pressable>
      ) : null}
    </CardShell>
  );
}

function nextSource(path: string | null | undefined): { uri: string } | null {
  if (!path) return null;
  const uri = photoUrl(path);
  return uri ? { uri } : null;
}

/** Decision 54: the floating voting card is the page; anything else stays a plain card. */
function CardShell({
  curlOn,
  curlRef,
  mode,
  dx,
  blockedShift,
  downAllowed,
  photoRect,
  photoUri,
  next,
  arrival,
  onLayout,
  cardStyle,
  children,
}: {
  curlOn: boolean;
  curlRef: RefObject<PageCurlHandle | null>;
  mode: ReturnType<typeof useCurlMode>;
  dx: number;
  blockedShift: number;
  downAllowed: boolean;
  photoRect: PhotoRect | null;
  photoUri: string | null;
  next: Parameters<typeof PageCurl>[0]['next'];
  arrival: { side: CurlSide; key: number } | null;
  onLayout: (event: LayoutChangeEvent) => void;
  cardStyle: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  if (!curlOn && !arrival) {
    return (
      <View testID="feed-card" onLayout={onLayout} style={cardStyle}>
        {children}
      </View>
    );
  }
  const flat = StyleSheet.flatten(cardStyle) ?? {};
  const { marginHorizontal, marginBottom, ...pageStyle } = flat;
  return (
    <PageCurl
      ref={curlRef}
      enabled={curlOn}
      mode={mode}
      dx={dx}
      blockedShift={blockedShift}
      downAllowed={downAllowed}
      photoRect={photoRect}
      photoUri={photoUri}
      next={next}
      arrival={arrival}
      outerStyle={{ marginHorizontal, marginBottom }}
      pageStyle={pageStyle}
      onLayout={onLayout}
      testID="feed-card"
    >
      {children}
    </PageCurl>
  );
}

function hoursAgo(createdAt: string, nowMs: number): number {
  const ms = nowMs - new Date(createdAt).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 1;
  return Math.max(1, Math.round(ms / 3600000));
}

export function StagePill({ stage }: { stage: PhotoStage }) {
  const { t } = useTranslation();
  const label = stageBadge(stage);
  const drawn = stage !== 'new';
  return (
    <View
      accessible
      accessibilityLabel={t('a11y.stage', { s: label })}
      testID={`stage-badge-${stage}`}
      style={[
        styles.pill,
        stage === 'new' && styles.pillNew,
        drawn && styles.pillDrawn,
      ]}
    >
      {drawn ? <StageIcon stage={stage} size={18} testID={`stage-icon-${stage}`} /> : null}
      <Text style={[styles.pillText, stage === 'new' ? styles.pillTextNew : styles.pillTextInk]}>{label}</Text>
    </View>
  );
}

function RollButton({
  label,
  source,
  size,
  selected,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  source: number;
  size: number;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && !disabled && styles.pressed, disabled && styles.disabled]}
    >
      <Image
        alt=""
        accessibilityLabel=""
        pointerEvents="none"
        source={source}
        style={[
          { width: size, height: size, borderRadius: size / 2 },
          selected && styles.rollSelected,
        ]}
        contentFit="cover"
      />
    </Pressable>
  );
}

function fillColor(stage: PhotoStage): string {
  if (stage === 'silver') return colors.stage.silver;
  if (stage === 'gold') return colors.stage.gold;
  if (stage === 'star') return colors.stage.star;
  return colors.gold;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function LockIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
      <Path d="M7 10V8a5 5 0 0 1 10 0v2" stroke={colors.gold} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M6 10h12v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-9z" stroke={colors.gold} strokeWidth={1.6} />
    </Svg>
  );
}

function buzz(strong: boolean) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(strong ? 18 : 8);
  }
}

const noTextSelect = {
  userSelect: 'none' as const,
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
};

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 20,
    borderRadius: 20,
    backgroundColor: colors.card,
    overflow: 'hidden',
    boxShadow: '0 12px 32px rgba(8,14,30,0.55), 0 2px 8px rgba(8,14,30,0.4)',
    ...noTextSelect,
  },
  cardFloating: {
    marginHorizontal: feedSep.card.marginX,
    marginBottom: feedSep.card.gap,
    borderRadius: feedSep.card.radius,
    paddingBottom: feedSep.card.paddingBottom,
    backgroundColor: feedSep.card.surfaceTop,
    borderWidth: 1,
    borderColor: feedSep.card.borderColor,
    boxShadow: feedSep.card.shadow,
    ...gradientBg(CARD_GRADIENT),
    // Decision 66: the cube's thickness and shadow hang below the photo; never clip them.
    overflow: 'visible',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontFamily: font.bold,
    color: colors.text,
  },
  username: {
    ...rtlText,
    flex: 1,
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.text,
  },
  headerFloating: {
    height: feedSep.card.headerHeight,
    paddingHorizontal: feedSep.card.headerPaddingX,
    paddingVertical: 0,
    gap: feedSep.card.headerGap,
  },
  avatarFloating: {
    width: feedSep.card.avatarSize,
    height: feedSep.card.avatarSize,
    borderRadius: feedSep.card.avatarSize / 2,
    borderWidth: 1.5,
    borderColor: feedSep.card.avatarRing,
  },
  who: {
    flex: 1,
    gap: 2,
  },
  displayName: {
    fontFamily: font.bold,
    fontSize: feedSep.card.displayNameSize,
    color: colors.text,
    textAlign: 'auto',
  },
  englishName: {
    fontFamily: font.englishBold,
  },
  metaLine: {
    fontFamily: font.regular,
    fontSize: feedSep.card.usernameSize,
    color: feedSep.card.usernameColor,
    textAlign: 'auto',
  },
  handle: {
    writingDirection: 'ltr',
  },
  /** theme_b timer_chip: sunken pill, text_secondary. */
  timerChip: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.muted,
    backgroundColor: colors.sunken,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  timerLine: {
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  menuCancel: {
    color: colors.muted,
  },
  deleteLabel: {
    color: colors.dangerText,
  },
  whoHit: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  menuHit: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
  },
  more: {
    width: feedSep.card.moreWidth,
    height: feedSep.card.moreHeight,
    textAlign: 'center',
    lineHeight: feedSep.card.moreHeight,
    color: colors.muted,
    fontSize: 18,
  },
  photoInner: {
    flex: 1,
    borderRadius: VOTE_PILLS.imageRadius,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
  },
  /** sep.photo_cube.L sheen: 160deg light at the top, shade at the bottom. Static. */
  cubeSheen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: PHOTO_CUBE.L.sheenRadius,
    ...gradientBg(CUBE_SHEEN),
  },
  photoFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  badgePhysicalRight: {
    position: 'absolute',
    top: 10,
    right: 10,
  },
  wowChipSpot: {
    position: 'absolute',
    bottom: 10,
    right: 10,
  },
  photoSlot: {
    aspectRatio: 1,
    backgroundColor: colors.elevated,
    touchAction: 'pan-y',
    ...noTextSelect,
  },
  photo: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    userSelect: 'none',
  },
  lock: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockPlate: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 20, 36, 0.88)',
  },
  rollSelected: {
    borderWidth: 3,
    borderColor: colors.gold,
    boxShadow: '0 0 0 4px rgba(255,201,40,0.55)',
  },
  demoBadge: {
    borderRadius: 999,
    backgroundColor: colors.gold,
    color: colors.ink,
    fontFamily: font.bold,
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  badgeOnPhoto: {
    position: 'absolute',
    top: 12,
    left: 12,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1.5,
    borderColor: colors.stage.outline,
  },
  pillNew: {
    backgroundColor: colors.stage.fresh,
    borderColor: colors.ink,
    boxShadow: `0 0 0 2px ${colors.stage.fresh}`,
  },
  /** Decision 12: silver, gold and star carry their drawn icon on the cream badge (badge-new.svg colours). */
  pillDrawn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingStart: 5,
    backgroundColor: colors.stage.fresh,
    borderColor: colors.ink,
  },
  pillText: {
    fontFamily: font.bold,
    fontSize: 13,
    color: colors.text,
  },
  pillTextNew: {
    color: colors.stage.newLabel,
  },
  pillTextInk: {
    color: colors.ink,
  },
  swipeLabel: {
    ...swipeLabelPill,
    position: 'absolute',
    top: 18,
    right: 16,
    backgroundColor: swipeLabelFill.up,
    fontFamily: font.bold,
    fontSize: 22,
  },
  swipeLabelLeft: {
    right: undefined,
    left: 16,
    backgroundColor: swipeLabelFill.down,
  },
  timer: {
    ...rtlText,
    paddingHorizontal: 16,
    paddingTop: 12,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.muted,
  },
  danger: {
    color: colors.danger,
  },
  caption: {
    ...rtlText,
    paddingHorizontal: 16,
    paddingTop: 6,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  actions: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  voteSide: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionMiddle: {
    flex: 1,
  },
  captionFloating: {
    marginTop: VOTE_PILLS.rowToCaption,
    paddingTop: 0,
    paddingHorizontal: VOTE_PILLS.captionPadX,
    fontSize: VOTE_PILLS.captionSize,
    lineHeight: VOTE_PILLS.captionLine,
  },
  captionAfterPhoto: {
    marginTop: VOTE_PILLS.photoToRow,
  },
  captionName: {
    fontFamily: font.bold,
  },
  likeCluster: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  likeCount: {
    writingDirection: 'ltr',
    direction: 'ltr',
    fontFamily: font.bold,
    fontSize: 15,
    color: colors.like,
  },
  rollSpacer: {
    width: 72,
  },
  progressBlock: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  missing: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
  },
  track: {
    direction: 'ltr',
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.elevated,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  ownerCounts: {
    writingDirection: 'ltr',
    direction: 'ltr',
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
  },
  undo: {
    flexDirection: 'row',
    alignSelf: 'center',
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.gold,
  },
  undoText: {
    fontFamily: font.bold,
    fontSize: 14,
    color: colors.ink,
  },
  reportBox: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 6,
  },
  reportTitle: {
    ...rtlText,
    fontFamily: font.bold,
    fontSize: 14,
    color: colors.text,
  },
  reportReason: {
    ...rtlText,
    fontFamily: font.medium,
    fontSize: 14,
    color: colors.muted,
    paddingVertical: 4,
  },
  reportNote: {
    ...rtlText,
    paddingHorizontal: 14,
    paddingBottom: 8,
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.link,
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.45,
  },
});
