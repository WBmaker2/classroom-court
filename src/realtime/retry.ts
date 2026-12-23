import { isTerminalRoomError, parseRoomError } from './room';

export type RetryOptions = {
  retries?: number;
  delayMs?: number;
  onRetry?: (attempt: number) => void;
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

/**
 * One quick retry for classroom networks: wait 3 seconds, try once more, and
 * never retry definitive server errors such as ROOM_EXPIRED or HOST_AUTH_FAILED.
 */
export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const retries = options.retries ?? 1;
  const delayMs = options.delayMs ?? 3000;
  let attempt = 0;

  for (;;) {
    try {
      return await operation();
    } catch (error) {
      const parsed = parseRoomError(error);
      if (attempt >= retries || isTerminalRoomError(parsed)) {
        throw parsed;
      }
      attempt += 1;
      options.onRetry?.(attempt);
      await wait(delayMs);
    }
  }
}

export function delayMs(ms: number): Promise<void> {
  return wait(ms);
}
