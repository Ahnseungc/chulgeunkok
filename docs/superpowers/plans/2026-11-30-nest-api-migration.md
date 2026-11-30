# 백엔드 NestJS 분리 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `apps/web` Route Handler 로 된 API·배치를 `apps/api`(NestJS)로 옮기고, web 은 `/api/*`·`/auth/restore` 를 Nest 로 프록시한다. 클라이언트 코드는 바꾸지 않는다.

**Architecture:** (설계 §6.2 의 `src/<domain>/` 배치 대신, 복사한 서버 코드의 import 를 안 고치려고 web 과 같은 경로를 쓴다.) 화면·서버 공용 코드(`schema.ts`, `model/*`, 에러 코드)를 `packages/domain` 으로 먼저 뺀다. 서버 코드는 `apps/api/src` 에 web 과 **같은 상대 경로**(`src/server/*`, `src/features/<d>/server/*`, 별칭 `@/*`)로 복사해 import 수정을 최소화하고, 그 위에 Nest 컨트롤러·가드·필터를 얹는다. web 은 마지막 태스크에서 서버 코드를 한꺼번에 지우고 rewrites 를 건다. 그 전까지 web 은 그대로 돌아간다.

**Tech Stack:** NestJS 11 (`@nestjs/common`·`core`·`platform-express`), Express, `reflect-metadata`, `rxjs`, `cookie-parser`, `cookie`(직렬화), Zod 3, Prisma 6 + PGlite, vitest 3 + `supertest`, `tsx`(dev), `tsup`(build), pnpm 10, Node 26

**Spec:** `docs/superpowers/specs/2026-11-30-nest-api-migration-design.md`

## Global Constraints

- 경로·메서드·요청/응답 JSON·상태 코드·에러 바디 `{ error: { code, message, details } }` 는 있는 라우트에서 그대로. 없는 경로·틀린 메서드만 `NOT_FOUND` JSON 404 로 바뀌어도 된다
- `ck_device` 쿠키 직렬화 결과가 Next 와 같아야 한다: `HttpOnly; Path=/; SameSite=Lax; Max-Age=34560000` (+ production 에서 `Secure`). 지우기는 `Max-Age=0; Path=/; HttpOnly`
- Nest 포트 3021, web 3020. web env `API_ORIGIN`(기본 `http://localhost:3021`). api env `APP_ORIGIN` 필수(production 에서 없으면 기동 실패, 개발 기본 `http://localhost:3020`). Host·`X-Forwarded-*` 는 믿지 않는다 (`trust proxy` 끄기)
- JSON 본문 한도 1MB
- 서비스는 `(db, input)` 함수 그대로. Nest DI 는 `DB` 토큰만, 생성자 주입은 모두 `@Inject(토큰)` 명시 (esbuild 계열 빌드가 `emitDecoratorMetadata` 를 못 만든다)
- 컨트롤러 경로는 전체 경로(`'api/v1/...'`)로 쓰고 전역 prefix 를 두지 않는다 (`/auth/restore` 때문)
- 커밋: 작성자 `안승찬 <94547692+Ahnseungc@users.noreply.github.com>`, `feat: 한글 설명` 형식, 태스크마다 1개 이상, `git add -A` 금지
- 완료 전 `pnpm typecheck` + `pnpm test` 통과

## Review Focus

1. **빈 본문·JSON 아닌 본문**: Express 는 본문이 없으면 `req.body = {}` 를 준다. 전부 optional 인 스키마가 예전엔 400 이었다가 통과하면 안 된다 → `ZodBody` 가 JSON 본문 없음을 400 `VALIDATION_FAILED`("요청 본문이 올바른 JSON이 아니에요.")로 막는다 (Task 2 테스트)
2. **중복 쿼리 키**: `?a=1&a=2` 를 Express 는 배열로 만든다. 예전(`Object.fromEntries(searchParams)`)은 마지막 값 → `ZodQuery` 가 같은 방식으로 만든다 (Task 2 테스트)
3. **쿠키 문자열 차이**: Express `res.cookie` 는 maxAge 를 ms 로 받고 `Expires` 를 덧붙인다 → `cookie.serialize` 로 직접 만든다 (Task 3 테스트가 헤더 문자열 비교)
4. **바이너리·CSV 응답**: 로고 GET 은 바이트 + `content-type` 이미지·`cache-control: no-store`, 정산 export 는 CSV 헤더 그대로. Nest 가 JSON 으로 감싸면 안 된다 (Task 4·7 테스트)
5. **프록시 뒤 링크·리다이렉트**: QR·초대 링크와 `/auth/restore` Location 에 `localhost:3021` 이 새면 안 된다 (Task 3·4·5 테스트, Task 9 수동 확인)

---

## 파일 지도

```
packages/domain/                 (Task 1, 새로)
  package.json  name @chulgeunkok/domain, exports "./*": "./src/*.ts"
  tsconfig.json · vitest.config.ts
  src/<d>/schema.ts              ← apps/web/src/features/<d>/schema.ts (+ schema.test.ts)
  src/<d>/model/*                ← apps/web/src/features/<d>/model/* (+ 테스트)
  src/common/schema.ts           ← apps/web/src/shared/schema/common.ts (+ 테스트)
  src/common/format-time.ts      ← apps/web/src/shared/lib/format-time.ts (+ 테스트)
  src/error-codes.ts             ← apps/web/src/server/http/error-codes.ts

apps/api/                        (Task 2~8, 새로)
  package.json  name @chulgeunkok/api · tsconfig.json(별칭 @/* → src/*, experimentalDecorators)
  vitest.config.ts · tsup.config.ts · .env.example
  src/main.ts · src/app.module.ts · src/configure-app.ts
  src/server/**                  ← apps/web/src/server/** 복사 (define-route·session 은 교체)
  src/server/http/{api-exception.filter, zod-params, public.decorator, user-id.decorator, session.guard, cron.guard}.ts
  src/server/db.provider.ts · src/server/env.ts
  src/features/<d>/server/**     ← apps/web/src/features/<d>/server/** 복사
  src/features/<d>/<d>.controller.ts · <d>.module.ts
  src/features/auth/server/device-cookie.ts
  src/testing/create-test-app.ts
  src/features/<d>/<d>.e2e.test.ts

apps/web/                        (Task 9)
  삭제: src/app/api/**, src/app/auth/restore/**, src/server/**, src/features/*/server/**
  수정: next.config.ts(rewrites), .env.example, package.json
```

## 라우트 → 컨트롤러 배정

서비스는 route.ts 가 import 하던 함수를 그대로 부른다. `public` 은 `@Public()`, `501` 은 `throw new ApiError('NOT_IMPLEMENTED')` 유지.

| 컨트롤러 (Task) | 경로 · 메서드 |
| --- | --- |
| `auth` (3) | `api/v1/auth/otp/send` POST public · `auth/otp/verify` POST public(쿠키 심기) · `auth/logout` POST public(쿠키 지우기) · `auth/handoff` POST · `auth/handoff/redeem` POST public · `api/v1/me` GET,PATCH · `api/v1/push-tokens` POST public · `api/dev/login` POST · `auth/restore` GET |
| `store` (4) | `api/v1/stores` POST,GET(501) · `stores/:storeId` GET,PATCH · `stores/:storeId/settings` GET · `stores/:storeId/headcount-declarations` POST,GET · `stores/:storeId/qr` GET · `stores/:storeId/qr/rotate` POST · `stores/:storeId/qr-design` GET,PUT · `stores/:storeId/qr-design/logo` GET(바이트),PUT,DELETE · `stores/:storeId/dashboard` GET · `api/v1/places/search` GET · `api/v1/business-registrations/verify` POST |
| `staff` (5) | `stores/:storeId/members` GET · `members/:memberId` GET,PATCH · `members/:memberId/events` GET · `members/:memberId/employment-terms` POST,GET · `stores/:storeId/invitations` POST,GET(501) · `invitations/:invitationId` DELETE(501) · `api/v1/invitations/:token` GET public · `invitations/:token/accept` POST public(쿠키 심기) |
| `attendance` (6) | `api/v1/attendance/current` GET · `attendance/me` GET · `attendance/punch-preview` GET · `attendance/punch` POST(Idempotency-Key) · `attendance/break/start` POST · `attendance/break/end` POST · `api/v1/attendances/:attendanceId` GET,PATCH · `attendances/:attendanceId/breaks` PUT · `attendances/:attendanceId/correction-requests` POST · `attendances/:attendanceId/revisions` GET(501) · `api/v1/correction-requests/:requestId/{approve,reject,cancel}` POST · `stores/:storeId/attendances` GET,POST · `stores/:storeId/correction-requests` GET |
| `labor` (7) | `api/v1/labor-reviews/:reviewId` PATCH · `api/v1/labor-rules/current` GET · `stores/:storeId/labor-reviews` GET · `stores/:storeId/members/:memberId/labor-reviews` GET |
| `payroll` (7) | `stores/:storeId/payroll/preview` GET · `stores/:storeId/payroll/export` GET(CSV) · `api/v1/attendance/me/payroll` GET |
| `payslip` (7) | `api/v1/payslips/:payslipId` GET,PATCH · `payslips/:payslipId/lines` POST · `payslips/:payslipId/lines/:lineId` PUT,DELETE · `payslips/:payslipId/send` POST · `payslips/:payslipId/view` POST · `stores/:storeId/payslips` GET · `stores/:storeId/payslips/send` POST · `api/v1/attendance/me/payslips` GET |
| `jobs` (8) | `api/internal/jobs/:job` GET,POST (CronGuard) |

(`stores/...`, `members/...` 는 `api/v1/stores/:storeId/...` 를 줄인 것)

---

### Task 1: `packages/domain` 으로 공용 코드 빼기

**Files:**
- Create: `packages/domain/{package.json,tsconfig.json,vitest.config.ts}`
- Move (`git mv`, 테스트 포함): 파일 지도의 `packages/domain` 항목 전부. 대상 도메인: `attendance auth dashboard dev labor payroll payslip push qr-card staff store` 중 `schema.ts`·`model/` 이 있는 것
- Modify: `apps/web` 에서 위 파일을 import 하던 곳 전부, `apps/web/next.config.ts`(`transpilePackages` 에 `@chulgeunkok/domain`), `apps/web/package.json`(의존성 `"@chulgeunkok/domain": "workspace:*"`), `apps/web/src/server/http/api-error.ts`(코드 목록 import 경로)

**Interfaces:**
- Produces: `@chulgeunkok/domain/<d>/schema`, `@chulgeunkok/domain/<d>/model/<file>`, `@chulgeunkok/domain/common/schema`, `@chulgeunkok/domain/common/format-time`, `@chulgeunkok/domain/error-codes` (`ERROR_CODES`, `type ErrorCode` — 이름 그대로)

- [ ] **Step 1:** `packages/domain/package.json` — `"type": "module"`, `"exports": { "./*": "./src/*.ts" }`, 스크립트 `typecheck: tsc --noEmit`, `test: vitest run`. 의존성 `zod`(web 과 같은 버전), `@chulgeunkok/db: workspace:*`(타입만). tsconfig 는 `packages/db` 와 같은 엄격 옵션 + `noUncheckedIndexedAccess`
- [ ] **Step 2:** `git mv` 로 옮기고, 옮긴 파일 안의 `@/features/<d>/model/..`·`@/shared/schema/common`·`@/shared/lib/format-time` import 를 패키지 안 상대 경로로 바꾼다
- [ ] **Step 3:** web 쪽 import 일괄 치환 — `@/features/<d>/schema` → `@chulgeunkok/domain/<d>/schema`, `@/features/<d>/model/` → `@chulgeunkok/domain/<d>/model/`, `./model/`·`../model/` 상대 import 도 포함, `@/shared/schema/common` → `@chulgeunkok/domain/common/schema`, `@/shared/lib/format-time` → `@chulgeunkok/domain/common/format-time`, `@/server/http/error-codes` → `@chulgeunkok/domain/error-codes`
- [ ] **Step 4:** 확인
  Run: `pnpm install && pnpm --filter @chulgeunkok/domain test && pnpm --filter @chulgeunkok/domain typecheck && pnpm --filter @chulgeunkok/web typecheck && pnpm --filter @chulgeunkok/web test`
  Expected: 모두 PASS, 옮기기 전과 테스트 개수 합이 같다 (`apps/web` 의 `rg -l "@/features/[a-z-]+/(model|schema)" src` 결과 0)
- [ ] **Step 5:** 커밋 `refactor: 화면·서버 공용 스키마·모델·에러 코드를 packages/domain 으로 옮긴다`

---

### Task 2: `apps/api` 뼈대와 공통 HTTP 계층

**Files:**
- Create: `apps/api/{package.json,tsconfig.json,vitest.config.ts,.env.example}`, `src/main.ts`, `src/app.module.ts`, `src/configure-app.ts`, `src/server/db.provider.ts`, `src/server/env.ts`, `src/server/http/{api-exception.filter,zod-params,public.decorator,user-id.decorator,session.guard,cron.guard}.ts` + 각 `.test.ts`, `src/testing/create-test-app.ts`
- Copy: `apps/web/src/server/**` → `apps/api/src/server/**`(테스트 포함), `apps/web/src/features/*/server/**` → `apps/api/src/features/*/server/**`(테스트 포함). 단 `server/http/define-route.ts`·`define-route.test.ts`·`server/db.ts` 는 복사하지 않는다
- Modify(복사본): `src/server/auth/session.ts`(Express `Request`), `src/features/auth/server/device.ts`(`setDeviceCookie`·`clearDeviceCookie` 제거 — Task 3 의 `device-cookie.ts` 로)

**Interfaces:**
- Consumes: Task 1 의 `@chulgeunkok/domain/*`
- Produces:
  - `DB: unique symbol`, `dbProvider` (`src/server/db.provider.ts`) — `createDbClient()` 결과를 제공
  - `getAppOrigin(): string` (`src/server/env.ts`) — `APP_ORIGIN` 또는 개발 기본 `http://localhost:3020`, production 에서 없으면 throw
  - `getSessionUserId(req: Request, database: DbClient): Promise<string>`, `findSessionUserId(req: Request, database: DbClient): Promise<string | null>` — 로직은 web 과 같음, 쿠키는 `req.cookies`
  - `Public(): MethodDecorator & ClassDecorator`, `UserId(): ParameterDecorator`(string)
  - `SessionGuard` — `@Inject(Reflector)`, `@Inject(DB)`; public 이 아니면 `req.userId` 를 채우고 아니면 `ApiError('UNAUTHENTICATED')`
  - `CronGuard` — `isAuthorizedCronRequest(req.headers.authorization ?? null)` 실패 시 `ApiError('UNAUTHENTICATED')`
  - `ZodBody<T>(schema: ZodType<T>): ParameterDecorator`, `ZodQuery<T>(schema: ZodType<T>): ParameterDecorator`
  - `ApiExceptionFilter` (전역)
  - `configureApp(app: NestExpressApplication): void` — `cookie-parser`, JSON 한도 1MB(`app.useBodyParser('json', { limit: '1mb' })`), 전역 필터, `SessionGuard` 는 `AppModule` 의 `APP_GUARD`
  - `createTestApp(): Promise<{ app: INestApplication; db: PrismaClient; request: () => supertest.Agent; cookieFor: (userId: string) => Promise<string>; close: () => Promise<void> }>` — `createTestDb()` 로 `DB` 를 override, `configureApp` 적용. `cookieFor` 는 `registerDevice` 로 기기를 만들고 `ck_device=<token>` 을 돌려준다

- [ ] **Step 1:** `package.json`(`@chulgeunkok/api`, 스크립트 `dev: tsx watch src/main.ts`, `typecheck: tsc --noEmit`, `test: vitest run`), tsconfig(`experimentalDecorators: true`, `paths: { "@/*": ["./src/*"] }`), vitest(`vite-tsconfig-paths`, `environment: 'node'`, `setupFiles` 에서 `reflect-metadata` import)
- [ ] **Step 2:** 복사 후 `pnpm --filter @chulgeunkok/api test` 로 복사한 서비스·인프라 테스트가 그대로 도는지 확인 (`next/server` import 가 남은 파일은 Modify 목록 두 개뿐이어야 한다)
  Expected: 복사한 테스트 PASS (web 과 같은 개수에서 `define-route.test.ts` 와 route.test 2개 제외)
- [ ] **Step 3: 공통 계층 실패 테스트 작성** — `src/server/http/http-contract.e2e.test.ts`. 테스트용 컨트롤러(`TestController`, 경로 `api/v1/__test`)를 `createTestApp` 에 붙여서:
  - `it('세션이 없으면 401 UNAUTHENTICATED')` → 401, `body.error.code === 'UNAUTHENTICATED'`
  - `it('ck_device 쿠키면 userId 를 넘긴다')` / `it('Authorization Bearer 기기 토큰도 받는다')`
  - `it('body 검증 실패는 400 VALIDATION_FAILED, details 는 flatten 결과')`
  - `it('JSON 아닌 본문은 400, message 는 "요청 본문이 올바른 JSON이 아니에요."')`
  - `it('본문 없이 보내도 400 VALIDATION_FAILED')` (Review Focus 1)
  - `it('?a=1&a=2 는 a=2 로 검증된다')` (Review Focus 2)
  - `it('ApiError 는 ERROR_CODES 의 상태·문구로 응답')` — `PUNCH_TOO_SOON`
  - `it('알 수 없는 예외는 500 INTERNAL')`
  - `it('POST 성공은 201 이 아니라 200')`
  - `it('없는 경로는 404 NOT_FOUND JSON')`, `it('틀린 메서드도 404 NOT_FOUND JSON')`
  - `it('1MB 넘는 본문은 400 VALIDATION_FAILED')`
  - `it('@Public() 라우트는 세션 없이 200')`
- [ ] **Step 4:** 실행 → FAIL 확인. Run: `pnpm --filter @chulgeunkok/api test -- http-contract`
- [ ] **Step 5:** 구현. 필터는 web `toErrorResponse` 와 같은 분기(ApiError → 상태·바디, ZodError → `VALIDATION_FAILED` + `flatten()`, Nest `NotFoundException` → `NOT_FOUND`, body-parser 오류(`type: 'entity.parse.failed' | 'entity.too.large'`) → `VALIDATION_FAILED` + 위 JSON 문구, 그 외 → `console.error('[api] unhandled error', e)` 후 `INTERNAL`). `ZodBody` 는 `req.is('application/json')` 이 아니거나 `content-length` 가 0 이면 JSON 오류로 throw, 아니면 `schema.parse(req.body)`. `ZodQuery` 는 `Object.fromEntries(new URL(req.originalUrl, 'http://x').searchParams)`. Nest 는 POST 기본 상태가 201 이라, 모든 `@Post()` 메서드에 `@HttpCode(200)` 을 붙인다 (Task 3~8 공통 규칙, `http-contract` 테스트가 대표로 고정)
- [ ] **Step 6:** 단위 테스트 — `cron.guard.test.ts`(비밀값 없음·틀림·맞음), `env.test.ts`(`it('production 에서 APP_ORIGIN 이 없으면 throw')`, `it('개발 기본값은 http://localhost:3020')`). `main.ts` 는 기동 시 `getAppOrigin()` 을 한 번 불러 검증하고 `PORT ?? 3021` 로 listen, `app.set('trust proxy', false)`
- [ ] **Step 7:** Run: `pnpm --filter @chulgeunkok/api test && pnpm --filter @chulgeunkok/api typecheck` → PASS
- [ ] **Step 8:** 커밋 2개 — `feat: apps/api 에 서버 코드를 복사하고 Nest 뼈대를 만든다` / `feat: Nest 공통 HTTP 계층(세션 가드·Zod 파라미터·에러 필터)을 기존 계약대로 맞춘다`

---

### Task 3: 인증 컨트롤러

**Files:**
- Create: `src/features/auth/server/device-cookie.ts`(+test), `src/features/auth/{auth.controller.ts,dev.controller.ts,restore.controller.ts,auth.module.ts,auth.e2e.test.ts}`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: Task 2 전부
- Produces: `setDeviceCookie(res: Response, token: string): void`, `clearDeviceCookie(res: Response): void` — `cookie.serialize` 결과를 `res.append('Set-Cookie', …)`. 옵션은 web `device.ts` 와 같은 값(`DEVICE_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60`)

- [ ] **Step 1: 실패 테스트** — `device-cookie.test.ts`:
  - `it('심기는 HttpOnly; Path=/; SameSite=Lax; Max-Age=34560000, Expires 없음')`, `it('production 이면 Secure')`, `it('지우기는 Max-Age=0; Path=/; HttpOnly')`
  `auth.e2e.test.ts`:
  - `it('otp/verify 성공은 { needsName } 과 ck_device 쿠키')` (`OtpCode` 를 직접 시드한다. 코드 해시는 `otp-service.ts` 가 검증에 쓰는 함수로 만든다 — 기존 `otp-service.test.ts` 의 시드 방식을 따른다)
  - `it('logout 은 기기를 폐기하고 쿠키를 지운다')` → `{ ok: true }`, `Max-Age=0`, `deviceCredential.revokedAt` 설정됨
  - `it('auth/restore 는 307 로 APP_ORIGIN + next 로 보내고 쿠키를 심는다')`, `it('코드가 틀려도 307, 쿠키 없음')`, `it('next 가 외부 주소면 safeRestorePath 기본 경로로')`
  - `it('dev/login 은 production 에서 404, DEV_AUTH≠1 이면 409 DEV_AUTH_DISABLED, as 가 있으면 204 + dev_user_id 쿠키')`
  - `it('push-tokens 는 Bearer 기기 토큰이 없으면 web 과 같은 에러')`
  - `it('me GET 은 세션 사용자')`
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현 — 표의 `auth` 줄. 쿠키가 필요한 핸들러만 `@Res({ passthrough: true }) res: Response`. restore 는 `@Redirect` 대신 `res.redirect(307, getAppOrigin() + next)`. dev/login 쿠키 지우기는 `Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/` (Next `cookies.delete` 와 같은 결과). user-agent 는 `req.headers['user-agent'] ?? null`
- [ ] **Step 4:** Run: `pnpm --filter @chulgeunkok/api test -- auth` → PASS
- [ ] **Step 5:** 커밋 `feat: 인증·기기 세션 API 를 Nest 컨트롤러로 옮긴다`

---

### Task 4: 매장·QR 컨트롤러

**Files:** Create `src/features/store/{store.controller.ts,qr.controller.ts,store.module.ts,store.e2e.test.ts}`, Modify `src/app.module.ts`

**Interfaces:** Consumes Task 2 (`ZodBody`·`ZodQuery`·`UserId`·`DB`·`getAppOrigin`)

- [ ] **Step 1: 실패 테스트** (`store.e2e.test.ts`)
  - `it('QR 조회 링크는 APP_ORIGIN 으로 시작한다')` — `APP_ORIGIN=https://kok.test` 로 두고 응답의 링크가 `https://kok.test/` 로 시작, `localhost:3021` 포함 안 함 (Review Focus 5). `qr/rotate`·`POST stores` 도 같은 단언
  - `it('로고 PUT 은 280KB data URL 을 받는다')`
  - `it('로고 GET 은 바이트·content-type·cache-control: no-store')` (Review Focus 4)
  - `it('다른 매장 사장님은 403 FORBIDDEN 바디')`
  - `it('GET stores 는 501 NOT_IMPLEMENTED')`
- [ ] **Step 2:** FAIL 확인
- [ ] **Step 3:** 구현 — 표의 `store` 줄. `origin: getAppOrigin()`(요청 origin 대체값 없음). 로고 GET 은 `@Res()` 로 `res.type(mime).set('cache-control','no-store').send(Buffer)`
- [ ] **Step 4:** Run `pnpm --filter @chulgeunkok/api test -- store` → PASS
- [ ] **Step 5:** 커밋 `feat: 매장·QR API 를 Nest 컨트롤러로 옮긴다`

---

### Task 5: 직원·초대·근로조건 컨트롤러

**Files:** Create `src/features/staff/{staff.controller.ts,invitation.controller.ts,staff.module.ts,staff.e2e.test.ts}`, Modify `src/app.module.ts`

- [ ] **Step 1: 실패 테스트**
  - `it('초대 생성 링크는 APP_ORIGIN 기준')`
  - `it('초대 수락은 새 사용자에게 ck_device 쿠키를 심는다')`, `it('이미 세션이 있으면 쿠키를 새로 심지 않는다')` (web route 의 `if (deviceToken)` 분기 그대로)
  - `it('직원 비활성화 시 근무 중이면 409 MEMBER_HAS_OPEN_ATTENDANCE')`
  - `it('근로조건 POST 최저임금 미달은 409 MINIMUM_WAGE_CONFIRM_REQUIRED')`
- [ ] **Step 2:** FAIL → **Step 3:** 표의 `staff` 줄 구현 → **Step 4:** `pnpm --filter @chulgeunkok/api test -- staff` PASS
- [ ] **Step 5:** 커밋 `feat: 직원·초대·근로조건 API 를 Nest 컨트롤러로 옮긴다`

---

### Task 6: 근태 컨트롤러

**Files:** Create `src/features/attendance/{attendance.controller.ts,attendances.controller.ts,correction.controller.ts,attendance.module.ts,attendance.e2e.test.ts}`, Modify `src/app.module.ts`

- [ ] **Step 1: 실패 테스트**
  - `it('punch 에 Idempotency-Key 가 없으면 400, message "Idempotency-Key 헤더가 필요해요."')`
  - `it('같은 키로 다시 punch 하면 같은 응답, 다른 body 면 IDEMPOTENCY_KEY_REUSED')`
  - web 의 `app/api/v1/attendances/[attendanceId]/breaks/route.test.ts`, `app/api/v1/stores/[storeId]/attendances/route.test.ts` 케이스를 supertest 로 옮긴 것 (케이스 이름 그대로)
  - `it('revisions 는 501')`
- [ ] **Step 2:** FAIL → **Step 3:** 표의 `attendance` 줄 구현 (`@Headers('idempotency-key')` 를 `IdempotencyKey` 스키마로 `safeParse`) → **Step 4:** `pnpm --filter @chulgeunkok/api test -- attendance` PASS
- [ ] **Step 5:** 커밋 `feat: 근태·정정 API 를 Nest 컨트롤러로 옮긴다`

---

### Task 7: 노무·정산·임금명세서 컨트롤러

**Files:** Create `src/features/{labor,payroll,payslip}/{<d>.controller.ts,<d>.module.ts,<d>.e2e.test.ts}`, Modify `src/app.module.ts`

- [ ] **Step 1: 실패 테스트**
  - `it('정산 export 는 web 과 같은 content-type·content-disposition 의 CSV')` — 헤더 값은 web `payroll/export/route.ts` 에서 그대로 복사 (Review Focus 4), `detail=1` 이면 상세 CSV
  - `it('명세서 보내기 후 PATCH 는 web 과 같은 상태 충돌 에러')`
  - `it('labor-rules/current 는 현재 규칙')`
- [ ] **Step 2:** FAIL → **Step 3:** 표의 `labor`·`payroll`·`payslip` 줄 구현. CSV 는 `@Res()` 로 `res.set(headers).send(body)` → **Step 4:** `pnpm --filter @chulgeunkok/api test -- labor payroll payslip` PASS
- [ ] **Step 5:** 커밋 `feat: 노무·정산·임금명세서 API 를 Nest 컨트롤러로 옮긴다`

---

### Task 8: 배치 컨트롤러 · 빌드 · 실행 스크립트

**Files:** Create `src/jobs/{jobs.controller.ts,jobs.module.ts,jobs.e2e.test.ts}`, `apps/api/tsup.config.ts`; Modify `apps/api/package.json`, 루트 `package.json`

- [ ] **Step 1: 실패 테스트**
  - `it('CRON_SECRET 이 없으면 401')`, `it('틀린 Bearer 는 401')`, `it('맞으면 { job, ...결과 } 200, GET·POST 둘 다')`, `it('모르는 job 은 404 NOT_FOUND')`
- [ ] **Step 2:** FAIL → **Step 3:** 구현 — web `jobs/[job]/route.ts` 의 `JOBS` 표·로그 그대로, `@UseGuards(CronGuard)` + `@Public()`(세션 가드 건너뜀) → **Step 4:** PASS
- [ ] **Step 5:** 빌드 — `tsup.config.ts`: entry `src/main.ts`, `format: 'esm'`, `platform: 'node'`, `noExternal: [/^@chulgeunkok\//]`, `external: ['@prisma/client', '@electric-sql/pglite', 'pglite-prisma-adapter']`. 스크립트 `build: tsup`, `start: node dist/main.js`
  Run: `pnpm --filter @chulgeunkok/api build && APP_ORIGIN=http://localhost:3020 DATABASE_URL=<로컬 값> node apps/api/dist/main.js` 후 `curl -s localhost:3021/api/v1/me` → `{"error":{"code":"UNAUTHENTICATED",...}}`
- [ ] **Step 6:** 루트 `package.json` — `dev: pnpm --parallel --filter @chulgeunkok/web --filter @chulgeunkok/api dev`, `build` 에 api 포함
- [ ] **Step 7:** 커밋 `feat: 배치 API 를 Nest 로 옮기고 api 빌드·실행 스크립트를 추가한다`

---

### Task 9: web 전환 (서버 코드 삭제 + 프록시)

**Files:**
- Delete: `apps/web/src/app/api/**`, `apps/web/src/app/auth/restore/**`, `apps/web/src/server/**`, `apps/web/src/features/*/server/**`
- Modify: `apps/web/next.config.ts`, `apps/web/.env.example`, `apps/web/package.json`, `apps/api/.env.example`

- [ ] **Step 1: 동기화 확인** — 이 브랜치 시작 뒤 main 에서 web 서버 코드가 바뀌었으면 먼저 api 복사본에 반영
  Run: `git fetch && git diff <브랜치 시작 커밋>..origin/main --stat -- apps/web/src/server apps/web/src/features/*/server apps/web/src/app/api`
  Expected: 변경 없음, 있으면 반영 후 커밋
- [ ] **Step 2:** 삭제 후 `next.config.ts` 에 `rewrites: async () => [{ source: '/api/:path*', destination: \`${API_ORIGIN}/api/:path*\` }, { source: '/auth/restore', destination: \`${API_ORIGIN}/auth/restore\` }]` (`API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3021'`). `serverExternalPackages` 에서 쓰지 않게 된 항목과 `@chulgeunkok/db` 의존성은 web 에 남은 import 가 없을 때만 지운다
- [ ] **Step 3:** env 정리 — 서버 키 전부 `apps/api/.env.example` 로 (APP_ORIGIN 기본값 `http://localhost:3020` 으로 고침), web 은 `API_ORIGIN` 만
- [ ] **Step 4:** Run: `pnpm typecheck && pnpm test` → PASS, `rg -n "next/server" apps/web/src` → 결과 0
- [ ] **Step 5: 수동 확인** — `pnpm dev` 후 브라우저(또는 앱 WebView)로 web 3020 접속, `/dev` 에서 직원 로그인 → 출근 → 퇴근. 확인: 네트워크 응답이 200 JSON, 응답 헤더 `Set-Cookie` 가 web 출처로 저장됨, 사장님 QR 화면 링크가 `localhost:3020` 기준 (Review Focus 5)
- [ ] **Step 6:** 커밋 `feat: web 의 API·배치 코드를 지우고 /api 를 Nest 로 프록시한다`

---

### Task 10: 문서·규칙 갱신

**Files:** Modify `README.md`, `docs/readme/src/architecture.html` → `docs/readme/architecture.png` 재생성, `CLAUDE.md`, `.cursor/rules/{api-routes,project-architecture,technical-stack,testing,security-env}.mdc`, `docs/specs/README.md`(구현 위치 문장만)

- [ ] **Step 1:** 구조도 — web 상자에서 API·features·배치를 빼고 `apps/api · NestJS` 상자를 새로(컨트롤러 → features/*/server → PostgreSQL·외부 서비스, 스케줄러 → jobs). web → api 화살표 라벨 `rewrites /api/*`. `docs/readme/src/render.sh architecture` 로 PNG 재생성 후 이미지를 열어 겹침 없는지 확인
- [ ] **Step 2:** README 모노레포 트리·환경 변수·배치 절에 `apps/api`, `packages/domain`, `API_ORIGIN`, `pnpm dev` 가 두 서버를 띄운다는 것 반영
- [ ] **Step 3:** 규칙 — `api-routes.mdc` 를 "컨트롤러 + `ZodBody`/`ZodQuery` + `@Public()` + `(db, input)` 서비스 + `@HttpCode(200)`" 로, `testing.mdc` 에 `createTestApp` e2e 패턴, `technical-stack.mdc`·`project-architecture.mdc`·`CLAUDE.md` 구조 요약, `security-env.mdc` 에 `APP_ORIGIN` 필수·`trust proxy` 끔
- [ ] **Step 4:** Run: `pnpm typecheck && pnpm test` → PASS
- [ ] **Step 5:** 커밋 `docs: Nest 분리에 맞춰 README·구조도·규칙을 갱신한다`
