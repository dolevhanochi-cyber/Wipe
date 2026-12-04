import { fetchWithTimeout, timeoutForRequest } from './fetch-timeout';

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

  test('gives storage uploads a minute and other calls 15 seconds', async () => {
    expect(timeoutForRequest('https://example.supabase.co/storage/v1/object/photos/a.jpg')).toBe(
      60000,
    );
    expect(timeoutForRequest('https://example.supabase.co/auth/v1/signup')).toBe(15000);

    jest.useFakeTimers();
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('The operation was aborted');
          error.name = 'AbortError';
          reject(error);
        });
      })) as typeof fetch;

    const pending = fetchWithTimeout('https://example.supabase.co/storage/v1/object/photos/a.jpg');
    const tooSoon = Promise.race([
      pending.then(() => 'settled').catch(() => 'settled'),
      new Promise((resolve) => setTimeout(() => resolve('waiting'), 15000)),
    ]);
    await jest.advanceTimersByTimeAsync(15000);
    await expect(tooSoon).resolves.toBe('waiting');
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await jest.advanceTimersByTimeAsync(45000);
    await assertion;
  });
});
