export function isQrEnabled(): boolean {
  return (
    import.meta.env.VITE_ENABLE_QR === 'true' &&
    Boolean(import.meta.env.VITE_SUPABASE_URL) &&
    Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY)
  );
}

export const QR_DISABLED_COPY =
  '이 버전에서는 QR 실시간 투표를 사용할 수 없어요. 손들기·릴레이·혼자 모드로 수업을 진행해 주세요.';
