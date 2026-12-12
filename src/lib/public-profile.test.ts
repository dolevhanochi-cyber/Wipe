/* eslint-disable import/first */
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mockClient,
}));

const selected: string[] = [];
const patterns: [string, string][] = [];
const mockClient = {
  from: jest.fn(),
};

import { isMissingColumn, loadPublicProfile, PROFILE_COLUMNS_FULL, PROFILE_COLUMNS_LIVE } from '@/lib/public-profile';

function query(result: { data: unknown; error: { code?: string; message?: string } | null }) {
  return {
    select: (columns: string) => {
      selected.push(columns);
      return {
        ilike: (column: string, pattern: string) => {
          patterns.push([column, pattern]);
          return { maybeSingle: () => Promise.resolve(result) };
        },
      };
    },
  };
}

describe('public profiles on the live schema', () => {
  beforeEach(() => {
    selected.length = 0;
    mockClient.from.mockReset();
  });

  test('a missing display_name column is not treated as a network failure', () => {
    expect(
      isMissingColumn({ code: '42703', message: 'column profiles.display_name does not exist' }),
    ).toBe(true);
    expect(isMissingColumn({ message: 'fetch failed' })).toBe(false);
  });

  test('the loader retries with the live columns and returns the person', async () => {
    mockClient.from
      .mockReturnValueOnce(
        query({
          data: null,
          error: { code: '42703', message: 'column profiles.display_name does not exist' },
        }),
      )
      .mockReturnValueOnce(query({ data: { id: 'u1', username: 'ada' }, error: null }));
    await expect(loadPublicProfile('ADA')).resolves.toEqual({
      status: 'found',
      person: { id: 'u1', username: 'ada', display_name: null },
    });
    // v7.8a item 2: case-insensitive, exact (ilike with no wildcard left).
    expect(patterns).toEqual([['username', 'ADA'], ['username', 'ADA']]);
    expect(selected).toEqual([PROFILE_COLUMNS_FULL, PROFILE_COLUMNS_LIVE]);
  });

  test('a real query error is not treated as a missing person', async () => {
    mockClient.from.mockReturnValue(query({ data: null, error: { message: 'fetch failed' } }));
    await expect(loadPublicProfile('ada')).resolves.toEqual({
      status: 'error',
      message: 'fetch failed',
    });
    expect(selected).toEqual([PROFILE_COLUMNS_FULL]);
  });
});
