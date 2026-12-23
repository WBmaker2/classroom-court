import { saveHostRecord, randomUuid, QR_RECORD_TTL_MS } from '../realtime/session';
import { withRetry } from '../realtime/retry';

export async function createQrRoomForCase(
  caseId: string,
  expectedCount: number,
  persistentHost = false,
): Promise<{ code: string }> {
  // 기본 빌드(VITE_ENABLE_QR 미설정)에서는 Firebase 청크 자체를 번들에서 제외한다.
  if (import.meta.env.VITE_ENABLE_QR !== 'true') throw new Error('QR_DISABLED');
  const module = await import('../realtime/firebase-room');
  const hostToken = randomUuid();
  const { code } = await withRetry(
    () => module.roomAdapter.createRoom({ caseId, expectedCount, hostToken }),
    { retries: 1, delayMs: 3000 },
  );
  const now = Date.now();
  saveHostRecord(
    code,
    {
      hostToken,
      expectedCount,
      caseId,
      usedCaseIds: [caseId],
      createdAt: now,
      expiresAt: now + QR_RECORD_TTL_MS,
    },
    persistentHost,
  );
  return { code };
}
