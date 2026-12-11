// @ts-nocheck
/* eslint-disable import/first */
const mockUpload = jest.fn(async () => undefined);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///a.jpg' }] })),
}));
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'owner' } }, profile: { username: 'ada' }, preview: false }),
}));
jest.mock('@/lib/env', () => ({ getSupabaseConfigStatus: () => 'ready', configMessage: () => '' }));
jest.mock('@/lib/feed', () => ({ uploadPhoto: (...args) => mockUpload(...args) }));
jest.mock('@/lib/thresholds', () => ({
  defaultUploadThresholds: () => ({ newHours: 24, s: 100, b: 30, barHours: 12 }),
  loadUploadThresholds: async () => ({ newHours: 24, s: 100, b: 30, barHours: 12 }),
}));

import { act, create } from 'react-test-renderer';

import UploadScreen from '@/app/(app)/(tabs)/upload';
import { t } from '@/i18n';
import { uploadStep, usesDefaultGoals } from '@/lib/upload-flow';

const text = (tree) => JSON.stringify(tree.toJSON());
const press = (tree, id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0].props.onPress();
const pressable = (tree, id) => tree.root.findAll((node) => node.props.testID === id && node.props.onPress)[0];

describe('F03: confirm and rules before publishing', () => {
  test('steps', () => {
    expect(uploadStep({ uri: null, confirming: false, success: false })).toBe('pick');
    expect(uploadStep({ uri: 'x', confirming: false, success: false })).toBe('pick');
    expect(uploadStep({ uri: 'x', confirming: true, success: false })).toBe('confirm');
    expect(uploadStep({ uri: null, confirming: false, success: true })).toBe('live');
    expect(usesDefaultGoals({ newHours: 24, s: 100 })).toBe(true);
    expect(usesDefaultGoals({ newHours: 24, s: 80 })).toBe(false);
  });

  test('pick → confirm (goal + rules box, button off) → upload → live', async () => {
    let tree;
    await act(async () => {
      tree = create(<UploadScreen />);
    });
    await act(async () => press(tree, 'upload-library'));
    act(() => press(tree, 'upload-next'));
    expect(mockUpload).not.toHaveBeenCalled();
    expect(text(tree)).toContain(t('upload.step2_title'));
    expect(text(tree)).toContain(t('upload.you_have_24_sub'));
    expect(pressable(tree, 'upload-submit').props.disabled).toBe(true);
    act(() => press(tree, 'upload-rules'));
    expect(pressable(tree, 'upload-submit').props.disabled).toBe(false);
    await act(async () => press(tree, 'upload-submit'));
    expect(mockUpload).toHaveBeenCalledTimes(1);
    expect(text(tree)).toContain(t('upload.live_title'));
    expect(text(tree)).toContain(t('upload.back_feed'));
  });
});

describe('F18: one word, likes', () => {
  test('no "wipe ups" in upload copy, votes say liked / not liked', () => {
    for (const key of ['screen.upload_note', 'screen.upload_done']) expect(String(t(key))).not.toMatch(/wipe ups/i);
    expect(t('home.voted_up')).toBe('אהבת');
    expect(t('home.voted_down')).toBe('לא אהבת');
  });
});
