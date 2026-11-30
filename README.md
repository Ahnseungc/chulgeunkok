<p align="center">
  <img src="docs/readme/hero.png" width="100%" alt="출근콕. QR 기반 소규모 매장 근태관리 SaaS. 스티커 하나로 찍는 출퇴근" />
</p>

<p align="center">
  <img src="docs/readme/01-qr-clock-in.png" width="100%" alt="01 QR 출퇴근. QR 찍고 버튼 하나" />
</p>

<p align="center">
  <img src="docs/readme/02-live-status.png" width="100%" alt="02 실시간 근무 현황. 지금 누가 일하는지 한눈에" />
</p>

<p align="center">
  <img src="docs/readme/03-payroll.png" width="100%" alt="03 근무시간 집계와 월말 정산. 월말 정산은 CSV 한 번" />
</p>

<p align="center">
  <img src="docs/readme/04-allowances.png" width="100%" alt="04 예상 기본급, 주휴수당, 가산수당. 기본급 따로, 수당 따로" />
</p>

<p align="center">
  <img src="docs/readme/05-labor-guide.png" width="100%" alt="05 노무 의무 안내. 놓치기 쉬운 노무 의무를 먼저" />
</p>

<p align="center">
  <img src="docs/readme/06-payslip.png" width="100%" alt="06 임금명세서. 확인하고 보내면 명세서 교부 끝" />
</p>

## 구조

### 시스템 구조도

<p align="center">
  <img src="docs/readme/architecture.png" width="100%" alt="시스템 구조도. RN 셸이 WebView 로 Next.js 화면을 띄우고, web 이 /api 를 NestJS api 로 넘기면 컨트롤러·배치가 features/*/server 를 거쳐 PostgreSQL 과 FCM·카카오·국세청에 닿는다" />
</p>

| 브릿지 메시지 | 방향 | 용도 |
| --- | --- | --- |
| `OPEN_SCANNER` | 웹 → 앱 | 네이티브 QR 스캐너 열기 |
| `SCAN_REJECTED` | 앱 → 웹 | 스캔한 QR이 앱 경로가 아님 |
| `DEVICE_REGISTERED` | 웹 → 앱 | 1회용 교환 코드를 앱 기기 토큰으로 바꿔 보안 저장소에 보관 |
| `REQUEST_LOCATION` / `LOCATION` | 웹 ↔ 앱 | 출근 위치를 네이티브로 받아 넘김 (권한은 한 번만) |
| `SAVE_FILE` | 웹 → 앱 | QR 카드 PDF·PNG를 공유 시트로 저장 |

### 모노레포

```
chulgeunkok/
├─ apps/
│  ├─ web/                     Next.js 15 · React 19 — 화면만 (포트 3020), /api·/auth/restore 는 api 로 rewrites
│  │  └─ src/
│  │     ├─ app/               라우트 (me·owner·invite·p)
│  │     ├─ features/<도메인>/  ui/
│  │     └─ shared/
│  ├─ api/                     NestJS 11 — /api/v1 + 배치 (포트 3021)
│  │  └─ src/
│  │     ├─ features/<도메인>/  *.controller.ts · *.module.ts · server/ (서비스)
│  │     ├─ jobs/              /api/internal/jobs (CRON_SECRET)
│  │     └─ server/            세션·크론 가드, ApiError, 외부 연동
│  └─ mobile/                  Expo 58 · RN 0.88 — WebView 셸, 스캐너·위치·푸시·파일
├─ packages/
│  ├─ db/                      Prisma 스키마 · 마이그레이션 · 제약 검증 스크립트
│  ├─ domain/                  web·api 공용 zod 스키마 · model · 에러 코드
│  └─ app-bridge/              웹 ↔ 앱 메시지 타입 (zod)
└─ docs/                       PRD v0.4 · 도메인별 스펙 (docs/specs/*)
```

### ERD

<p align="center">
  <img src="docs/readme/erd.png" width="100%" alt="ERD. User 와 Store 를 잇는 Membership 을 중심으로 근로조건·근태·노무 안내·임금명세서·알림 테이블이 붙는다" />
</p>

### 테이블 정의

<p align="center">
  <img src="docs/readme/schema-1.png" width="100%" alt="테이블 정의 1. 사용자·인증·매장 테이블의 주요 컬럼과 규칙" />
</p>

<p align="center">
  <img src="docs/readme/schema-2.png" width="100%" alt="테이블 정의 2. 근로조건·근태 테이블의 주요 컬럼과 규칙" />
</p>

<p align="center">
  <img src="docs/readme/schema-3.png" width="100%" alt="테이블 정의 3. 노무·알림·임금명세서 테이블의 주요 컬럼과 규칙" />
</p>

그림 원본은 `docs/readme/src/*.html`. 스키마가 바뀌면 HTML 을 고치고 `docs/readme/src/render.sh` 로 PNG 를 다시 만든다 (Chrome 필요).

### Prisma 밖 DB 제약 (raw SQL)

Prisma가 표현하지 못하는 제약은 `packages/db/prisma/migrations/0001_constraints` 이후 마이그레이션에 raw SQL로 둔다. `pnpm db:verify`로 확인한다.

| 종류 | 대상 | 내용 |
| --- | --- | --- |
| 부분 유니크 | `Attendance(membershipId) WHERE status='OPEN'` | 직원당 근무 중 1건 |
| | `AttendanceBreak(attendanceId) WHERE endAt IS NULL` | 근무당 열린 휴게 1개 |
| | `StoreQrToken(storeId) WHERE revokedAt IS NULL` | 매장당 활성 QR 1개 |
| | `CorrectionRequest(attendanceId) WHERE status='PENDING'` | 근무당 대기 정정 1개 |
| | `Payslip(membershipId, periodStart) WHERE status='DRAFT'` | 기간당 초안 1개 |
| | `Store(placeProvider, placeId) WHERE status<>'CLOSED'` | 운영 중 매장끼리 같은 장소 중복 금지 |
| 기간 겹침 금지 | `EmploymentTerms` | `EXCLUDE USING gist (membershipId =, tstzrange(effectiveFrom, effectiveTo) &&)` |
| CHECK | `Store` | 정산 시작일 1~28, 지급일 1~31, 사업자번호 10자리, 장소 제공자·ID 짝 |
| | `Attendance` | 퇴근 > 출근, `CLOSED`면 퇴근 시각 필수 |
| | `AttendanceBreak` | 종료 ≥ 시작 |
| | `EmploymentTerms` | 시급 > 0, 종료 > 시작, 주휴 요일 0~6, 계약 종료 ≥ 시작 |
| | `EmploymentTermsSchedule` | 요일 0~6, 시작 분 0~1439 |
| | `StoreInvitation` | `kind='REREGISTER'` ⇔ `memberId` 있음 |
| | `LaborRuleSet` | 최저시급 > 0 |

## 앱 푸시 (FCM)

환경 변수 `GOOGLE_SERVICES_JSON`(Android `google-services.json` 경로), `GOOGLE_SERVICE_INFO_PLIST`(iOS `GoogleService-Info.plist` 경로)를 주면 Firebase 플러그인이 켜진다. 없으면 푸시 없이 기존처럼 동작한다.
개발 빌드: `cd apps/mobile && GOOGLE_SERVICES_JSON=./google-services.json GOOGLE_SERVICE_INFO_PLIST=./GoogleService-Info.plist npx expo prebuild --clean`
실행: `WEB_ORIGIN=http://<PC LAN IP>:3020 npx expo run:android` (또는 `run:ios`). Expo Go 에서는 푸시가 꺼진다. 두 파일은 `.gitignore` 대상이다.

## QR 카드 저장 (앱)

QR 카드 PDF·PNG 받기는 웹 `SAVE_FILE` 브릿지로 앱에 파일을 넘겨 공유 시트로 저장한다. `expo-file-system`, `expo-sharing` 네이티브 모듈이 들어갔으므로 기존 개발 빌드는 `npx expo prebuild` 후 다시 빌드해야 한다 (OTA 만으로는 안 된다).

## 배치

`/api/internal/jobs/[job]` 를 api 서버(`apps/api`)에 `Authorization: Bearer $CRON_SECRET` 로 호출한다. 스케줄러는 web 프록시가 아니라 api(3021 또는 배포 주소)를 직접 호출한다. Next 외부 rewrites 프록시의 기본 타임아웃(30초)에 걸릴 수 있어서다. 스케줄러(KST 기준)는 레포 밖에서 건다. 레포에는 vercel.json 크론 설정이 없다.

| job | 시각 | 내용 |
| --- | --- | --- |
| `daily-reviews` | 매일 06:00 | 결근 의심 + 최근 근무 재평가 |
| `payslip-drafts` | 매일 06:10 (UTC cron `10 21 * * *`) | 끝난 최근 3개 정산 기간 임금명세서 초안·정정본, `daily-reviews` 뒤에 돈다 |
| `shift-reminders` | 5분마다 (`*/5 * * * *`) | 출근·퇴근 10분 전·정시 푸시 (docs/specs/notifications) |

## 실행

`pnpm dev` 가 web(3020)과 api(3021) 두 서버를 같이 띄운다. 브라우저·앱은 web 만 본다. web 은 `/api/*` 와 `/auth/restore` 를 api 로 넘긴다.

## 환경 변수

- `API_ORIGIN` (web, `apps/web/.env.example`): api 출처. 기본 `http://localhost:3021`. `next.config.ts` rewrites 가 읽고 `next build` 때 굳는다.
- 빌드 산출물(`apps/api/dist`)은 `NODE_ENV=production` 으로 고정된다. 실행 시 NODE_ENV 를 따로 주지 않아도 production 보호(APP_ORIGIN 필수, DEV_AUTH 무시 등)가 켜진다.
- `APP_ORIGIN` (api): 화면 출처. QR·초대 링크·리다이렉트 기준. production 에서 없으면 api 가 기동하지 않는다. 개발 기본 `http://localhost:3020`.
- `PUSH_PROVIDER` (api): `dev`(로그만) | `fcm`. 기본 `dev`.
- `FIREBASE_SERVICE_ACCOUNT` (api): `fcm`일 때 서비스 계정 JSON 한 줄. 시크릿.
- `GOOGLE_SERVICES_JSON`, `GOOGLE_SERVICE_INFO_PLIST` (앱 빌드): 위 "앱 푸시 (FCM)" 참고.
- `QR_TOKEN_ENC_KEY` (api, QR 카드): QR 원문 암호화 키(AES-256-GCM, 32바이트 base64). `openssl rand -base64 32` 로 만든다. production 필수이며 없으면 QR 발급이 `INTERNAL` 로 실패한다. 잃어버리거나 바꾸면 저장된 암호문을 못 풀어 모든 매장이 QR을 재발급해야 한다. 시크릿.

api 변수의 값 예시는 `apps/api/.env.example`, web 은 `apps/web/.env.example`.
