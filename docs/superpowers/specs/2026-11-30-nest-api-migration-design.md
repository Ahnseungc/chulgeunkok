# 백엔드 NestJS 분리 설계

2026-11-30 · 브랜치 `feat/nest-api`

## 1. 왜

지금 API·배치는 `apps/web`(Next.js 15) Route Handler 안에 있다. 서버를 웹과 따로 배포하려고 백엔드를 NestJS 앱으로 떼어 낸다.

## 2. 목표 · 비목표 · 실패 조건

**목표**
- `apps/api`(NestJS)가 `/api/v1/*`, `/api/internal/jobs/*`, `/api/dev/login`, `/auth/restore` 를 전부 맡는다
- `apps/web` 은 화면만 남기고, 위 경로를 Nest 로 프록시한다
- 웹·WebView·RN 셸·`apiFetch` 코드는 바꾸지 않는다 (경로·메서드·요청/응답 JSON·쿠키 동작 동일)
- 기존 서버 테스트를 Nest 쪽으로 옮겨 모두 통과

**비목표**
- 실제 배포(호스팅 선택·도메인·CI). 이번엔 Nest 를 단독 실행·빌드할 수 있는 상태까지
- API 설계 변경(경로 정리, 버전 올림, OpenAPI 문서화)
- 서비스 로직 리팩터링. 옮기면서 Next 의존만 걷어 낸다
- 배치를 Nest 내부 스케줄러(`@nestjs/schedule`)로 돌리기

**실패 조건** (돌아가도 이러면 실패)
- 있는 라우트의 응답 JSON·상태 코드·에러 바디(`docs/specs/README.md` §2.3 `{ error: { code, message, details } }`)가 하나라도 바뀜. 없는 경로·틀린 메서드는 §6.2 대로 JSON 404 로 바뀌는 것을 허용한다
- `ck_device` 쿠키 속성(이름·HttpOnly·Secure·SameSite·Path·Max-Age)이 바뀌어 기존 기기 세션이 끊김
- 서버 코드가 web·api 두 곳에 남음

## 3. 제약

- pnpm 모노레포. 워크스페이스 패키지(`@chulgeunkok/db`, `@chulgeunkok/app-bridge`)는 빌드 없이 TS 소스를 그대로 쓴다
- 로컬 DB 는 PGlite 파일(`DATABASE_URL="pglite:..."`). 한 프로세스만 연다 → 이제 DB 를 여는 건 Nest 뿐이어야 한다
- 테스트는 vitest, 서비스는 `createTestDb()`(PGlite) 로 돈다
- 커밋 작성자 `안승찬 <94547692+Ahnseungc@users.noreply.github.com>`, `feat: 한글 설명`, 논리 단위로 커밋 분할
- 스펙(`docs/specs`)과 `.cursor/rules` 가 정본. 구조가 바뀌면 같은 브랜치에서 갱신

## 4. 접근

| | 방식 | 장점 | 단점 |
| --- | --- | --- | --- |
| **A (선택)** | Next 가 `/api/*`·`/auth/restore` 를 Nest 로 프록시 | 브라우저·WebView 는 같은 출처 그대로. 쿠키·CORS·앱 셸 변경 없음 | 요청이 Next 를 한 번 거친다 |
| B | 웹이 `api.도메인` 을 직접 호출 | 경로가 깔끔, Next 를 안 거침 | 쿠키 Domain·CORS credentials·로컬 출처 분리·WebView 쿠키 재검증 |

**옮기는 순서**

| | 방식 | 선택 이유 |
| --- | --- | --- |
| **1 (선택)** | 한 브랜치에서 전부 옮기고 마지막에 Route Handler 삭제 + 프록시 | 핸들러가 얇아(58개, 약 880줄) 대부분 기계적. 서버 코드가 한 곳에만 있어 이중 관리 없음 |
| 2 | `fallback` 프록시로 도메인별 점진 이전 | 단계별 배포 가능하지만, 공용 코드를 먼저 패키지로 빼고 두 서버를 같이 돌려야 해서 1인 레포엔 비용이 큼 |

사용자가 A + 1 을 골랐다.

## 5. 지금 구조 (옮길 대상)

- `apps/web/src/app/api/**/route.ts` 58개 — `defineRoute({ auth, body, query }, handler)` 래퍼: 세션 → Zod → 서비스 → JSON, 예외는 `toErrorResponse`
- `apps/web/src/app/auth/restore/route.ts` — 앱 WebView 진입 시 handoff 코드로 `ck_device` 쿠키 심고 리다이렉트
- `apps/web/src/features/<domain>/server/*` (39파일, 약 4,600줄) — `(db, input)` 서비스. Next 의존은 `features/auth/server/device.ts`(쿠키 set/clear)뿐
- `apps/web/src/server/` — `auth/`(세션·`requireMembership`·`access`), `crypto/`, `http/`(`ApiError`·`error-codes`·`defineRoute`·`cron-auth`·`idempotency`), `integrations/`(카카오·국세청·SMS·FCM), `db.ts`
- 화면과 서버가 같이 쓰는 코드: `features/<domain>/schema.ts`(Zod), `features/<domain>/model/*`(약 2,500줄, 순수 계산·타입), `shared/schema/common.ts`, `shared/lib/format-time.ts`. UI 61개 파일이 `model` 을 import 한다
- 세션: `ck_device` 쿠키 또는 `Authorization: Bearer`(RN 네이티브). 개발용 `DEV_AUTH=1` 이면 `x-dev-user-id` 헤더·`dev_user_id` 쿠키
- 배치: `/api/internal/jobs/[job]` GET·POST, `Bearer CRON_SECRET`. job 4개 `missing-clock-out`·`daily-reviews`·`payslip-drafts`·`shift-reminders`

## 6. 설계

### 6.1 패키지 배치

```
apps/
  web/     Next 15 — 화면만. /api/*, /auth/restore 는 Nest 로 프록시
  api/     NestJS — 컨트롤러·가드·서비스·배치  (새로)
  mobile/  변경 없음
packages/
  db/          변경 없음
  app-bridge/  변경 없음
  domain/      화면·서버 공용  (새로) — schema.ts, model/*, shared/schema/common.ts, format-time
```

- `apps/web/src/server/http/error-codes.ts`(코드 목록·상태 매핑)도 `packages/domain/src/error-codes.ts` 로 옮긴다. 화면이 에러 코드를 비교하는 데 쓰기 때문이다. `ApiError` 클래스는 서버 전용이라 api 에 둔다
- `packages/domain`(`@chulgeunkok/domain`): `apps/web/src/features/<d>/schema.ts` → `packages/domain/src/<d>/schema.ts`, `features/<d>/model/*` → `packages/domain/src/<d>/model/*`. 다른 워크스페이스 패키지처럼 소스 그대로 export. web 은 `transpilePackages` 에 추가
- 웹의 import 경로만 `@/features/<d>/model/...` → `@chulgeunkok/domain/<d>/model/...` 로 바꾼다. 화면 코드 동작은 그대로
- `features/<d>/server/*`, `server/*` 는 web 에서 지우고 `apps/api/src/` 로 옮긴다

### 6.2 `apps/api` 구조

```
apps/api/src/
  main.ts                    부트스트랩, 전역 필터·파이프, 포트 (기본 3021)
  app.module.ts
  common/
    db.provider.ts           DbClient 를 DB 토큰으로 제공 (기존 server/db.ts)
    api-error.ts             그대로 이동 (코드 목록은 @chulgeunkok/domain/error-codes)
    api-exception.filter.ts  ApiError·ZodError·그 외 → 기존 toErrorResponse 와 같은 바디·상태
    zod.pipe.ts              @Body(ZodPipe(Schema)) · @Query(ZodPipe(Schema))
    session.guard.ts         기존 getSessionUserId 로직. @Public() 이면 건너뜀
    current-user.decorator.ts  @UserId()
    cron.guard.ts            기존 isAuthorizedCronRequest
    device-cookie.ts         set/clear — Express Response 기반, 속성은 기존과 동일
  <domain>/                  auth · store · staff · attendance · labor · payroll · payslip · qr-card · push · dashboard · places · business-registrations
    <domain>.module.ts
    <domain>.controller.ts   기존 route.ts 들을 메서드로
    *-service.ts             기존 파일 그대로 이동, (db, input) 시그니처 유지
  integrations/ · crypto/ · auth/(access·require-membership)   그대로 이동
  jobs/jobs.controller.ts    /api/internal/jobs/:job  GET·POST, CronGuard
  dev/dev.controller.ts      /api/dev/login (DEV_AUTH 일 때만)
  restore/restore.controller.ts  GET /auth/restore
```

- 서비스는 Nest `@Injectable` 클래스로 감싸지 않는다. 지금처럼 함수 `(db, input)` 를 컨트롤러가 `@Inject(DB) db` 로 부른다. 옮기는 diff 와 테스트 변경을 최소로 하려는 판단
- 응답: 핸들러가 객체를 돌려주면 200 JSON (Nest 기본과 같다). `@HttpCode(200)` 을 POST 에도 붙여 Nest 기본 201 을 막는다
- 쿠키·리다이렉트가 필요한 핸들러(otp/verify, invitations accept, logout, restore)만 `@Res({ passthrough: true })`
- 에러 필터는 Nest 기본 `HttpException`(라우트 없음 404 등)도 같은 바디 포맷으로 바꾼다. 지금 Next 는 없는 경로에 HTML 404, 있는 경로의 틀린 메서드에 405 를 주지만, 클라이언트가 기대지 않는 동작이라 둘 다 `NOT_FOUND` JSON 404 로 통일한다 (405 유지 안 함)
- JSON 본문 한도: Express 기본 100kb 로는 QR 로고 업로드(약 280KB)가 막히므로 1MB 로 올린다
- 라우트별 auth: 기존 `auth: 'public'` 이었던 핸들러에 `@Public()`. 목록은 이전할 때 route.ts 에서 그대로 옮긴다
- 경로 파라미터 이름(`storeId`, `memberId`, `attendanceId` …)과 쿼리 키는 그대로

### 6.3 프록시 (apps/web)

- `next.config.ts` `rewrites()` 에 `/api/:path*` → `${API_ORIGIN}/api/:path*`, `/auth/restore` → `${API_ORIGIN}/auth/restore`
- `API_ORIGIN` 은 web 서버 전용 env (기본 `http://localhost:3021`)
- Nest 가 `Set-Cookie`·`Location` 을 내려도 브라우저 기준 출처는 web 이라 쿠키 Domain 을 지정하지 않는 지금 방식 그대로 동작해야 한다. `/auth/restore` 리다이렉트 `Location` 은 §6.3.1 대로 `APP_ORIGIN` 기준으로 만든다 (Nest 내부 주소가 새면 안 됨)
- 웹에서 `app/api/**`, `app/auth/restore` 삭제

### 6.3.1 링크 출처 (APP_ORIGIN)

- QR·초대 링크를 만드는 핸들러 4개(`stores`, `stores/:storeId/qr`, `qr/rotate`, `invitations`)는 지금 `APP_ORIGIN ?? 요청 origin` 을 쓴다. Nest 는 프록시 뒤라 요청 origin 이 내부 주소(`localhost:3021`)가 되므로 대체값을 없앤다
- api 에서 `APP_ORIGIN` 을 필수로 한다. production 에서 없으면 기동 실패, 개발 기본값은 web 주소 `http://localhost:3020` (`.env.example` 의 3000 도 3020 으로 고친다)
- `/auth/restore` 리다이렉트도 `APP_ORIGIN` 기준으로 만든다 (위 §6.3 의 Host 헤더 방식 대신). `trust proxy`·`X-Forwarded-Host` 는 쓰지 않는다 — Host 위조로 링크에 다른 도메인이 들어갈 여지를 없앤다

### 6.4 배치

- 경로·인증·응답 그대로 Nest 로. 외부 스케줄러는 Next 주소를 계속 불러도 되고(프록시), 배포 후 Nest 를 직접 불러도 된다

### 6.5 개발·실행

- 루트 `pnpm dev` 가 web(3020)·api(3021)를 같이 띄운다
- `pnpm build` / `pnpm typecheck` / `pnpm test` 가 api 도 포함
- api 단독 실행(`node dist/main.js`)이 되도록 빌드. 워크스페이스 TS 패키지를 번들에 포함하고 `@prisma/client`·PGlite 는 외부로 둔다
- env 는 서버용을 `apps/api/.env.example` 로 옮기고(`DATABASE_URL`, `DEV_AUTH`, `APP_ORIGIN`, `QR_TOKEN_ENC_KEY`, `KAKAO_REST_API_KEY`, `NTS_SERVICE_KEY`, `SMS_PROVIDER`, `PUSH_PROVIDER`, `FIREBASE_SERVICE_ACCOUNT`, `CRON_SECRET`), web 에는 `API_ORIGIN` 만 남긴다

### 6.6 테스트

- 서비스·모델·스키마 테스트는 파일과 함께 이동, 내용은 import 경로만 수정
- `define-route.test.ts` → 필터·파이프·가드 단위 테스트로 대체 (같은 케이스: ApiError·ZodError·알 수 없는 예외·잘못된 JSON·세션 없음·public)
- e2e(supertest) 로 계약 확인: 대표 라우트마다 상태 코드·JSON·`Set-Cookie` 비교. 최소 범위는 otp/verify(쿠키 심기), logout(쿠키 지우기), punch(Idempotency-Key 재시도), 권한 없는 매장 접근(403 바디), 존재하지 않는 경로(404 바디), jobs(CRON_SECRET 없음·틀림·맞음), `/auth/restore` 리다이렉트
- 완료 기준에 `pnpm typecheck`·`pnpm test` 통과 + 로컬에서 web→api 프록시로 출근·퇴근 한 번 수동 확인

### 6.7 문서

- README "구조" 그림(`docs/readme/src/architecture.html`)을 web·api 두 서버로 다시 그리고 PNG 재생성
- `.cursor/rules` 중 `api-routes.mdc`·`project-architecture.mdc`·`technical-stack.mdc`·`testing.mdc`·`security-env.mdc`, `CLAUDE.md` 구조 요약을 새 위치에 맞게 갱신
- `docs/specs/README.md` 의 API 공통 규칙에서 구현 위치 언급만 바꾼다 (계약은 그대로)

## 7. 결정한 것 · 빌더 몫

**사용자가 정함**: 서버 분리 배포가 목적 · 프록시 방식(A) · 한 브랜치 일괄 이전(1)

**설계자 판단** (바꾸려면 말해 주세요)
- 공용 코드를 `packages/domain` 으로 뺀다
- 서비스는 함수 그대로, Nest DI 는 `DB` 토큰만
- Nest 포트 3021, env 이름 `API_ORIGIN`
- 배치는 HTTP 호출 방식 유지
- `error-codes` 는 `packages/domain` 으로, `ApiError` 는 api 에
- 없는 경로·틀린 메서드는 JSON 404 로 통일 (405 안 지킴)
- `APP_ORIGIN` 필수, Host·전달 헤더는 믿지 않음
- JSON 본문 한도 1MB
- 배포 대상은 이번 범위 밖

**빌더 몫**: Nest 빌드 도구(SWC·webpack·tsup 중), Express vs Fastify(기본 Express 권장 — 쿠키·리다이렉트 코드가 단순), 컨트롤러 파일 분할 단위, 커밋 분할 순서
