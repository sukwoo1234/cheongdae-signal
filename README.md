# 청대 시그널

## 현재 운영

학교 이메일로 인증한 청주대학교 학생이 소개 카드를 탐색하고, 선택 기회를 사용해 상대의 연락처를 확인하는 서비스다. 단기 행사형으로 시작해 현재는 **장기 운영**으로 전환했다.

- **매주 월요일 0시(한국시간)에 기본 선택권 2회 갱신**. 남학생·여학생 보드에서 합산 사용하며, 미사용 기본 선택권은 다음 주로 이월하지 않는다.
- **남학생·여학생 보드를 선택할 수 있는 선택형 보드**를 운영한다. 관리자 추가 기회와 누적 선택 이력은 유지하며, 운영 기간·공개 대상 변경에는 별도 안내와 동의를 받는다.

## 초기 행사형 설계 기록

아래의 **2일 한정·행사별 기본 선택 1회·인원 임계점에 따른 보드 개방** 설명은 초기 행사형 설계 기준이다. 현재 운영 정책과 구분하며, 이후 기술 설명과 과거 검증 기록은 당시 기준 그대로 보존한다.

청주대학교 학생 전용, **2일간만 열리는 인스타그램 매칭 웹앱**.

오프라인 "시그널" 행사(포스트잇 보드에 한 줄 소개를 적고 마음에 드는 사람의 인스타 ID를 받아가는 방식)를
그대로 웹으로 옮기되, 오프라인에서 매번 터지던 문제들을 구조적으로 막는 것이 목표였다.

| 오프라인의 문제 | 이 앱의 해법 |
|---|---|
| 줄 서기 · 보드 정리가 안 됨 | 등록/노출/매칭 전부 자동화 |
| 손글씨 인스타 ID를 못 알아봄 | 텍스트 입력 + 클립보드 복사 |
| 성비가 무너지면 다들 포기함 | 양쪽 임계 인원을 채워야 보드 오픈 + 실시간 성비 표시 |
| 한 사람이 인스타를 쓸어 담음 | **1 계정 = 1 카드, 행사별 기본 선택 기회 1회**. 관리자가 예외적으로 추가 기회를 부여할 수 있음 |

**Stack** — Next.js 15 (App Router) · React 19 · TypeScript · Tailwind v4 · Supabase (Postgres / Auth / RLS) · Vercel

---

## 왜 데이팅 앱을 쓰지 않는가

같은 목적의 앱은 이미 많다. 이 서비스가 다른 지점은 기능이 아니라 **제약**에 있다.

**사진이 없다.** 카드에 담기는 건 **20자 한 줄**이 전부다.
외모 서열이 아니라 한 줄을 잘 쓴 사람이 선택받는다.
"강동원 닮은꼴" 다섯 글자로 승부가 갈리는 게임은 스와이프와 완전히 다른 물건이다.

**행사이지 앱이 아니다.** 데이팅 앱 설치는 사회적 신호를 남기지만
"우리 학교 시그널"은 친구에게 말할 수 있는 놀이다. 이 차이가 유입 장벽을 결정한다.

**동시에 열리고 동시에 닫힌다.** 상시 서비스는 아무나 아무 때나 들어와
매칭 풀이 늘 희석되어 있다. 2일 한정은 **"지금 우리 학교 사람들이 다 같이 들어와 있다"**는
상태를 만든다. 상시 운영으로는 만들 수 없는 조건이다.

**기본 한 번 선택한다.** 무한 스와이프와 달리 행사별 기본 선택 기회는 1회다.
운영자가 예외적으로 추가 기회를 부여할 수 있다.

**행사 데이터의 보관 기간을 제한한다.** 행사 종료 후 카드 탐색과 매칭 연락처 조회를 차단하고,
운영자가 종료 후 7일 이내 계정·카드·매칭·행사별 가명 이용 원장을 명시적으로 폐기하는 것을 원칙으로 한다.
폐기는 자동화되어 있지 않다. 악용 차단을 위한 이메일·사유는 행사 데이터와 분리해 최대 6개월 보관한다.

한계도 분명하다. 임계점 게이팅은 **입장 조건**이지 **유지 조건**이 아니어서,
시작 후 성비가 기우는 것은 현재 구조로 막지 못한다.
대응 방향은 [로드맵](docs/roadmap.md)에 정리했다.

---

## 핵심 제약과 설계

이 서비스의 가치는 전부 하나의 불변식에서 나온다.

> **한 사람은 한 행사에서 기본적으로 딱 한 명의 인스타그램 ID만 볼 수 있다.**

이게 깨지면 서비스는 "인스타 ID 수집기"가 된다. 그래서 설계의 대부분이 이 불변식을 지키는 데 쓰였다.

### 신뢰 경계를 어디에 둘 것인가

Supabase를 쓰면 **anon key가 브라우저 번들에 그대로 실린다.** 이건 유출이 아니라 설계상 공개된 값이다.
따라서 공격자는 이 앱의 API 라우트를 **완전히 건너뛰고** PostgREST를 직접 호출할 수 있다.

```
❌ 이렇게 생각하면 안 된다
   브라우저 ──> Next.js API (검증) ──> DB

✅ 실제 구조
   브라우저 ──> Next.js API (검증) ──> DB
        └──────── 직접 호출 가능 ───────┘
```

그래서 **애플리케이션 코드는 UX 계층으로만 취급하고, 진짜 인가는 전부 Postgres 쪽에 두었다.**

| 계층 | 역할 |
|---|---|
| Row Level Security | 누가 어떤 **행**을 볼 수 있는가 |
| 컬럼 단위 GRANT | 누가 어떤 **컬럼**을 볼 수 있는가 (`instagram_id`) |
| `SECURITY DEFINER` 함수 | 검증을 통과했을 때만 민감 데이터를 반환 |
| 부분 유니크 인덱스 | 동시 요청에도 슬롯이 두 번 소비되지 않도록 |

### 슬롯 소비 흐름

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant A as Next.js API
    participant F as consume_slot_and_reveal()
    participant D as Postgres

    B->>A: POST /api/matches { card_id }
    A->>A: 인증 · 도메인 재검증 · 차단 확인
    A->>F: rpc(card_id)
    F->>F: 차단 / 보드 개방 / 온보딩 / 카드 보유<br/>본인 카드 아님 / 숨김 아님 / 이성 여부 / 슬롯 잔여
    F->>D: INSERT INTO matches
    Note over D: 부분 유니크 인덱스가<br/>동시 요청을 최종 차단
    D-->>F: OK
    F-->>A: instagram_id
    A-->>B: { instagram_id }
```

`instagram_id`는 이 함수와 `my_matches()`를 통해서만 서버 밖으로 나간다.
일반 롤에는 애초에 그 컬럼의 `SELECT` 권한이 없다.

---

## 설계 리뷰에서 발견한 것들

배포 이후 전 구간 보안 리뷰를 진행했다. 다음은 실제로 발견해 수정한 문제들이다.

### 1. 컬럼 단위 `REVOKE`가 아무 효과도 없었다

```sql
-- 의도: 인스타 ID 컬럼을 못 읽게 막는다
revoke select (instagram_id) on public.cards from anon, authenticated;
```

PostgreSQL에서 **테이블 단위 권한을 이미 가진 롤에 컬럼 단위 `REVOKE`를 실행하면 무시된다.**
경고만 남고 권한은 그대로다. Supabase는 `public` 스키마 테이블에 `anon`/`authenticated`로
테이블 단위 권한을 기본 부여하므로, 위 한 줄은 아무 일도 하지 않았다.

```sql
-- 실제로 동작하는 방법: 테이블 권한을 먼저 회수하고 허용 컬럼만 재부여
revoke all on public.cards from anon, authenticated;
grant select (id, user_id, one_liner, color, hidden_by_user, hidden_by_admin,
              created_at, updated_at) on public.cards to authenticated;
```

검증: `select has_column_privilege('authenticated','public.cards','instagram_id','SELECT')` → `false`

### 2. RLS 정책 안의 서브쿼리에도 RLS가 적용된다

보드 조회 정책은 "상대의 성별이 나와 다를 것"을 확인해야 했다.

```sql
and me.gender != (select gender from public.users where id = cards.user_id)
```

그런데 `users`에는 "본인 행만 조회 가능" 정책이 걸려 있었다.
**정책 표현식 내부의 서브쿼리도 대상 테이블의 RLS를 그대로 받는다.**
따라서 이 서브쿼리는 항상 0행 → `NULL` → 비교 결과 `NULL` → `EXISTS` 거짓.

**보드가 모든 사용자에게 항상 빈 배열을 반환하고 있었다.** 교차 테이블 조회는
`SECURITY DEFINER` 함수로 감싸야 한다.

### 3. 두 버그가 서로를 가리고 있었다

이게 이 프로젝트에서 가장 인상 깊었던 부분이다.

- **(A)** `instagram_id` 컬럼 보호가 무효 → 원래는 전량 유출 가능
- **(B)** 보드 정책이 0행 반환 → 서비스가 동작하지 않음

**(B) 때문에 (A)가 실현되지 않고 있었다.** "보드가 안 열린다"는 눈에 띄는 버그만 고쳤다면,
그 배포 순간 참가자 전원의 인스타 ID가 열렸을 것이다.
두 수정은 반드시 같은 마이그레이션에 담아야 했다.

### 4. 슬롯 제약을 애플리케이션 로직에만 의존하지 않기

```sql
create unique index matches_one_per_viewer_nonbonus
  on public.matches (viewer_user_id) where bonus = false;
```

함수 내부의 `count → insert`는 read-then-write라 동시 요청에 취약하다.
부분 유니크 인덱스가 최종 방어선이 되고, 함수는 `unique_violation`을 잡아
`SLOT_ALREADY_USED`로 변환한다.

한편 `matches`에 대한 일반 롤의 직접 `INSERT`는 아예 회수했다.
정책이 `bonus` 컬럼을 검사하지 않아, `bonus = true`로 직접 삽입하면
부분 인덱스(`where bonus = false`)를 우회할 수 있었기 때문이다.

### 5. 그 밖에

- 이메일 도메인 검증이 매직링크 발급 라우트에만 있었다 → 인증 경계 전체 + DB `CHECK` 제약으로 확장
- `users` 자기수정 정책에 컬럼 제한이 없어 `banned` 자가해제 · 성별 위조가 가능했다 → 쓰기 권한 회수, 온보딩을 1회성 RPC로 이전
- 차단이 세션을 폐기하지 않아 실효가 없었다 → refresh token 전역 폐기
- 카드 물리 삭제가 `on delete cascade`로 **타인의** 매칭 기록을 지워 슬롯을 되살렸다 → 소프트 삭제로 전환
- 매직링크 쿨다운이 클라이언트에만 있어 메일 발송 할당량을 소진시킬 수 있었다 → 서버측 원자적 한도 도입

---

## 검증

인가가 DB에 있으므로, 테스트도 **애플리케이션을 우회해서** 해야 의미가 있다.
`scripts/verify-security.mjs`는 공개 anon key와 실제 사용자 JWT로 PostgREST를 직접 호출한다 —
공격자와 정확히 같은 경로다.

```
$ node --env-file=.env.local scripts/verify-security.mjs

[비로그인 방문자]
  PASS  session_config를 읽을 수 있다
  PASS  cards.instagram_id 직접 조회가 막힌다

[로그인한 학생 — 공개 anon 키 + 본인 JWT로 DB 직접 호출]
  PASS  instagram_id 컬럼 조회가 거부된다
  PASS  RLS가 이성 카드를 통과시킨다
  PASS  보드 목록에는 본인 카드가 빠진다
  PASS  matches 직접 INSERT가 거부된다
  PASS  users 자기수정(차단 해제·성별 변경)이 거부된다
  PASS  hidden_by_admin 자기해제가 거부된다
  PASS  users 자기삭제(슬롯 리셋)가 거부된다

[정상 기능이 여전히 동작하는가]
  PASS  인원 집계가 실제 등록 수를 반환한다
  PASS  슬롯 소비 → 인스타 ID가 정상 반환된다
  PASS  두 번째 슬롯 소비는 SLOT_ALREADY_USED로 거부된다
  PASS  내 매칭에서 인스타 ID를 다시 볼 수 있다
  PASS  이미 본 카드는 보드에서 사라진다

결과: 14 PASS / 0 FAIL
```

> ⚠️ 이 스크립트는 매칭 기록을 삭제하고 세션 설정을 덮어쓴다.
> 사용자 수가 임계치를 넘으면 스스로 실행을 거부하지만, 운영 중에는 돌리지 말 것.

입력 검증과 인증 경계 회귀는 별도 유닛 테스트로 다룬다 (`npm test`).
한 줄 소개 길이는 DB의 `char_length`와 맞추기 위해 **UTF-16 단위가 아니라 코드포인트로** 센다.

---

## 개인정보 보호

실제 학생의 이메일·성별·인스타그램 ID를 다루므로 개인정보보호법이 적용된다.

- 수집 항목을 최소화하고, **행사 종료 후 7일 이내 운영자가 행사 데이터를 명시적으로 폐기** (자동 삭제 아님)
- 사용자가 앱 내에서 계정·카드·매칭 상세정보를 즉시 삭제 가능 (`auth.users` 포함)
- 동일 행사 중복 이용 방지용 가명 원장만 행사 폐기 시점까지 분리 보관 후 삭제
- 악용 차단용 이메일·사유는 행사 데이터와 분리해 최대 6개월 보관 후 만료 또는 수동 해제 시 삭제
- 처리방침에 보호책임자·국외 이전·파기 절차·권익침해 구제방법 명시 (`/privacy`)
- 인스타그램 ID는 슬롯을 사용해 해당 카드를 선택한 참가자에게만 공개

---

## 로컬 실행

```bash
npm install
cp .env.example .env.local        # 값 채우기
npx supabase link --project-ref <YOUR_PROJECT_REF>
npx supabase db push
npm run dev
```

```bash
npm test          # 유닛 테스트
npm run build     # 프로덕션 빌드
```

### 환경변수

| 이름 | 설명 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 공개 anon key (브라우저에 노출됨 — 정상) |
| `SUPABASE_SERVICE_ROLE_KEY` | 서버 전용. RLS를 우회하므로 절대 클라이언트로 넘기지 말 것 |
| `ADMIN_EMAIL` | 어드민 계정 이메일. **`NEXT_PUBLIC_` 접두사 금지.** |
| `ADMIN_USER_ID` | Supabase Auth의 관리자 사용자 UUID. 이메일과 함께 일치해야 어드민 권한 부여 (미설정 시 fail-closed) |
| `ADMIN_REQUIRE_MFA` | 관리자 API에 AAL2(TOTP 등)를 요구하는 스위치. 기본값은 `true` |
| `NEXT_PUBLIC_SITE_URL` | 매직링크 복귀 주소의 기준이 되는 배포 URL |

매직링크 요청은 브라우저별 일회성 `state`로 묶인다. 따라서 Supabase의
Authentication → URL Configuration에는 production의 `/auth/callback?*` 패턴을
등록해야 하며, preview URL은 필요한 범위만 별도로 등록한다. 관리자 계정은 먼저
검증된 TOTP factor를 등록해야 로그인 뒤 `/auth/mfa`에서 관리자 콘솔에 들어갈 수 있다.
Supabase의 **Magic Link**와 **Confirm signup** 이메일 템플릿은 모두 링크에
`{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=email`을 사용한다.
요청 때 전달한 `state`를 보존하고, 앱이 브라우저를 확인한 뒤 토큰을 교환하게 한다.
브랜드 메일 HTML은 `supabase/templates/magic-link.html`과
`supabase/templates/confirmation.html`에 있으며, Hosted Supabase에서는
**Authentication → Email Templates**의 두 항목에 각각 같은 내용을 붙여 넣어야 한다.
모바일 이메일 앱이 다른 브라우저를 열어 `state` 쿠키가 없거나 만료된 경우에는
로그인 링크를 요청한 브라우저에서 열거나, 현재 브라우저에서 링크를 다시 요청해야 한다.
클릭 한 번으로 브라우저 확인을 생략하는 예외는 허용하지 않는다. 관리자 계정은
동일 브라우저의 `state` 외에 AAL2 MFA도 요구한다.

학교 메일 로그인에는 같은 메일의 6자리 코드를 사용할 수 있다. 메일을 요청한
브라우저에서 15분 안에 입력하며, 링크와 코드는 한 번만 사용할 수 있다.
스테이징에서는 위 두 메일 템플릿을 반영하고 이메일 OTP 길이를 6, 만료 시간을
900초로 확인한 뒤 `NEXT_PUBLIC_EMAIL_CODE_LOGIN_ENABLED=true`로 빌드한다.
설정의 기본값은 false다. 코드 로그인도 링크와 같은 차단·계정·관리자 MFA 검사를 거친다.

---

## 디렉터리

```
app/
  api/            route handlers (인증 · 카드 · 보드 · 매칭 · 어드민)
  auth/callback   state로 브라우저에 묶인 매직링크 복귀 지점
  auth/mfa        관리자 AAL2(TOTP) step-up
  board/          보드 + 임계점 게이팅
  admin/          운영 콘솔
lib/
  auth.ts         인증 + 도메인 재검증 + 차단 확인
  auth-flow.ts    로그인 직후 공통 마무리
  supabase/       server / browser / service-role 클라이언트
  validation/     한 줄 소개 · 인스타 ID · 이메일 · 비속어 · 전화번호
supabase/migrations/
  0001~0005       스키마 · RLS · 암호화 RPC · 스케줄러
  0006            RLS/권한 전면 수정 (위 "설계 리뷰" 항목)
  0007~0008       매직링크 발송 한도
  0009            카드별 열람 상한
  0010            관리자 UUID·동의·스케줄러 권한 보강
  0011            매직링크 인증 방식 DB 경계
  0012            throttle 행 보존기간 정리
  0013            행사별 가명 이용 원장 · DB 접근 경계 · 안전한 폐기
  0014            카드별 공개 상한 선택 설정 복구 (null이면 무제한)
  0015~0023       온보딩·차단·행사 통계·보드 모드 보강
  0024~0027       보유 계정 · 연락 수단 · 연속 시즌
  0028            세션 폐기 · 직접 API 접근 · 차단/폐기 경계
scripts/
  verify-security.mjs   PostgREST 직접 호출 기반 인가 검증
docs/
  roadmap.md      측정 지표 · 확장 브랜치 계획 · 수익화 검토
  superpowers/
    specs/        디자인 스펙
    plans/        구현 계획
```

---

## 운영 메모

- 행사 시각·임계 인원은 어드민 콘솔 또는 `session_config` 테이블에서 설정한다
- `force_locked = true`로 즉시 보드를 잠글 수 있다 (응급용)
- 열린 보드는 5초마다 세션 상태만 다시 확인해 종료·강제 잠금을 자동 반영한다
- 종료 화면도 5초마다 연장 여부를 확인하고, 재개되면 로그인 화면으로 돌아간다
- 커스텀 SMTP를 쓸 경우 Supabase의 **Authentication → Rate Limits** 발송 한도도 함께 올려야 한다.
  기본값(시간당 30건)은 수백 명 규모에 부족하다
- 배포된 Supabase에서도 **Confirm email을 켜고**, **CAPTCHA protection을 켜고**,
  세션 timebox/inactivity timeout을 각각 `48h`/`8h`로 설정한다. `config.toml`은
  로컬 설정이므로 hosted 프로젝트에는 Dashboard에서 별도로 반영해야 한다.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`와 서버 전용 `TURNSTILE_SECRET_KEY`를 설정하고,
  Supabase CAPTCHA provider에도 같은 Turnstile secret을 등록한다. 앱 서버는
  Siteverify 성공 후에만 매직링크를 발송한다.
- `EVENT_IDENTITY_HMAC_KEY`에는 32자 이상의 별도 랜덤 값을 설정한다. 행사 도중
  바꾸면 재가입 식별이 끊기므로 키 교체는 데이터 폐기 직후에만 한다.
- `supabase db push` 전에 staging에서 `0010`~`0013` 마이그레이션을 적용하고,
  `ADMIN_USER_ID`가 실제 Auth UUID인지 확인한다. `ADMIN_REQUIRE_MFA=true`인
  상태에서 관리자 TOTP factor가 verified인지도 확인한다.
- `0028_enforce_security_boundaries.sql`은 DB 직접 호출에도 현재 참가 자격과
  실제 Auth 세션을 요구한다. 애플리케이션 배포만으로 DB 접근 제한이 바뀌지 않으므로
  해당 마이그레이션도 함께 적용한다. 로그아웃 전 토큰은 세션 폐기 후 DB 조회·매칭에
  사용할 수 없으며, 참가 자격 없는 인증 계정은 행사 설정·집계도 조회할 수 없다.
- 데이터 폐기는 자동화하지 않았다. 어드민이 명시적으로 실행한다
