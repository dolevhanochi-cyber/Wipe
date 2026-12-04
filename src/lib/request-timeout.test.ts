import { SlowConnectionError, raceWithTimeout } from './request-timeout';

describe('submit timeout', () => {
  test('rejects a request that never answers', async () => {
    jest.useFakeTimers();
    const pending = raceWithTimeout(new Promise(() => undefined), 20000);
    const assertion = expect(pending).rejects.toBeInstanceOf(SlowConnectionError);
    await jest.advanceTimersByTimeAsync(20000);
    await assertion;
    jest.useRealTimers();
  });
});
