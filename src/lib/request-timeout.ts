export const SUBMIT_TIMEOUT_MS = 20000;

export class SlowConnectionError extends Error {
  readonly name = 'SlowConnectionError';

  constructor() {
    super('slow-connection');
  }
}

/**
 * Backup for a call that never settles, including one that hangs before fetch
 * starts. The Supabase client aborts the request itself after 15 seconds.
 */
export function raceWithTimeout<T>(work: Promise<T>, ms = SUBMIT_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SlowConnectionError()), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
