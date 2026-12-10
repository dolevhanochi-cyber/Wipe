// @ts-nocheck
/* eslint-disable import/first */
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: 'https://x/y.jpg' } }) }) } }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

import { act, create } from 'react-test-renderer';

import { BinOwnerCard } from '@/components/bin/BinOwnerCard';
import { i18n } from '@/i18n';
import { binTimeLeft } from '@/lib/photo-rules';

// B-1 (QA r17): the owner's bin timer said "נשארו נשארו 36 שעות שעות בסל" / "36 hours left left in the bin".
const now = Date.parse('2026-12-10T20:00:00Z');
const at = (ms) => new Date(now + ms).toISOString();
const H = 3600000;
const M = 60000;

const cases = {
  he: [
    [36 * H, 'נשארו 36 שעות בסל'],
    [36 * H + 59 * M, 'נשארו 36 שעות בסל'],
    [48 * H, 'נשארו 48 שעות בסל'],
    [2 * H, 'נשארו 2 שעות בסל'],
    [H + 30 * M, 'נשארה שעה בסל'],
    [H, 'נשארה שעה בסל'],
    [59 * M, 'נשארו 59 דקות בסל'],
    [2 * M, 'נשארו 2 דקות בסל'],
    [30000, 'נשארה דקה בסל'],
    [0, 'הזמן נגמר'],
  ],
  en: [
    [36 * H, '36 hours left in the bin'],
    [36 * H + 59 * M, '36 hours left in the bin'],
    [2 * H, '2 hours left in the bin'],
    [H + 30 * M, '1 hour left in the bin'],
    [59 * M, '59 minutes left in the bin'],
    [30000, '1 minute left in the bin'],
    [-M, "Time's up"],
  ],
};

function card(endsAt) {
  return {
    photo: {
      id: 'p1',
      owner_id: 'o1',
      storage_path: 'o1/x.jpg',
      caption: null,
      stage: 'new',
      likes_count: 21,
      downs_count: null,
      stage_reached_at: '2026-12-10T00:00:00Z',
      expires_at: null,
      grace_until: null,
      created_at: '2026-12-10T00:00:00Z',
      username: 'dana.k',
      avatar_url: null,
      my_vote: null,
      bin_entered_at: '2026-12-10T08:00:00Z',
      bin_ends_at: endsAt,
    },
    progress: { likesInBin: 1, goal: 3, missing: 2 },
    frozenDowns: 4,
  };
}

function shownTime(endsAt) {
  let tree;
  act(() => {
    tree = create(<BinOwnerCard item={card(endsAt)} nowMs={now} />);
  });
  const node = tree.root.findAll((n) => n.props.testID === 'bin-owner-time' && typeof n.type === 'string')[0];
  return [node.props.children].flat().join('');
}

describe.each(['he', 'en'])('owner bin timer (B-1), %s', (locale) => {
  beforeAll(async () => {
    await i18n.changeLanguage(locale);
  });

  test.each(cases[locale])('%p ms left reads exactly %p', (ms, expected) => {
    expect(binTimeLeft(at(ms), now)).toBe(expected);
    expect(shownTime(at(ms))).toBe(expected);
  });

  test('no unit word appears twice', () => {
    for (const [ms] of cases[locale]) {
      const words = binTimeLeft(at(ms), now).split(' ');
      expect(new Set(words).size).toBe(words.length);
    }
  });
});
