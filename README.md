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

```mermaid
flowchart LR
  subgraph Device["직원·사장님 폰"]
    direction TB
    Shell["apps/mobile<br/>Expo · RN 셸<br/>QR 스캐너 · 위치 · 푸시 · 파일 저장"]
    WV["WebView<br/>(apps/web 화면)"]
    Shell <-->|"@chulgeunkok/app-bridge<br/>postMessage · zod 검증"| WV
  end

  Browser["사장님 PC 브라우저"]

  subgraph Web["apps/web · Next.js 15"]
    direction TB
    Pages["App Router 화면<br/>/me · /owner · /invite · /p"]
    API["Route Handlers<br/>/api/v1/*"]
    Jobs["/api/internal/jobs/[job]<br/>Bearer CRON_SECRET"]
    Features["src/features/*<br/>attendance · labor · payroll · payslip<br/>qr-card · staff · store · auth · push"]
    Pages --> API --> Features
    Jobs --> Features
  end

  DB[("PostgreSQL<br/>packages/db · Prisma 6")]
  Cron["외부 스케줄러 (KST)"]
  FCM["Firebase Cloud Messaging"]
  Kakao["카카오 장소 검색"]
  NTS["국세청 사업자 상태조회"]

  WV --> Pages
  Browser --> Pages
  Features --> DB
  Cron --> Jobs
  Features -->|"PUSH_PROVIDER=fcm"| FCM --> Shell
  Features --> Kakao
  Features --> NTS
```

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
│  ├─ web/                     Next.js 15 · React 19 — 화면 + API + 배치
│  │  └─ src/
│  │     ├─ app/               라우트 (me·owner·invite·p·api/v1·api/internal)
│  │     ├─ features/<도메인>/  schema.ts(zod) · server/ · ui/
│  │     └─ shared/
│  └─ mobile/                  Expo 58 · RN 0.88 — WebView 셸, 스캐너·위치·푸시·파일
├─ packages/
│  ├─ db/                      Prisma 스키마 · 마이그레이션 · 제약 검증 스크립트
│  └─ app-bridge/              웹 ↔ 앱 메시지 타입 (zod)
└─ docs/                       PRD v0.4 · 도메인별 스펙 (docs/specs/*)
```

### ERD

시각은 모두 UTC `timestamptz`, 날짜 계산·정산 기간 분할은 `Store.timezone` 기준. 금액은 원 단위 `Int`.

```mermaid
erDiagram
  User ||--o{ Membership : "소속"
  Store ||--o{ Membership : "구성원"
  User ||--o{ DeviceCredential : "등록 기기"
  DeviceCredential ||--o| PushToken : "FCM 토큰"
  User ||--o{ PushToken : ""
  User ||--o{ DeviceHandoffCode : "앱 세션 교환"

  Store ||--o{ StoreQrToken : "QR 토큰"
  Store ||--o| StoreQrDesign : "QR 카드 디자인"
  Store ||--o{ StoreInvitation : "초대"
  Membership |o--o{ StoreInvitation : "재등록 대상"
  Store ||--o{ StoreHeadcountDeclaration : "규모 신고"
  Store ||--o{ Subscription : "구독"
  Membership ||--o{ MembershipEvent : "역할·상태 이력"

  Membership ||--o{ EmploymentTerms : "근로조건 버전"
  EmploymentTerms ||--o{ EmploymentTermsSchedule : "요일별 소정근무"

  Store ||--o{ Attendance : ""
  Membership ||--o{ Attendance : "근무"
  EmploymentTerms ||--o{ Attendance : "적용 조건"
  Attendance ||--o{ AttendanceBreak : "실제 휴게"
  Attendance ||--o{ CorrectionRequest : "정정 요청"
  Attendance ||--o{ AttendanceRevision : "변경 이력"
  CorrectionRequest |o--o{ AttendanceRevision : "승인 근거"

  Membership ||--o{ LaborReview : "노무 안내"
  Membership ||--o{ ShiftReminder : "출퇴근 알림"

  Store ||--o{ Payslip : ""
  Membership ||--o{ Payslip : "임금명세서"
  Payslip ||--o{ PayslipLine : "지급·공제 항목"

  User {
    string id PK
    string name
    string phone UK "E.164"
    string email UK
    string kakaoId UK
  }
  Store {
    string id PK
    string name
    string timezone "IANA, 기본 Asia/Seoul"
    int payPeriodStartDay "1~28"
    int payDay "1~31"
    string businessNumber "10자리"
    enum placeProvider "KAKAO"
    string placeId
    enum status "ACTIVE·SUSPENDED·CLOSED"
  }
  Membership {
    string id PK
    string storeId FK
    string userId FK
    enum role "OWNER·MANAGER·EMPLOYEE"
    enum permissions "PAYROLL_READ·TERMS_EDIT[]"
    enum status "ACTIVE·INACTIVE"
    datetime leftAt "보관 3년 기산점"
  }
  MembershipEvent {
    string id PK
    string membershipId FK
    string actorId FK
    enum type "ROLE·PERMISSIONS·DEACTIVATED·REACTIVATED"
    json before
    json after
  }
  DeviceCredential {
    string id PK
    string userId FK
    string tokenHash UK
    datetime revokedAt
  }
  PushToken {
    string id PK
    string deviceCredentialId FK,UK
    string userId FK
    string token UK
    string platform "ios·android"
  }
  DeviceHandoffCode {
    string id PK
    string userId FK
    string codeHash UK
    datetime expiresAt
    datetime usedAt
  }
  StoreQrToken {
    string id PK
    string storeId FK
    string tokenHash UK "SHA-256"
    string tokenCiphertext "AES-256-GCM"
    datetime revokedAt
  }
  StoreQrDesign {
    string storeId PK,FK
    enum layout "STAND·STICKER"
    string color
    string title "1~20자"
    string message "0~40자"
    bytes logo "200KB 이하"
  }
  StoreInvitation {
    string id PK
    string storeId FK
    string tokenHash UK
    enum kind "JOIN·REREGISTER"
    enum role
    string memberId FK
    datetime expiresAt
    datetime acceptedAt
  }
  StoreHeadcountDeclaration {
    string id PK
    string storeId FK
    enum band "UNDER_5·FIVE_OR_MORE·UNKNOWN"
    date effectiveFrom
  }
  Subscription {
    string id PK
    string storeId FK
    enum plan "PILOT·BASIC"
    enum status
    int billedActiveMembers
  }
  EmploymentTerms {
    string id PK
    string membershipId FK
    int version
    datetime effectiveFrom
    datetime effectiveTo "미포함"
    int hourlyWage "원"
    boolean scheduleVaries
    int weeklyHolidayWeekday "0=일~6=토"
    enum deductionType "NONE·3.3%·4대보험"
  }
  EmploymentTermsSchedule {
    string id PK
    string termsId FK
    int weekday
    int startMinute "자정 기준 분"
    int workMinutes
    int breakMinutes
  }
  Attendance {
    string id PK
    string storeId FK
    string membershipId FK
    string termsId FK
    datetime clockInAt
    datetime clockOutAt
    enum status "OPEN·CLOSED·MISSING_CLOCK_OUT·VOID"
    boolean clockInOutsideArea "표시용"
    boolean breakWaived
  }
  AttendanceBreak {
    string id PK
    string attendanceId FK
    datetime startAt
    datetime endAt
  }
  CorrectionRequest {
    string id PK
    string attendanceId FK
    string requesterId FK
    enum type "TIME·BREAK_WAIVED·MISSING_CLOCK_OUT"
    enum status "PENDING·APPROVED·REJECTED·CANCELED"
    string decidedById FK
  }
  AttendanceRevision {
    string id PK
    string attendanceId FK
    string actorId FK
    json before
    json after
    string correctionRequestId FK
  }
  LaborReview {
    string id PK
    string membershipId FK
    enum type "최저임금·휴게·주휴·연장·야간 등"
    enum status "OPEN·ACKNOWLEDGED·RESOLVED…"
    enum sourceType
    string sourceId "다형 참조, FK 없음"
    string ruleVersion
  }
  ShiftReminder {
    string id PK
    string membershipId FK
    enum kind "START_SOON·START_NOW·END_SOON·END_NOW"
    datetime scheduledAt
  }
  Payslip {
    string id PK
    string storeId FK
    string membershipId FK
    date periodStart
    int version "1=최초, 2~ 정정본"
    enum status "DRAFT·SENT·SUPERSEDED"
    int grossPay
    int totalDeduction
    int netPay
  }
  PayslipLine {
    string id PK
    string payslipId FK
    enum kind "EARNING·DEDUCTION"
    string code
    int calculatedAmount
    int amount
    string adjustReason
  }
```

관계 없이 따로 쓰는 테이블: `OtpCode`(휴대폰 인증번호 해시·시도 횟수), `IdempotencyKey`(출퇴근 재시도 시 같은 응답, 24시간), `LaborRuleSet`(연도별 최저임금·가산 비율 규칙 데이터).

### 테이블 정의

| 도메인 | 테이블 | 역할 | 쓰는 규칙 |
| --- | --- | --- | --- |
| 사용자·인증 | `User` | 사람 1명. 휴대폰·이메일·카카오 중 하나로 식별 | 전화번호 E.164 |
| | `DeviceCredential` | 등록된 기기 = 세션. 원문 토큰은 HttpOnly 쿠키에만 | 해시만 저장 |
| | `DeviceHandoffCode` | 웹 → RN 셸 기기 세션 교환용 1회용 코드 | 해시만 저장, 1회 사용 |
| | `OtpCode` | 휴대폰 인증번호 | 해시만 저장, 5회 초과 시 폐기 |
| | `PushToken` | 기기 1대당 FCM 토큰 1개 | 기기 삭제 시 함께 삭제 |
| 매장 | `Store` | 매장. 시간대·정산 시작일·지급일·사업자번호·카카오 장소 | 정산 시작일 변경은 다음 기간부터 |
| | `Membership` | 매장 ↔ 사람. 역할·위임 권한·재직 상태 | 매장당 사람 1명 1행 |
| | `MembershipEvent` | 역할·권한·퇴사·복귀 이력 | 추가만, 수정 금지 |
| | `StoreInvitation` | 직원 초대·기기 재등록 링크 | `REREGISTER`면 대상 Membership 필수 |
| | `StoreHeadcountDeclaration` | 사장님이 신고한 사업장 규모 이력 | 등록 직원 수를 상시근로자 수로 보지 않음 |
| | `Subscription` | 구독 기간·플랜 | 과금 인원은 청구 시 확정 |
| QR | `StoreQrToken` | 출퇴근 QR 토큰 | 매장당 활성 1개, 재조회용 암호문 |
| | `StoreQrDesign` | QR 카드 레이아웃·색·문구·로고 | QR 재발급해도 유지 |
| 근로조건 | `EmploymentTerms` | 시급·계약 기간·주휴 요일·공제 방식 | 버전 불변, 수정은 새 버전 |
| | `EmploymentTermsSchedule` | 요일별 소정 근무 (하루 1구간) | 자정 넘김 허용 |
| 근태 | `Attendance` | 근무 1건. 출근 시각에 유효한 근로조건을 고정 | 위치 밖 출근은 표시만, 차단 안 함 |
| | `AttendanceBreak` | 직원이 직접 남긴 실제 휴게 | 근무당 열린 휴게 1개 |
| | `CorrectionRequest` | 직원 정정 요청 → 관리자 승인·반려 | 근무당 대기 요청 1개 |
| | `AttendanceRevision` | 근태 변경 감사 로그 (승인·직접 수정 모두) | 추가만 |
| | `IdempotencyKey` | 출퇴근 재시도 중복 방지 | 같은 키 다른 body면 422 |
| 노무 | `LaborReview` | 최저임금·휴게·주휴·연장·야간 등 안내 | 같은 사유·규칙 버전은 1행 |
| | `LaborRuleSet` | 최저임금·가산 비율 규칙 | 코드 하드코딩 금지 |
| 알림 | `ShiftReminder` | 출퇴근 10분 전·정시 푸시 발송 기록 | 유니크로 중복 발송 차단 |
| 임금명세서 | `Payslip` | 정산 기간별 명세서. 보낼 때 이름·사번·시간·금액 스냅숏 | SENT·SUPERSEDED 불변, 기간당 DRAFT 1개 |
| | `PayslipLine` | 지급·공제 항목. 계산값과 최종 금액을 따로 저장 | 금액을 고치면 사유 필수 |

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

`/api/internal/jobs/[job]` 를 `Authorization: Bearer $CRON_SECRET` 로 호출한다. 스케줄러(KST 기준)는 레포 밖에서 건다. 레포에는 vercel.json 크론 설정이 없다.

| job | 시각 | 내용 |
| --- | --- | --- |
| `daily-reviews` | 매일 06:00 | 결근 의심 + 최근 근무 재평가 |
| `payslip-drafts` | 매일 06:10 (UTC cron `10 21 * * *`) | 끝난 최근 3개 정산 기간 임금명세서 초안·정정본, `daily-reviews` 뒤에 돈다 |
| `shift-reminders` | 5분마다 (`*/5 * * * *`) | 출근·퇴근 10분 전·정시 푸시 (docs/specs/notifications) |

## 환경 변수 (임금명세서 푸시)

- `PUSH_PROVIDER` (web): `dev`(로그만) | `fcm`. 기본 `dev`.
- `FIREBASE_SERVICE_ACCOUNT` (web): `fcm`일 때 서비스 계정 JSON 한 줄. 시크릿.
- `GOOGLE_SERVICES_JSON`, `GOOGLE_SERVICE_INFO_PLIST` (앱 빌드): 위 "앱 푸시 (FCM)" 참고.
- `QR_TOKEN_ENC_KEY` (web, QR 카드): QR 원문 암호화 키(AES-256-GCM, 32바이트 base64). `openssl rand -base64 32` 로 만든다. production 필수이며 없으면 QR 발급이 `INTERNAL` 로 실패한다. 잃어버리거나 바꾸면 저장된 암호문을 못 풀어 모든 매장이 QR을 재발급해야 한다. 시크릿.

값 예시는 `apps/web/.env.example`.
