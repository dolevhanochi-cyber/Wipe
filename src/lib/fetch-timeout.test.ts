import { fetchWithTimeout } from './fetch-timeout';

describe('supabase fetch timeout', () => {
  const original = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = original;
    jest.useRealTimers();
  });

  test('aborts a fetch that never answers', async () => {
    jest.useFakeTimers();
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('The operation was aborted');
          error.name = 'AbortError';
          reject(error);
        });
      })) as typeof fetch;

    const pending = fetchWithTimeout(
      'https://example.supabase.co/auth/v1/signup',
      undefined,
      15000,
    );
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await jest.advanceTimersByTimeAsync(15000);
    await assertion;
  });
});
