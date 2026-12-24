# 교실 재판소 백엔드 비용 최적화 계획·결과

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | 1.0 |
| 작성일 | 2026-12-24 |
| 대상 | Firebase 백엔드(Firestore, Cloud Functions, Cloud Scheduler, App Check) 사용 비용 |
| 원칙 | 기능·실시간성·보안(App Check, 교사 권한, 만료 차단)을 유지하면서 무료 할당량 안에 최대한 머물게 한다 |
| 예산 알림 | `classroom-court-wbmaker2` 전용 월 10,000원 Cloud Billing 예산(50%·90%·100%, 예상 100%) 설정됨 |

---

## 1. 비용 구조 분석

Blaze 요금제에서 주로 발생하는 비용은 다음이다.

| 항목 | 무료 범위 | 비용을 키우는 요인 |
| --- | --- | --- |
| Firestore 문서 읽기 | 하루 50,000회 | 실시간 리스너가 붙은 문서가 자주 바뀔 때 리스너 수만큼 읽기 과금 |
| Firestore 문서 쓰기 | 하루 20,000회 | 투표 1건마다 여러 문서를 쓰는 경우 |
| Firestore 문서 삭제 | 하루 20,000회 | 표·방·공개 문서 정리 |
| TTL 삭제 | 무료 범위 없음(삭제 요금 별도) | TTL 정책으로 지운 문서는 매번 유료 |
| Cloud Functions | 월 200만 호출 등 | 예약 함수 실행, 재시도 |
| App Check(reCAPTCHA Enterprise) | 월 무료 평가 범위 내 | 토큰 TTL이 짧아 자주 새로 발급될 때 |

### 기존 구조의 병목

1. **투표마다 `publicRooms/{code}` 갱신 → 학생 전체 리스너가 읽음**
   - 학생 30명 + 호스트 1명이 같은 문서를 구독 → 투표 1건마다 31회 읽기(문서 스냅샷).
   - 투표 30건이면 약 930회 읽기가 투표 구간에서만 발생.
2. **`publicRooms.expiresAt` TTL 정책**
   - TTL 삭제는 Firestore 무료 삭제 20,000회/일에 포함되지 않고 별도로 과금된다.
   - 정리 함수가 어차피 방·표를 삭제하므로 TTL은 비용만 늘리는 중복 경로였다.
3. **정리 함수 1시간마다 실행**
   - 하루 24회, 월 720회 실행. 비어 있어도 쿼리 최소 읽기가 발생한다.
4. **App Check 토큰 TTL 1시간**
   - 기본 TTL 1시간이면 앱을 오래 열어 둔 기기에서 토큰을 자주 갱신하고, 그때마다 reCAPTCHA Enterprise 평가가 발생할 수 있다.

---

## 2. 적용한 최적화

### 2.1 고빈도 카운터를 저빈도 상태 문서에서 분리

- 새 문서 `publicCounts/{code}`: `{ joined, expiresAt, updatedAt }` — 호스트 화면만 구독한다.
- `publicRooms/{code}`는 방 생성·마감·공개·다음 사건·종료 같은 **단계 전환 때만** 바뀌고, 이때 최종 `joined`를 함께 기록한다.
- `court_submitVote`는 투표 문서·`rooms/{code}` 통계·`publicCounts/{code}`만 갱신하고 `publicRooms`는 건드리지 않는다.
- 학생 화면:
  - `publicRooms`만 구독하므로 투표 중에는 추가 읽기가 0회.
  - 제출 직후에는 callable 반환값으로 본인 제출 후 참여 인원을 표시.
  - 이미 제출한 화면을 다시 열 때만 `getPublicCount()`로 `publicCounts`를 **1회** 조회한다.
- 호스트 화면:
  - `publicRooms` + `publicCounts` 두 문서를 구독해 참여 인원을 실시간으로 표시한다.
  - `publicCounts` 구독 오류는 무시하고, 방 만료·종료는 기존 `publicRooms` 구독이 처리한다.
- 보안 규칙: `publicCounts/{code}`도 만료 전 단건 `get`만 허용(목록·쓰기 금지).

### 2.2 정리 경로 단순화(TTL 제거 + 정리 주기 완화)

- `publicRooms.expiresAt` TTL 정책을 **해제**했다. TTL 삭제는 무료 삭제 할당량이 없어 유료가 되므로, 일반 배치 삭제(무료 삭제 20,000회/일 범위)로 일원화한다.
- `cleanupExpiredRooms`를 매시간 → **6시간마다**(`0 */6 * * *`, Asia/Seoul) 실행한다. 하루 24회 → 4회.
- 접근 차단은 정리 함수와 무관하게 `expiresAt <= now` 검사(규칙·Callable)로 즉시 적용된다. 정리는 문서 보관 기간만 줄인다.
- 정리 함수는 만료 방의 `votes`를 400개씩 배치 삭제한 뒤 `rooms`·`publicRooms`·`publicCounts`를 함께 삭제한다.
- `court_endRoom`은 기존처럼 표를 즉시 삭제한다.
- `votes` 문서에 `expiresAt`(방 만료 시각)을 기록해 두어 추후 TTL 등 정책을 다시 도입할 때도 별도 마이그레이션이 필요 없게 했다. (현재 TTL 정책은 사용하지 않음)

### 2.3 App Check 토큰 TTL 연장

- 운영 앱 Check `recaptchaEnterpriseConfig.tokenTtl`을 1시간(`3600s`) → **24시간(`86400s`)** 으로 변경했다.
- App Check 강제는 그대로 유지한다(Functions Callable `enforceAppCheck`, Firestore `ENFORCED`).
- 토큰 갱신·reCAPTCHA Enterprise 평가 호출 빈도를 줄이는 대신, 토큰이 유출됐을 때 유효 기간은 최대 24시간이 된다. 교실 앱 특성상 완화 비용이 크지 않다고 판단했다. 보안 정책상 1시간이 필요하면 설정만 되돌리면 된다.

### 2.4 그대로 유지한 안전장치

- Functions `maxInstances: 5`, `minInstances` 미설정(사용 없을 때 0으로 축소) → 예상치 못한 대량 실행·상주 비용 방지.
- Callable은 전부 App Check 강제, 교사·관리자만 방 생성·호스트 조작 가능.
- 정리 쿼리 `limit(50)`, 표 삭제 `limit(400)` 배치, 반복 상한 20회/500회.
- 클라이언트는 동일 Firebase 앱·App Check 토큰을 인증과 방 기능이 공유.
- 투표는 결정적 문서 ID로 idempotent(재시도해도 중복 집계 없음).

---

## 3. 기대 효과

가정: 한 방에서 학생 30명, 투표 30건, 단계 전환 4회.

| 항목 | 이전 | 이후 | 변화 |
| --- | --- | --- | --- |
| 투표 구간 `publicRooms` 리스너 읽기 | 30건 × 31명 = **930회** | 호스트 카운터 구독 30건 = **30회** | 약 97% 감소 |
| 방 전체 리스너 읽기 추정(초기 스냅샷·단계 전환 포함) | 약 1,145회 | 약 245회 | 약 79% 감소 |
| 투표 1건당 쓰기 | 3건(표·통계·공개 문서) | 3건(표·통계·카운터) | 동일 |
| 정리 함수 실행 | 24회/일 | 4회/일 | 약 83% 감소 |
| TTL 유료 삭제 | 문서마다 유료 삭제 | 없음(무료 범위 내 일반 배치 삭제) | 유료 삭제 제거 |
| App Check 토큰 갱신(장시간 열어 둔 기기) | 1시간 TTL | 24시간 TTL | 갱신 주기 최대 24배 완화 |

- Firestore 무료 범위(읽기 50,000/일, 쓰기 20,000/일, 삭제 20,000/일) 안에서 수용 가능한 교실 수가 크게 늘어난다.
- 단, 실제 비용은 사용량에 따라 달라지며 Cloud Billing 예산 알림(월 10,000원)으로 상한을 감시한다.

---

## 4. 검증 결과 (2026-12-24)

- Functions 타입 검사·단위 테스트 6개 통과, 빌드 성공.
- Firebase 에뮬레이터 통합 테스트 **179개 검증** 통과:
  - `publicCounts` 초기값 0·투표마다 1씩 증가·idempotent 재시도 불변
  - 투표 중 `publicRooms.joined`는 변하지 않고, 마감·공개·다음 사건 때 최종값/0으로 동기화
  - `publicCounts` 목록 조회·클라이언트 쓰기·만료 후 조회 차단
  - 기존 교사 인증·권한 요청·방 흐름 전체 유지
- ego-browser(에뮬레이터 빌드) 확인:
  - 호스트 참여 인원 1 → 2 실시간 갱신
  - 학생 화면은 제출 직후 본인 제출 기준으로 표시하고, 새로고침 시 1회 조회로 최신 인원 표시
  - 결과 공개·방 종료가 두 학생 화면과 호스트 화면에 정상 반영
- 운영 Firebase 배포 완료:
  - Functions 8개(변경분 업데이트), `firestore.rules` 배포, 색인 설정(빈 TTL override) 배포
  - `publicRooms.expiresAt` TTL 정책 해제 확인(`gcloud firestore fields ttls list` 결과 0건)
  - App Check `tokenTtl: 86400s` 확인
  - Cloud Scheduler `cleanupExpiredRooms` 일정 `0 */6 * * *` 적용

---

## 5. 추가로 고려했지만 보류한 것

- **투표 통계를 투표 문서 집계 쿼리로 대체**: 투표 1건당 쓰기를 3 → 1~2로 줄일 수 있지만, 공개 집계의 원자성·마감 후 재집계 비용·복합 색인·호스트 화면 카운터 설계가 복잡해지고 현재 쓰기량은 무료 범위 내라 보류했다.
- **호스트 참여 인원 폴링**: 투표마다 `publicCounts` 쓰기 1건은 유지되므로 호스트 리스너 1개(읽기 1건)보다 이득이 적다.
- **호스트 입장의 `requireTeacher` Firestore 읽기 캐시**: 호출당 1읽기 수준이고, 캐시하면 권한 해제 반영이 늦어질 수 있어 유지했다.
- **Cloud Functions 메모리 축소(256MB → 128MB)**: 비용 절감보다 콜드 스타트·지연 악화 위험이 커서 유지했다.
