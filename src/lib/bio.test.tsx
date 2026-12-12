// @ts-nocheck
/* eslint-disable import/first */
import { Text, Text as MockText, View as MockView } from 'react-native';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockParams = { focus: undefined };
const mockNav = { listeners: [], dispatch: jest.fn() };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  Redirect: ({ href }) => <MockText testID="redirect">{String(href)}</MockText>,
  useLocalSearchParams: () => ({ ...mockParams }),
  useNavigation: () => ({
    addListener: (name, listener) => {
      mockNav.listeners.push(listener);
      return () => undefined;
    },
    dispatch: mockNav.dispatch,
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: MockView,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'me' } }, profile: { username: 'ada' } }),
}));
jest.mock('@/lib/supabase', () => {
  const state = { rpc: [], answer: { data: null, error: null }, bio: null };
  return {
    state,
    getSupabase: () => ({
      rpc: async (name, args) => {
        state.rpc.push({ name, args });
        return state.answer;
      },
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { bio: state.bio }, error: null }) }) }),
      }),
    }),
  };
});
jest.mock('@/lib/env', () => ({ ...jest.requireActual('@/lib/env'), getSupabaseConfigStatus: () => 'ok' }));

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, create } from 'react-test-renderer';

import EditProfileScreen from '@/app/(app)/(tabs)/settings/profile';
import { BioField } from '@/components/profile/BioField';
import { ProfileBio } from '@/components/profile/ProfileBio';
import { colors } from '@/constants/theme';
import he from '@/i18n/he.json';
import en from '@/i18n/en.json';
import { t } from '@/i18n';
import {
  bioDirection,
  bioGraphemes,
  checkBio,
  cleanBio,
  escapeBioHtml,
  fallbackGraphemes,
  saveBio,
  takeProfileSaved,
} from '@/lib/bio';
import { PRODUCT_CONFIG } from '@/lib/product-config';

const mocked = jest.requireMock('@/lib/supabase');
const root = join(__dirname, '../..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const get = (catalog, key) => key.split('.').reduce((node, part) => node?.[part], catalog);
const byId = (tree, id) => tree.root.findAll((node) => node.props.testID === id);
const pressable = (tree, id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0];
const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const flush = () => act(async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); });
const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
const setFlags = (bio, names = false) => {
  PRODUCT_CONFIG.bioEnabled = bio;
  PRODUCT_CONFIG.profileEditEnabled = names;
};

afterEach(() => {
  setFlags(false, false);
  mocked.state.rpc = [];
  mocked.state.answer = { data: null, error: null };
  mocked.state.bio = null;
  mockParams.focus = undefined;
  mockNav.listeners = [];
  Object.values(mockRouter).forEach((fn) => fn.mockClear?.());
  takeProfileSaved();
});

describe('v7.8a item 3: bio (decision 68, handoff-bio-1212.md)', () => {
  test('server: column, cleaning trigger, 150 graphemes, 3 lines, 1500 safety net, owner only (PGlite; acceptance 7, 8, 12)', () => {
    const output = execFileSync(process.execPath, ['supabase/tests/profile-bio.mjs'], { cwd: root, encoding: 'utf8', timeout: 120000 });
    expect(output).toContain('PROFILE BIO OK');
    expect(output).not.toMatch(/^FAIL /m);
  }, 120000);

  test('the migration has a rollback in the chain; the flag is off and independent of 63', () => {
    expect(existsSync(join(root, 'supabase/rollback/20261218130000_profile_bio.down.sql'))).toBe(true);
    expect(read('supabase/tests/rollback-chain.mjs')).toContain("'20261218130000_profile_bio.down.sql'");
    const sql = read('supabase/migrations/20261218130000_profile_bio.sql');
    expect(sql).toContain('alter table public.profiles add column if not exists bio text;');
    expect(sql).toContain('char_length(bio) <= 1500');
    expect(sql).toMatch(/function public\.set_bio\(value text\)[\s\S]*security invoker/);
    expect(PRODUCT_CONFIG.bioEnabled).toBe(false);
    expect(PRODUCT_CONFIG.profileEditEnabled).toBe(false);
  });

  test('the six handoff keys exist in both languages; the old sample keys are not used as a bio', () => {
    const keys = { bio_add: ['הוספת ביו', 'Add bio'], bio_label: ['ביו', 'Bio'], bio_placeholder: ['ספרו קצת על עצמכם', 'Tell people a bit about yourself'], bio_counter: ['{{n}}/{{max}}', '{{n}}/{{max}}'], bio_too_long: ['הביו יכול להכיל עד 150 תווים.', 'Your bio can be up to 150 characters.'], bio_saved: ['הפרופיל נשמר', 'Profile saved'] };
    for (const [key, [hebrew, english]] of Object.entries(keys)) {
      expect(get(he, `profile.${key}`)).toBe(hebrew);
      expect(get(en, `profile.${key}`)).toBe(english);
    }
    for (const file of ['src/components/profile/ProfileBio.tsx', 'src/components/profile/BioField.tsx', 'src/app/(app)/(tabs)/profile.tsx', 'src/app/(app)/(tabs)/u/[username].tsx']) {
      expect(read(file)).not.toMatch(/'profile\.bio'|'other\.bio'/);
    }
  });

  test('1, 15: my bio sits under the name and above the buttons, 15/400/1.45, text color, 3 lines, labelled', () => {
    let tree;
    act(() => {
      tree = create(<ProfileBio bio="אור, ים ושקיעות" own family="Heebo" />);
    });
    const node = byId(tree, 'profile-bio').find((n) => n.props.numberOfLines);
    const style = flat(node.props.style);
    expect(node.props.numberOfLines).toBe(3);
    expect(style).toMatchObject({ fontSize: 15, fontWeight: '400', color: colors.text, paddingHorizontal: 14, marginTop: 4, marginBottom: 10 });
    expect(style.lineHeight).toBeCloseTo(21.75);
    expect(colors.text).toBe('#FAF6EE');
    expect(node.props.accessibilityLabel).toContain(t('profile.bio_label'));
    const screen = read('src/app/(app)/(tabs)/profile.tsx');
    const name = screen.indexOf('testID="profile-name"');
    const crown = screen.indexOf('testID="profile-star-weeks"');
    const bio = screen.indexOf('<ProfileBio');
    const actions = screen.indexOf('testID="open-settings"');
    expect(name).toBeGreaterThan(0);
    expect(bio).toBeGreaterThan(crown);
    expect(actions).toBeGreaterThan(bio);
  });

  test('2: empty on my profile is the muted "הוספת ביו" button (44 high) that opens editing on the bio field', () => {
    let added = 0;
    let tree;
    act(() => {
      tree = create(<ProfileBio bio={null} own family="Heebo" onAdd={() => (added += 1)} />);
    });
    const add = pressable(tree, 'profile-bio-add');
    expect(add.props.accessibilityRole).toBe('button');
    expect(flat(add.props.style).minHeight).toBeGreaterThanOrEqual(44);
    const label = tree.root.findAllByType(Text)[0];
    expect(flat(label.props.style).color).toBe(colors.textSecondary);
    expect(colors.textSecondary).toBe('#E1E7F0');
    act(() => add.props.onPress());
    expect(added).toBe(1);
    expect(read('src/app/(app)/(tabs)/profile.tsx')).toContain("router.push('/settings/profile?focus=bio' as Href)");
    expect(read('src/app/(app)/(tabs)/settings/profile.tsx')).toContain("autoFocus={params.focus === 'bio'}");
  });

  test('3: someone else with no bio renders nothing at all; with one, the same component', () => {
    let tree;
    act(() => {
      tree = create(<ProfileBio bio={null} own={false} family="Heebo" />);
    });
    expect(tree.toJSON()).toBeNull();
    act(() => tree.update(<ProfileBio bio="   " own={false} family="Heebo" />));
    expect(tree.toJSON()).toBeNull();
    act(() => tree.update(<ProfileBio bio="hi" own={false} family="Heebo" />));
    expect(byId(tree, 'profile-bio').length).toBeGreaterThan(0);
  });

  test('4: at most 3 lines with an ellipsis and no "more"; a long word breaks on web', () => {
    const source = read('src/components/profile/ProfileBio.tsx');
    expect(source).toContain('numberOfLines={3}');
    expect(source).toContain('ellipsizeMode="tail"');
    expect(source).toContain("overflowWrap: 'anywhere'");
    expect(source).not.toMatch(/common\.more|show_more/);
  });

  test('5, 6: the counter starts at 0/150, counts live, turns red over 150 with the message; back to 150 is fine', () => {
    let tree;
    act(() => {
      tree = create(<BioField value="" onChangeText={() => undefined} />);
    });
    const counter = () => byId(tree, 'bio-counter').find((n) => n.props.style);
    expect(JSON.stringify(counter().props.children)).toContain('0/150');
    expect(flat(counter().props.style).direction).toBe('ltr');
    act(() => tree.update(<BioField value="abc" onChangeText={() => undefined} />));
    expect(JSON.stringify(counter().props.children)).toContain('3/150');
    act(() => tree.update(<BioField value={'a'.repeat(151)} onChangeText={() => undefined} />));
    expect(JSON.stringify(counter().props.children)).toContain('151/150');
    expect(flat(counter().props.style).color).toBe(colors.dangerText);
    expect(byId(tree, 'bio-too-long').length).toBeGreaterThan(0);
    act(() => tree.update(<BioField value={'a'.repeat(150)} onChangeText={() => undefined} />));
    expect(byId(tree, 'bio-too-long')).toHaveLength(0);
    const input = byId(tree, 'bio-input').find((n) => n.props.multiline);
    expect(input.props.numberOfLines).toBe(3);
    expect(input.props.placeholder).toBe(t('profile.bio_placeholder'));
    expect(input.props.maxLength).toBeUndefined();
  });

  test('7: 150 complex emoji are 150 (Intl.Segmenter and the fallback agree)', () => {
    for (const sample of [FAMILY, '\u{1F1EE}\u{1F1F1}', '\u{1F44D}\u{1F3FD}']) {
      expect(bioGraphemes(sample.repeat(150))).toBe(150);
      expect(fallbackGraphemes(sample.repeat(150))).toBe(150);
    }
    expect(checkBio(FAMILY.repeat(150)).tooLong).toBe(false);
    expect(checkBio(FAMILY.repeat(151)).tooLong).toBe(true);
    expect(fallbackGraphemes('\u05E9\u05C1\u05B8\u05DC\u05D5\u05B9\u05DD')).toBe(bioGraphemes('\u05E9\u05C1\u05B8\u05DC\u05D5\u05B9\u05DD'));
  });

  test('8: cleaning: edges trimmed, CRLF, 3+ newlines to 2, control characters out, spaces only is empty, over 3 lines is too long', () => {
    expect(cleanBio('  \r\none\r\n\r\n\r\n\r\ntwo\u0007  ')).toBe('one\n\ntwo');
    expect(cleanBio('   \n \t ')).toBeNull();
    expect(cleanBio('')).toBeNull();
    expect(checkBio('a\nb\nc\nd').tooLong).toBe(true);
    expect(checkBio('a\n\nc').tooLong).toBe(false);
    expect(checkBio('  hi  ').count).toBe(2);
  });

  test('9: links, @name, #tag and <b> stay plain text; HTML output is escaped', () => {
    const text = '<b>x</b> @noa #sunset https://wipe.example';
    let tree;
    act(() => {
      tree = create(<ProfileBio bio={text} own={false} family="Heebo" />);
    });
    const node = byId(tree, 'profile-bio').find((n) => n.props.numberOfLines);
    expect(node.props.children).toBe(text);
    expect(tree.root.findAll((n) => n.props.onPress)).toHaveLength(0);
    expect(tree.root.findAll((n) => n.props.accessibilityRole === 'link' || n.props.href)).toHaveLength(0);
    expect(escapeBioHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });

  test('10: direction follows the first strong character; web gets dir="auto"', () => {
    expect(bioDirection('Hello שלום')).toBe('ltr');
    expect(bioDirection('שלום hello')).toBe('rtl');
    expect(bioDirection('123 🙂')).toBeNull();
    expect(read('src/components/profile/ProfileBio.tsx')).toContain("{ dir: 'auto' }");
    expect(read('src/components/profile/BioField.tsx')).toContain("{ dir: 'auto' }");
  });

  test('11: save goes through set_bio once and returns to the profile with "הפרופיל נשמר"; a failure keeps the text', async () => {
    expect(await saveBio('hi')).toEqual({ ok: false, message: t('err.generic') });
    expect(mocked.state.rpc).toEqual([]);
    setFlags(true);
    let tree;
    await act(async () => {
      tree = create(<EditProfileScreen />);
    });
    await flush();
    expect(byId(tree, 'redirect')).toHaveLength(0);
    expect(byId(tree, 'edit-profile-display-name')).toHaveLength(0); // 63 off: only the bio
    const input = () => byId(tree, 'bio-input').find((n) => n.props.onChangeText);
    act(() => input().props.onChangeText('a'.repeat(151)));
    expect(pressable(tree, 'edit-profile-save').props.disabled).toBe(true);
    act(() => input().props.onChangeText('  hello  '));
    expect(pressable(tree, 'edit-profile-save').props.disabled).toBe(false);

    mocked.state.answer = { data: null, error: { message: 'network down' } };
    await act(async () => pressable(tree, 'edit-profile-save').props.onPress());
    await flush();
    expect(byId(tree, 'edit-profile-error').length).toBeGreaterThan(0);
    expect(input().props.value).toBe('  hello  ');
    expect(mockRouter.back).not.toHaveBeenCalled();

    mocked.state.answer = { data: 'hello', error: null };
    await act(async () => pressable(tree, 'edit-profile-save').props.onPress());
    await flush();
    expect(mocked.state.rpc.at(-1)).toEqual({ name: 'set_bio', args: { value: 'hello' } });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(takeProfileSaved()).toBe(true);
    expect(read('src/app/(app)/(tabs)/profile.tsx')).toContain("t('profile.bio_saved')");
  });

  test('leaving with unsaved changes asks first; cancel stays, leave goes', async () => {
    setFlags(true);
    mocked.state.bio = 'old';
    let tree;
    await act(async () => {
      tree = create(<EditProfileScreen />);
    });
    await flush();
    act(() => pressable(tree, 'edit-profile-cancel').props.onPress());
    expect(mockRouter.back).toHaveBeenCalledTimes(1); // nothing changed: straight out
    act(() => byId(tree, 'bio-input').find((n) => n.props.onChangeText).props.onChangeText('new'));
    act(() => pressable(tree, 'edit-profile-back').props.onPress());
    expect(byId(tree, 'edit-profile-discard').length).toBeGreaterThan(0);
    act(() => pressable(tree, 'edit-profile-discard-no').props.onPress());
    expect(byId(tree, 'edit-profile-discard')).toHaveLength(0);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    act(() => pressable(tree, 'edit-profile-cancel').props.onPress());
    act(() => pressable(tree, 'edit-profile-discard-yes').props.onPress());
    expect(mockRouter.back).toHaveBeenCalledTimes(2);
    expect(mocked.state.rpc).toEqual([]);
  });

  test('both flags off: the edit screen is not reachable and the profile button opens settings', async () => {
    let tree;
    await act(async () => {
      tree = create(<EditProfileScreen />);
    });
    expect(byId(tree, 'redirect').length).toBeGreaterThan(0);
    expect(read('src/app/(app)/(tabs)/profile.tsx')).toContain("profileEditEnabled() || bioEnabled() ? '/settings/profile' : '/settings'");
  });

  test('63 and the bio together save in one press (display name first, then the bio)', () => {
    const screen = read('src/app/(app)/(tabs)/settings/profile.tsx');
    expect(screen.indexOf('saveDisplayName(userId')).toBeGreaterThan(0);
    expect(screen.indexOf('saveBio(bioText)')).toBeGreaterThan(screen.indexOf('saveDisplayName(userId'));
  });
});
