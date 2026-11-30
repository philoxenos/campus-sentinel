# Campus Sentinel Full PM Plan & Audit Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor Campus Sentinel's Go backend and React/Tailwind frontend to conform completely to the approved Option A least-privilege RBAC design, resolve every security and workflow finding in the Audit & Alignment Report, preserve existing live database records via idempotent startup migration, and eliminate all hardcoded values.

**Architecture:** Clean domain-modular Go backend (`model`, `database` w/ idempotent legacy ETL, `service` w/ Google OAuth verification, moderation/emotion tagging, configurable 4-tier risk engine, SLA working-day math, SMTP/simulated alerts, `middleware` w/ per-request active checks & dual audit trails, `handler` split across 8 domain modules) paired with a React 19 + TypeScript + Tailwind CSS v4 frontend driven by a runtime `SettingsContext`, universal `DailyWidgetBanner`, `PrivacyGateModal`, and five strict role portals (`Student`, `Teacher` w/ optional `is_GLC`/`is_SWC_member`, grade-paired `Counselor`, aggregate + Major-decision `Principal`, and least-privilege `Admin`).

**Tech Stack:** Go 1.26, Gin, GORM (MySQL 8.0 / SQLite fallback), Redis 7 (in-memory fallback), React 19, TypeScript, Tailwind CSS v4, Vite 8, Lucide Icons.

**Spec:** [docs/superpowers/specs/2026-11-30-campus-sentinel-pmp-alignment-design.md](file:///c:/Users/gersa/OneDrive/Desktop/Web%20App/campus-sentinel/docs/superpowers/specs/2026-11-30-campus-sentinel-pmp-alignment-design.md)

## Global Constraints
- Canonical roles: `STUDENT`, `TEACHER`, `COUNSELOR`, `PRINCIPAL`, `ADMIN` (strict Option A: `ADMIN` blocked from clinical/mood/vent/case/incident data; `PRINCIPAL` sees aggregate monitoring/reports without PII, plus student identity strictly inside `PRINCIPAL_REVIEW` for Major sanctions; `TEACHER` optional flags `is_glc` & `is_swc_member` scoped to formal incidents only).
- Decision Support System ("Detect & Flag, Not Decide & Act"): no automated diagnosis or automated disciplinary sanctions.
- "Not Grounds for a Case": `DailyMood`, `TeacherMoodCheckIn`, `AbsenceLog`, `KudosWallPost`, `VentEntry`, and `ConcernReport` cannot automatically open or escalate into `FormalIncident`.
- Auth security: server-verified Google OAuth tokens; `JWT_SECRET` read from environment (no predictable prod secret); `DEMO_MODE=true` required for `/api/auth/demo-switch` + requires authenticated `ADMIN` JWT and synthetic `@sentinel.edu` emails only.
- Existing `sentinel_mysql_data` preservation: `MigrateLegacyData(db)` must run idempotently on startup without wiping enrolled `User` records, `TOTPSecret`s, or edited profile names.
- Zero hardcoded copy: institution branding, board name, hotlines, risk thresholds, feature toggles, and curated libraries loaded dynamically from DB/env.

## Review Focus
- Unconsented or withdrawn-consent Student attempting login or accessing modules before Assent.
- Teacher (`is_glc` or non-adviser) attempting to view informal `ConcernReport` reporter identities when `DiscloseReporterIdentity == false`, or attempting to review a `FormalIncident` they themselves filed when co-GLCs exist.
- `ADMIN` or `PRINCIPAL` attempting to call clinical 360° profile, Vent Space, or Counseling Case endpoints (or `ADMIN` trying to read student monitoring rows).
- Weekend boundary (`Fri -> Mon -> Tue`) on `AbsenceLog` 3-consecutive-school-day flagging, and `POSITIVE_GROWTH` observation adding `0` risk score.
- Partial CSV Class List import (`SPECIFIC_GRADE` scope) preserving active students in all unselected grades without falsely marking them `INACTIVE_TRANSFERRED`.

---

### Task 1: Domain Models, Idempotent Legacy Migration & 96-Item Seeder

**Files:**
- Modify: `backend/internal/model/models.go`
- Modify: `backend/internal/database/db.go`
- Modify: `backend/internal/database/seeder.go`
- Create: `backend/internal/database/migration_test.go`

**Interfaces:**
- Produces: `model.User`, `model.Role`, `model.ConsentRecord`, `model.EnrollmentHistory`, `model.KudosWallPost`, `model.VentThread`, `model.VentEntry`, `model.VerseLibrary`, `model.QuoteLibrary`, `model.DailyWidgetResponse`, `model.AbsenceLog`, `model.TeacherMoodCheckIn`, `model.DailyMood`, `model.BehavioralObservation`, `model.ConcernReport`, `model.ConcernReportReporter`, `model.FormalIncident`, `model.CounselingCase`, `model.CaseEncounter`, `model.RiskEvaluation`, `model.RiskSnapshot`, `model.ClinicalAuditLog`, `model.SecurityAuditLog`, `model.SystemSetting`.
- Produces: `database.AutoMigrate(db *gorm.DB) error`, `database.MigrateLegacyData(db *gorm.DB) error`, `database.SeedAll(db *gorm.DB)`.

- [ ] **Step 1: Write failing migration & seed tests in `backend/internal/database/migration_test.go`**
  Test `TestLegacyMigrationPreservesUsersAndTOTP`, `TestLegacyGLCRoleConvertedToTeacherFlag`, `TestConsentRecordBackfillIdempotency`, `TestCuratedLibrarySeedCounts` (verifying `>= 96` verses and `>= 96` quotes across all 6 emotion categories).
- [ ] **Step 2: Run test to verify it fails**
  Run: `cd backend && go test ./internal/database -v` -> Expected FAIL (new structs/functions undefined).
- [ ] **Step 3: Implement refactored `models.go`, `MigrateLegacyData(db)` in `db.go`, and curated `seeder.go`**
  Include `IsGLC`, `GLCGradeLevel`, `IsSWCMember`, `SWCGradeLevel`, `AssignedGradeStart`, `AssignedGradeEnd`, `ConsentRecord`, `EnrollmentHistory`, decoupled `ConcernReportReporter`, `FormalIncident`, `RiskSnapshot`, `ClinicalAuditLog`, `SecurityAuditLog`, `VerseLibrary` (96 unique public-domain entries), `QuoteLibrary` (96 unique entries), and `SystemSetting` defaults (`allow_public_submissions=false`, `enable_student_self_mood=true`, `absence_consecutive_threshold=3`, `mood_negative_threshold=3`, 4-tier thresholds).
- [ ] **Step 4: Run test to verify it passes**
  Run: `cd backend && go test -count=1 ./internal/database -v` -> Expected PASS.

---

### Task 2: Security Middleware & Core Backend Services

**Files:**
- Modify: `backend/internal/middleware/auth.go`
- Create: `backend/internal/service/google_oauth.go`
- Modify: `backend/internal/service/moderation.go`
- Create: `backend/internal/service/sla.go`
- Modify: `backend/internal/service/risk_engine.go`
- Modify: `backend/internal/service/emailer.go`
- Create: `backend/internal/service/services_test.go`

**Interfaces:**
- Consumes: `model.*`, `database.DB`.
- Produces:
  - `middleware.GenerateJWT(user model.User) (string, error)` (using env `JWT_SECRET` or secure ephemeral key)
  - `middleware.RequireRole(roles ...model.Role) gin.HandlerFunc`
  - `middleware.RequireTeacherFlag(flag string) gin.HandlerFunc`
  - `middleware.RequireActiveConsentAndAssent() gin.HandlerFunc`
  - `middleware.LogSecurityAudit(...)`, `middleware.LogClinicalAudit(...)`
  - `service.VerifyGoogleToken(ctx, idToken, accessToken, clientID) (*GoogleIdentity, error)`
  - `service.AnalyzeContent(text string) ContentAnalysis`
  - `service.AddWorkingDays(start time.Time, days int) time.Time`
  - `service.EvaluateStudentRisk(db *gorm.DB, studentID uint) (*model.RiskEvaluation, error)`
  - `service.ResolveStudentFlags(db *gorm.DB, studentID uint, counselorID uint, scope string) (*model.RiskEvaluation, error)`

- [ ] **Step 1: Write failing service unit tests in `backend/internal/service/services_test.go`**
  Test `TestVerifyGoogleTokenMocks`, `TestAnalyzeContentRedFlagBullyingAndEmotions`, `TestConsecutiveSchoolDayAbsencesSkipWeekend` (`Fri -> Mon -> Tue` = 3 consecutive), `TestRiskEnginePositiveGrowthZeroAndUnverifiedConcernsExcluded`, `TestRiskEngineDecayAndFlagResolution`, `TestAddWorkingDaysSLA30`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `cd backend && go test ./internal/service -v` -> Expected FAIL.
- [ ] **Step 3: Implement `middleware/auth.go`, `google_oauth.go`, `moderation.go`, `sla.go`, `risk_engine.go`, `emailer.go`**
  Wire `Settings` weights/thresholds dynamically from DB, SMTP vs transparent `[SIMULATED]` alert handling, and monthly `RiskSnapshot` upsert.
- [ ] **Step 4: Run test to verify it passes**
  Run: `cd backend && go test -count=1 ./internal/service ./internal/middleware -v` -> Expected PASS.

---

### Task 3: Backend Domain Handlers & Tests (`auth`, `wellness`, `monitoring`, `incidents`, `counselor`, `principal`, `reports`, `admin`, `main.go`)

**Files:**
- Delete/Replace: `backend/internal/handler/handlers.go`
- Create: `backend/internal/handler/helpers.go`
- Create: `backend/internal/handler/auth.go`
- Create: `backend/internal/handler/wellness.go`
- Create: `backend/internal/handler/monitoring.go`
- Create: `backend/internal/handler/incidents.go`
- Create: `backend/internal/handler/counselor.go`
- Create: `backend/internal/handler/principal.go`
- Create: `backend/internal/handler/reports.go`
- Create: `backend/internal/handler/admin.go`
- Modify: `backend/cmd/api/main.go`
- Rewrite/Expand: `backend/internal/handler/auth_mfa_test.go`, `backend/internal/handler/role_permissions_test.go`, create `backend/internal/handler/workflows_test.go`

**Interfaces:**
- Produces clean REST routes under `/api`:
  - Public: `/auth/config`, `/auth/google`, `/auth/mfa-verify`, `/system/settings`, optional `/public/incident-report` & `/public/incident-report/:code`
  - Auth: `/auth/me`, `/auth/profile`, `/auth/assent`, `/auth/disclosure`, `/auth/demo-switch` (`ADMIN` + `DEMO_MODE=true` only), `/daily-widget/status`, `/daily-widget/respond`, `/students/directory-lookup`
  - Wellness: `/kudos`, `/vent/threads`, `/vent/thread`, `/vent/entry`, `/vent/entry/:id/review`, `/vent/comfort-preference`, `/comfort/another`
  - Monitoring & Concerns: `/classes/mine`, `/classes/:id/students`, `/absences`, `/mood-flags`, `/mood/calendar`, `/mood/check-in`, `/observations`, `/concerns` (GET/POST/triage/escalate)
  - Formal Escalation: `/incidents/formal`, `/incidents/formal/:id/glc`, `/incidents/formal/:id/swc`, `/incidents/formal/:id/principal`
  - Counselor: `/counselor/dashboard`, `/counselor/student/:id`, `/counselor/student/:id/resolve-flags`, `/counselor/cases`, `/counselor/cases/:id`, `/counselor/cases/:id/encounters`, `/counselor/audit-logs`
  - Principal: `/principal/dashboard`, `/principal/incidents`
  - Reports (`COUNSELOR` | aggregate `PRINCIPAL`): `/reports/:reportType` (`monthly-incidents`, `risk-breakdown`, `risk-trends`, `mood-trends`, `absence-trends`, `case-resolution` w/ `?format=csv|json` & filters)
  - Admin (`ADMIN` least-privilege): `/admin/users`, `/admin/users/:id/role`, `/admin/users/:id/status`, `/admin/users/:id/reset-mfa`, `/admin/consent`, `/admin/classes`, `/admin/classes/import-preview`, `/admin/classes/import-commit`, `/admin/classes/graduate-g12`, `/admin/settings`, `/admin/libraries`, `/admin/retention/preview`, `/admin/retention/execute`, `/admin/audit-logs`, `/admin/stats`

- [ ] **Step 1: Write failing handler & Option A RBAC integration tests**
  Update `auth_mfa_test.go`, `role_permissions_test.go`, and add `workflows_test.go` testing: Google server-verification failure/success, `DEMO_MODE` strict 403, student Consent block & Assent flow, `ADMIN` 403 on clinical endpoints, `PRINCIPAL` zero-PII aggregate dashboard vs `PRINCIPAL_REVIEW` student details, `ConcernReportReporter` hidden when `DiscloseReporterIdentity=false`, Kudos silent conversion to `VentEntry`, Formal Incident Minor/Major/SLA flow, CSV import scope & `CASE_HANDOFF`, and authenticated BOM-CSV report download.
- [ ] **Step 2: Run tests to confirm compilation fail**
  Run: `cd backend && go test ./internal/handler` -> Expected FAIL.
- [ ] **Step 3: Implement all 8 domain handler files + `main.go` router**
  Ensure grade-pair scoping `[AssignedGradeStart, AssignedGradeEnd]` works seamlessly across Counselor endpoints and removes all hardcoded counselor fallback IDs or hardcoded admin strings.
- [ ] **Step 4: Run complete backend test suite**
  Run: `cd backend && go test -count=1 ./...` -> Expected PASS (0 failures).

---

### Task 4: Frontend Types, Authenticated API Client, Settings Context & Shared UI Components

**Files:**
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/services/api.ts`
- Create: `frontend/src/contexts/SettingsContext.tsx`
- Modify: `frontend/src/components/Navbar.tsx`
- Modify: `frontend/src/components/ProfileModal.tsx`
- Create: `frontend/src/components/PrivacyGateModal.tsx`
- Create: `frontend/src/components/DailyWidgetBanner.tsx`
- Create: `frontend/src/components/ReportsPanel.tsx`
- Modify: `frontend/src/pages/LoginPage.tsx`
- Modify: `frontend/src/pages/PublicConcernPage.tsx`

- [ ] **Step 1: Update `types.ts` and `api.ts`**
  Define strict interfaces matching all backend DTOs, add authenticated `downloadReportCSV()` using `fetch` + `Authorization: Bearer` + `Blob` URL download.
- [ ] **Step 2: Build `SettingsContext.tsx`, `PrivacyGateModal.tsx`, `DailyWidgetBanner.tsx`, `ReportsPanel.tsx`, and refactor `Navbar.tsx` + `ProfileModal.tsx`**
  Wire live campus settings, dynamic board label, DSS disclaimers, first-login Student Assent + first-use module disclosures, once-per-local-day `Verse`/`Word`/`Skip` widget, and 6-report CSV/Print-PDF generator.
- [ ] **Step 3: Refactor `LoginPage.tsx` and `PublicConcernPage.tsx`**
  Remove unverified manual email fallback outside `DEMO_MODE`; submit verified Google `id_token`/`access_token`; render dynamic emergency directory & optional submission gate in `PublicConcernPage.tsx`.
- [ ] **Step 4: Verify TypeScript compiles on shared layer**
  Run: `cd frontend && npx tsc --noEmit` (once portal imports align or after Task 5/6).

---

### Task 5: Student, Teacher (incl. GLC & SWC Workbenches), Counselor, Principal & Admin Portals + `App.tsx`

**Files:**
- Rewrite: `frontend/src/pages/StudentPortal.tsx`
- Rewrite: `frontend/src/pages/TeacherPortal.tsx`
- Rewrite: `frontend/src/pages/CounselorPortal.tsx`
- Create: `frontend/src/pages/PrincipalPortal.tsx`
- Rewrite: `frontend/src/pages/AdminPortal.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Implement `StudentPortal.tsx` and `TeacherPortal.tsx`**
  - `StudentPortal`: Kudos/Freedom Wall (customizable title, anonymous peer view, gentle feedback), Vent Space (opt-in Comfort pref default `NONE`, matched Verse/Quote + `Show Another`), Named Peer Concern Form (subject student lookup), Optional Self-Mood Check-In Calendar (when enabled).
  - `TeacherPortal`: Scoped Roster + Consent indicators, Absence-Only Quick Logger (3-day indicator), Ad-Hoc Quick Mood Flag, Behavioral Observations, Teacher Concern Reporting & Escalated Concerns view (hiding reporter unless disclosed), Formal Incident Filing, plus dynamic `GLC Case Conference` and `SWC Panel Evaluation` tabs based on `is_glc` / `is_swc_member`.
- [ ] **Step 2: Implement `CounselorPortal.tsx`, `PrincipalPortal.tsx`, `AdminPortal.tsx`, and wire `App.tsx`**
  - `CounselorPortal`: Whole-System Overview counters, 4-Tier Risk Matrix (`Student` / `Section` / `Grade` tabs) + 360° Profile & Resolve Flags, Absence & Mood Flags feed, Kudos Monitor & Vent Space Inbox (red-flag/conflict/converted filters + 1-on-1 reply), Concern Reporting Hub (Peer/Teacher triage + External parent entry + Reporter Disclosure toggle + Escalate to Adviser), Counseling Case Create/Edit + Follow-Up Encounters, Formal Incident Read Sync, Clinical Audit Trail, `ReportsPanel`.
  - `PrincipalPortal`: Strict aggregate-only School/Grade Risk charts (zero PII), Major Incident Decision Workbench (`PRINCIPAL_REVIEW` w/ 30-day SLA bar), Aggregate `ReportsPanel`.
  - `AdminPortal`: Strict least-privilege UI (zero clinical/case tabs), User/Role/Teacher-Flag/GC-Range management, Parental Consent Registry, Class List Manager + CSV Diff Preview Import (`WHOLE_SCHOOL`/`SPECIFIC_GRADE`) + Grade 12 Graduation, Live Campus Customization & Threshold Settings, Curated Verse & Quote Library Manager, Data Retention & Disposal Console, Technical Security Audit Log.
- [ ] **Step 3: Build & lint frontend**
  Run: `cd frontend && npm run lint && npm run build` -> Expected 0 errors, exit 0.

---

### Task 6: Config Sync, Full Integration Verification & Final Review

**Files:**
- Modify: `docker-compose.yml`
- Modify: `README.md`

- [ ] **Step 1: Sync `docker-compose.yml` and `README.md`**
  Add `DEMO_MODE=false`, `SUPER_ADMIN_EMAIL`, and optional `SMTP_*` variables to `docker-compose.yml` and reconcile `README.md` documentation with exact Option A RBAC, verified Google OAuth, CSV import, and escalation workflows.
- [ ] **Step 2: Run full backend + frontend verification**
  Run: `cd backend && go test -count=1 ./...` and `cd frontend && npm run lint && npm run build`.
- [ ] **Step 3: Final review & branch completion**
  Inspect full `git diff main..feat/pmp-audit-alignment` and verify against every item in the Spec and Audit Report before merging back cleanly.
