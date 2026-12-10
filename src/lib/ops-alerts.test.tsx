// @ts-nocheck
/* eslint-disable import/first */
const mockRpc = jest.fn();
let mockAuth = { isAuthed: true, isAdmin: true, adminKnown: true };

jest.mock('expo-router', () => ({
  Redirect: ({ href }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require('react-native');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react').createElement(Text, { testID: 'redirected' }, String(href));
  },
  useRouter: () => ({ push: jest.fn() }),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: (...args) => mockRpc(...args) }) }));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Text } from 'react-native';
import { act, create } from 'react-test-renderer';

import OpsAlertsScreen from '@/app/(app)/ops-alerts';
import { i18n } from '@/i18n';
import { loadOpsAlerts, opsAlertKindKey } from '@/lib/ops-alerts';

const row = (kind, extra = {}) => ({
  kind,
  detail: null,
  first_seen_at: '2026-12-10T10:00:00Z',
  last_seen_at: '2026-12-10T11:00:00Z',
  seen_count: 3,
  ...extra,
});

const mounted = [];
async function render() {
  let tree;
  await act(async () => {
    tree = create(<OpsAlertsScreen />);
  });
  mounted.push(tree);
  return tree;
}

describe('I-10 ops alerts screen (admin only, read only)', () => {
  afterEach(() => {
    while (mounted.length) {
      const tree = mounted.pop();
      act(() => tree.unmount());
    }
  });

  beforeEach(async () => {
    mockRpc.mockReset();
    mockAuth = { isAuthed: true, isAdmin: true, adminKnown: true };
    await i18n.changeLanguage('en');
  });

  test('the client only ever calls the admin RPC, and a server refusal is an error, not an empty list', async () => {
    mockRpc.mockResolvedValueOnce({ data: [row('pg_net_missing')], error: null });
    expect(await loadOpsAlerts()).toHaveLength(1);
    expect(mockRpc).toHaveBeenCalledWith('admin_ops_alerts');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'ops_alerts_admin_only', code: '42501' } });
    await expect(loadOpsAlerts()).rejects.toMatchObject({ code: '42501' });
  });

  test('the module has no write path: one rpc, no table access, no service-only function', () => {
    const source = readFileSync(join(__dirname, 'ops-alerts.ts'), 'utf8');
    expect(source.match(/\.rpc\(/g)).toHaveLength(1);
    expect(source).toContain("rpc('admin_ops_alerts')");
    expect(source).not.toMatch(/\.from\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(|ops_alerts_open|resolve/);
  });

  test('known kinds use the catalog; an unknown kind never shows its raw name', () => {
    expect(opsAlertKindKey('pg_net_missing')).toBe('ops.kind.pg_net_missing');
    expect(opsAlertKindKey('something_new')).toBe('ops.kind_unknown');
  });

  test('a non-admin is redirected and the RPC is never called', async () => {
    mockAuth = { isAuthed: true, isAdmin: false, adminKnown: true };
    const tree = await render();
    expect(tree.root.findByProps({ testID: 'redirected' })).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  test('signed out is redirected; unknown admin state waits without calling', async () => {
    mockAuth = { isAuthed: false, isAdmin: false, adminKnown: true };
    expect((await render()).root.findByProps({ testID: 'redirected' })).toBeTruthy();
    mockAuth = { isAuthed: true, isAdmin: false, adminKnown: false };
    const waiting = await render();
    expect(waiting.root.findAllByProps({ testID: 'redirected' })).toHaveLength(0);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  test.each(['he', 'en'])('an admin sees the open alerts in %s', async (locale) => {
    await i18n.changeLanguage(locale);
    mockRpc.mockResolvedValueOnce({ data: [row('pg_net_missing', { detail: 'probe' }), row('weird_kind')], error: null });
    const tree = await render();
    const shown = tree.root.findAllByType(Text).map((node) => [node.props.children].flat().join(''));
    expect(shown).toContain(i18n.t('ops.kind.pg_net_missing'));
    expect(shown).toContain(i18n.t('ops.kind_unknown'));
    expect(shown).toContain('probe');
    expect(shown.join('|')).not.toContain('weird_kind');
    expect(tree.root.findByProps({ testID: 'ops-alert-pg_net_missing' })).toBeTruthy();
  });

  test('empty and failed states', async () => {
    mockRpc.mockResolvedValueOnce({ data: [], error: null });
    expect((await render()).root.findByProps({ testID: 'ops-alerts-empty' })).toBeTruthy();
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    const failed = await render();
    expect(failed.root.findByProps({ testID: 'ops-alerts-error' })).toBeTruthy();
    expect(failed.root.findAllByProps({ testID: 'ops-alerts-empty' })).toHaveLength(0);
  });
});
