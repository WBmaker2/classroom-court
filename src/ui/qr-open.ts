import { saveHostRecord } from '../realtime/session';
import { withRetry } from '../realtime/retry';

export async function createQrRoomForCase(
  caseId: string,
  expectedCount: number,
): Promise<{ code: string }> {
  const module = await import('../realtime/supabase-room');
  const { code, hostToken } = await withRetry(
    () => module.roomAdapter.createRoom(caseId, expectedCount),
    { retries: 1, delayMs: 3000 },
  );
  saveHostRecord(code, {
    hostToken,
    expectedCount,
    caseId,
    usedCaseIds: [caseId],
    createdAt: Date.now(),
  });
  return { code };
}
