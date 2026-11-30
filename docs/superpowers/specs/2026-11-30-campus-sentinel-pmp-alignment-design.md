# Design Document: Campus Sentinel — Full PM Plan & Audit Alignment Overhaul

**Date:** 2026-11-30  
**Status:** Approved for Implementation Planning  
**Target Domain:** UP Integrated School (UPIS) — Grades 7–12 Student Behavioral Monitoring & Early Warning System  
**Alignment Sources:**  
1. *Campus Sentinel Project Management Plan — Working Document* (Sections 1–7)  
2. *Audit & Alignment Comparison Report* (Client Interview Notes Baseline vs. 27 Nov 2026 Code Audit)

---

## 1. Executive Summary & Architectural Intent

Campus Sentinel is a **Decision Support System (DSS)**—strictly *Detect & Flag, Not Decide & Act*—designed for Grades 7–12 behavioral safety and preventive student support under **Republic Act 10173 (Data Privacy Act of 2012)**.

This full-stack refactor replaces the partially aligned prototype with a modular, configurable, zero-hardcode system that satisfies the approved **Option A (Strict Least-Privilege RBAC)** architecture and resolves every security (`CRIT-01`, `CRIT-02`, `HIGH-01–03`), technical (`MED-01–04`, `LOW-01`), privacy, and workflow gap:

- **Modular Backend (Go / Gin / GORM):** Refactored from monolithic `handlers.go` into focused domain packages/handlers (`auth`, `profile_consent`, `class_import`, `wellness`, `monitoring`, `incidents_escalation`, `reports_analytics`, `admin`) with MySQL 8.0 primary storage, SQLite fallback, and Redis MFA ticket caching (with in-memory fallback).
- **Modular Frontend (React 19 / TypeScript / Tailwind CSS v4 / Vite):** Refactored into role-scoped portals (`StudentPortal`, `TeacherPortal`, `CounselorPortal`, `PrincipalPortal`, `AdminPortal`), global runtime `SystemSettings` context, shared `DailyWidgetModal`, `PrivacyGate` (Consent/Assent & First-Use Disclosure), and `ProfileModal`.
- **Zero Hardcoding & Live Runtime Configuration:** All branding, school name/acronym, board title (`Kudos Wall` / `Freedom Wall`), emergency hotlines, risk thresholds, feature toggles, and curated verse/quote libraries are driven dynamically by DB `SystemSetting`, `VerseLibrary`, and `QuoteLibrary` tables and environment variables (`SUPER_ADMIN_EMAIL`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `DEMO_MODE`, `SMTP_*`).

---

## 2. Roles, Permissions & Access Boundaries (Option A)

### 2.1 Canonical Roles & Teacher Sub-Flags
Five canonical primary `Role` values exist on `User`, plus Teacher escalation sub-flags (`PMP Sec. 5.5 & 5.10`):

1. **`STUDENT`**:
   - **Must complete Parent/Guardian Consent (`Given`) + first-login Student Assent** before portal modules unlock.
   - Views **First-Use Plain-Language Privacy Disclosures** (explaining counselor-only visibility, support-only intent, retention, and *"Not Grounds for a Case"* policy) before first submission to Kudos Wall, Vent Space, or Concern Reporting.
   - Submits **Kudos / Freedom Wall** posts (anonymous to peers; author retained in backend for GC only; unsafe/bullying posts converted silently to flagged `VentEntry`).
   - Submits private 1-on-1 **Vent Space** messages routed strictly to their grade-pair assigned Guidance Counselor, with opt-in **Comfort Message** preference (`None` default, `Bible_Verse`, `General_Quote`, or optional `Mindfulness`) and **"Show Another"** button.
   - Submits authenticated named **Peer Concern Reports** (`ConcernReport_Reporter` stores identity strictly for GC visibility).
   - Optional self-service **Daily Mood Check-In** calendar (active only when enabled by Admin setting `enable_student_self_mood`; strictly non-disciplinary).
   - Interacts with the universal **Daily Widget** (`Verse` / `Word` / `Skip`) once per local calendar day.

2. **`TEACHER` (Class Adviser)**:
   - Absence Log, Quick Mood Flag, and Class Roster views are scoped strictly to **their own assigned advisory section(s)** (`Class.AdviserID == user.ID`).
   - A minimal `GET /api/students/directory-lookup?q=...` endpoint (returning **only** `id`, `first_name`, `last_name`, `student_id_number`, `grade_level`, `section_name` — zero clinical/mood/case data) allows authenticated Teachers and Students to select any enrolled student across sections/grades when filing Behavioral Observations, Named Concern Reports, or Formal Incidents.
   - **Lightweight Absence Log** (`PMP 5.11`): Quick-log absent students only (plus optional excuse/remarks), firing an auto-flag at configurable consecutive **unexcused Monday–Friday school days** (default `3`). Does not duplicate official Secretary attendance records unless toggled.
   - **Teacher Quick Mood Flag** (`PMP 5.7`): Ad-hoc structured mood logging (`Happy`, `Okay`, `Sad`, `Angry`, `Anxious`) for moments worth tracking; auto-flags at configurable repeated negative mood threshold (default `3+` `Sad`/`Angry`/`Anxious` within 14 days).
   - **Detailed Behavioral Observations**: Category (`SOCIAL_WITHDRAWAL`, `AGGRESSION`, `ACADEMIC_DROP`, `DISRUPTIVE`, `DISTRESS`, `POSITIVE_GROWTH`) + Severity (`MILD`, `MODERATE`, `URGENT`) + factual details. (`POSITIVE_GROWTH` adds `0` risk points.)
   - **Teacher Concern Reports**: Submit informal concerns (`reporter_type = TEACHER`) and view *only* Concern Reports explicitly escalated to them by the GC—with `reporter_identity` **hidden** unless GC toggled `disclose_reporter_identity = true` on that report.
   - **Formal Incident Reporting (`PMP 5.10 / 6.8`)**: File formal disciplinary incident reports (`FILED`), preventing self-review by the filing Teacher if `is_glc` is set when another grade GLC exists.
   - **Optional Teacher Sub-Flags (set by Admin/Registrar on the Teacher account, assigned to a grade level `7–12`):**
     - `is_glc = true` + `glc_grade_level`: Unlocks **GLC Formal Incident Case Conference** queue shared across all `is_glc` teachers assigned to `glc_grade_level` (with conflict-of-interest guard against self-filed incidents when co-GLCs exist). Conducts initial conference, classifies incident as `Minor` (`SETTLED`) or `Major` (`SWC_EVALUATION`). **Has ZERO access** to Vent Space, Kudos identities, Student Mood Logs, or informal Concern Reports.
     - `is_swc_member = true` + `swc_grade_level`: Unlocks **SWC Formal Incident Evaluation** queue for `Major` incidents in `swc_grade_level`. Records formal panel findings and `swc_recommendation` and submits to `PRINCIPAL_REVIEW`. **Has ZERO access** to Vent Space, Kudos identities, Mood Logs, or informal Concern Reports.

3. **`COUNSELOR` (Guidance Counselor)**:
   - Assigned to a grade range (`assigned_grade_level_start` to `assigned_grade_level_end`, e.g., `7–8`, `9–10`, `11–12`). All student lists, alerts, vent threads, concern reports, cases, and clinical audit views are **scoped strictly to students enrolled in grades within `[start, end]`** (plus explicitly assigned threads/reports).
   - **Whole-System / Assigned-Scope Overview Banner**: Instant counts of `Critical`, `High`, `Medium`, `Low` students on login.
   - **4-Tier Risk Monitoring Dashboard**: Per Student, Per Section, and Per Grade Level color-coded views + 360° Student Drilldown + manual **Mark Reviewed / Resolve Flag** actions.
   - **Mood & Absence Flags Feed**: Review auto-flagged absences, teacher mood flags, and optional student mood logs.
   - **Kudos / Freedom Wall Monitor & Vent Space Inbox**: View anonymous/converted Kudos authors for safety accountability, filter `Converted_to_Vent`, `flagged` (self-harm/violence), and `mentions_conflict` entries, and hold confidential 2-way Vent threads.
   - **Concern Reporting Hub**: Review `Peer` and `Teacher` concerns (seeing protected reporter identity), encode `External` (parent/guardian phone/walk-in) concern reports on their behalf, toggle `disclose_reporter_identity`, escalate to the student's Adviser, or mark `Resolved`/`Dismissed`.
   - **Counseling Case Management**: Create, view, **edit**, and append follow-up encounter notes (`CounselingCase` + `CaseEncounter`), track parent contact / PTC, SWC referrals, Principal outcomes, and counselor handoffs.
   - **Formal Incident Visibility**: Read formal incidents and SWC/Principal outcomes for students in scope so clinical context stays current.
   - **Clinical Case Audit Trail (`PMP 6.10`)**: View/filter clinical actions (viewed, escalated, resolved, handoff, flag updated) by Academic Year, Guidance Counselor, and Student.
   - **Report Generation (`PMP 6.9`)**: Authenticated CSV & Print/PDF export for Monthly Incident Summary, Risk Breakdown (Grade/Section), Risk Trend, Mood Trend, Absence Trend, and Case Resolution Summary.

4. **`PRINCIPAL` (School Head / Institutional Oversight)**:
   - **Aggregate-Only Monitoring Dashboard (`PMP 5.5 / 6.7`)**: Grade-level and school-wide tier counts, risk distribution bar charts, and period trend summaries. **Strict Privacy Barrier:** backend omits student names, IDs, avatars, mood notes, Vent entries, and informal Concern Reports from all Principal monitoring payloads and institutional report exports.
   - **Major Formal Incident Decision Workbench (`PMP 5.10 / 6.8`)**: Displays escalated `Major` incidents in `PRINCIPAL_REVIEW` state including **subject student name, ID, and grade/section** (required to issue formal administrative sanctions) alongside the GLC classification, SWC investigation summary, and SWC recommendation; records `principal_decision` and moves status to `RESOLVED` (with 30-working-day SLA countdown indicator).
   - **Aggregate Institutional Reports**: Export summary CSV/Print-PDF reports (Monthly Incident Summary, Risk Breakdown, Case/Incident Resolution Summary) with zero individual student PII.

5. **`ADMIN` (Admin / Registrar / System Administrator)**:
   - **Strict Least-Privilege Isolation (`Option A`)**: Blocked (`403 Forbidden`) from Monitoring Dashboard student lists, 360° clinical profiles, Mood/Absence logs, Kudos moderation, Vent Space, informal Concern Reports, Formal Incident narratives, and Counseling Cases.
   - **User & Role Provisioning**: Enroll users, update roles (`STUDENT`, `TEACHER`, `COUNSELOR`, `PRINCIPAL`, `ADMIN`), assign Teacher `is_glc`/`is_swc_member` + grade levels, assign Counselor grade-pair ranges, reset user TOTP MFA, activate/deactivate accounts (cannot self-deactivate or strip Super Admin).
   - **Consent & Assent Registry**: Record/update Parent/Guardian `ConsentRecord` (`Pending`, `Given`, `Withdrawn`), notice version, and parent name/relationship. **Hard Gate:** Student `is_active` cannot be activated while Consent is `Pending` or `Withdrawn`; recording `Withdrawn` immediately sets `is_active = false`.
   - **Class List Management & Yearly CSV Import (`PMP 6.2`)**: Create/manage sections & homeroom advisers; CSV preview-diff wizard lets Admin select **Import Scope (`WHOLE_SCHOOL` or `SPECIFIC_GRADE`)**, matching strictly by permanent `student_id_number` (update changed grade/section/adviser/GC without overwriting history; newly inserted Grade 7 entrants start with `ConsentRecord.Status = PENDING` and `IsActive = false`; append `EnrollmentHistory` rows; when returning students promote into a new grade-pair Counselor's range, transfer open `VentThread`s & `CounselingCase`s with an explicit `CASE_HANDOFF` audit record; mark students missing *within the selected import scope* as `INACTIVE_TRANSFERRED` and `IsActive = false` while keeping history; one-click Graduating Grade 12 archival deactivation).
   - **Data Retention & Disposal Console (`PMP 5.12(f)`)**: Configure category retention windows (`6` months Mood/Absence/Vent/Kudos, `2` years Concerns, `5` years Incidents/Cases & Audit defaults); execute disposal **only on explicit Admin confirmation trigger** (never destructive auto-purge on timers), preserving open/active cases and scrubbing PII / computing aggregate snapshots while logging disposal metadata (`what`, `when`, `who`, zero retained content).
   - **Campus Customization, Curated Libraries & Feature Settings**: Live configuration of school identity, hotlines, Kudos/Freedom Wall name, scoring weights & category thresholds, optional toggles (`enable_student_self_mood`, `allow_public_submissions` default `"false"`, `maintenance_banner`), and CRUD management of `VerseLibrary` & `QuoteLibrary` items.
   - **Technical Security Audit Trail**: View/export technical system events (`LOGIN`, `ROLE_CHANGE`, `ACCOUNT_STATUS`, `MFA_RESET`, `CSV_IMPORT`, `SETTINGS_UPDATE`, `DATA_DISPOSAL`).
   - **Demo Mode Only (`DEMO_MODE=true`)**: Only when backend & runtime config report `DEMO_MODE=true` **and** caller holds an authenticated `ADMIN` JWT, the Navbar displays a "Demo Persona Switcher" calling `GET /api/auth/demo-switch` restricted strictly to synthetic `@sentinel.edu` test personas (never switching into real user accounts); when `DEMO_MODE != true`, both the endpoint and UI switcher return `403` and are hidden.

---

## 3. Authentication, Security Hardening & Privacy Compliance

### 3.1 Server-Verified Google OAuth2 + TOTP MFA (`CRIT-01`, `CRIT-02`)
- **Zero Passwords & Zero Unverified Client Emails:**
  - Frontend uses Google Identity Services (`initTokenClient` with `openid email profile`, or credential JWT) and sends `{ id_token, access_token }` to `POST /api/auth/google`. Manual email fallback is **removed** outside `DEMO_MODE=true`.
  - Backend **verifies** the token directly with Google (`https://oauth2.googleapis.com/tokeninfo?id_token=...` or `https://www.googleapis.com/oauth2/v3/userinfo` with `Bearer access_token` plus `aud`/`azp` matching `GOOGLE_CLIENT_ID`), extracts Google's verified `email`, `sub` (`google_id`), `email_verified`, and name/picture, and **ignores** any unverified client-spoofed email fields.
- **Directory Gatekeeper & Bootstrap Super Admin:**
  - Self-registration is disabled (`403` for unknown Google emails), **except** the `SUPER_ADMIN_EMAIL` configured in environment (falling back in dev or initial setup to seed/provision as `ADMIN` without hardcoding developer names in UI strings).
  - Active checks: account must have `is_active == true`, and if `role == STUDENT`, active consent (`ConsentRecord.Status == "GIVEN"`).
- **Secrets & Session Safety:**
  - `JWT_SECRET` is loaded from `os.Getenv("JWT_SECRET")`; if unset in `GIN_MODE=release`, startup logs a fatal error or generates a cryptographically random ephemeral secret (never shipping a predictable production secret!). Non-release local dev falls back cleanly.
  - Per-request `AuthMiddleware` verifies HS256 JWT + queries current `is_active` and `role` status in DB.

### 3.2 Data Privacy Act (RA 10173) Gates & Disclosures (`PMP 5.12`)
1. **Parental Consent Gate (`AdminPortal` + DB):**
   - `ConsentRecord` tracks `student_id`, `status` (`PENDING`, `GIVEN`, `WITHDRAWN`), `given_by`, `relationship`, `notice_version`, `date_given`, `date_withdrawn`, `student_assent`, `assent_date`.
   - Students without `status == GIVEN` cannot log in or stay active.
2. **First-Login Student Assent Gate (`PrivacyGateModal`):**
   - On a Student's first login where `student_assent == false`, UI presents the plain-language Consent & Assent Notice + *"Not Grounds for a Case"* explanation. Student must confirm assent (`POST /api/auth/assent`) before accessing modules.
3. **First-Use Module Disclosures:**
   - Before submitting for the first time in Kudos Wall, Vent Space, or Peer Concern Reporting, a concise non-blocking confirmation card (tracked via `User.DisclosuresAcceptedJSON` or per-module ack) explains who sees submissions and how safety flagging works.
4. **"Not Grounds for a Case" Structural Separation:**
   - `DailyMood`, `MoodCheckIn`, `AbsenceLog`, `KudosWallPost`, `VentEntry`, and `ConcernReport` tables have **zero automatic path** into `FormalIncident`. Formal incidents must be explicitly initiated via `POST /api/incidents/formal` (either standalone by Teacher/GC, or manually by a Counselor promoting a validated report after intake).

---

## 4. Database Schema Additions, Idempotent Legacy Migration & Refactors (`models.go`)

All models migrate automatically via GORM in `backend/internal/database/db.go`, followed by an **idempotent startup backfill (`MigrateLegacyData(db)`)** so deployed volumes (like existing `sentinel_mysql_data`) retain existing user profiles, `TOTPSecret` enrollments, and historical data cleanly:
- Existing `users` with legacy `role = "GLC"` are safely transitioned to `role = "TEACHER"`, `is_glc = true`, and mapped to their grade level.
- Existing `StudentProfile.ParentConsentGiven = true` records backfill into `ConsentRecord` (`Status = "GIVEN"`, `StudentAssent = false` until next login).
- Existing `KudosPost` rows backfill into `KudosWallPost` (`Visibility = "PUBLIC"`), `VentMessage` rows backfill into `VentEntry`, `AttendanceLog` absent entries backfill into `AbsenceLog`, `IncidentReport` rows backfill into `ConcernReport` + `ConcernReportReporter`, and `AuditLog` entries backfill into `SecurityAuditLog` / `ClinicalAuditLog` idempotently (checked by source marker/count).

1. **`User`**:
   - `ID`, `GoogleID`, `Email` (unique), `Role` (`STUDENT`, `TEACHER`, `COUNSELOR`, `PRINCIPAL`, `ADMIN`), `FirstName`, `LastName`, `AvatarURL`, `PhoneNumber`, `Bio`
   - `IsActive`, `TOTPSecret`, `TOTPEnabled`, `ProfileCompleted`, `DisclosuresAcceptedJSON`
   - Counselor scope: `AssignedGradeStart` (`int`, nullable), `AssignedGradeEnd` (`int`, nullable)
   - Teacher sub-flags: `IsGLC` (`bool`), `GLCGradeLevel` (`*int`), `IsSWCMember` (`bool`), `SWCGradeLevel` (`*int`)
2. **`StudentProfile`** (linked 1:1 `UserID`):
   - `StudentIDNumber` (unique permanent key e.g. `UPIS-2026-901`), `ClassID`, `LifecycleStatus` (`ACTIVE`, `INACTIVE_TRANSFERRED`, `GRADUATED`), `LifecycleChangedAt` (`*time.Time`), `AssignedCounselorID`
3. **`EnrollmentHistory`**:
   - `ID`, `StudentID`, `AcademicYear`, `GradeLevel`, `SectionName`, `AdviserID`, `CreatedAt`
4. **`ConsentRecord`**:
   - `ID`, `StudentID` (unique), `Status` (`PENDING`, `GIVEN`, `WITHDRAWN`), `GivenBy`, `Relationship`, `NoticeVersion`, `DateGiven`, `DateWithdrawn`, `StudentAssent`, `AssentDate`
5. **`KudosWallPost`**:
   - `ID`, `SenderID` (hidden from all peer API DTOs!), `RecipientName`, `Message`, `Category`, `Visibility` (`PUBLIC`, `CONVERTED_TO_VENT`), `ConvertedVentID` (`*uint`), `CreatedAt`
6. **`VentThread` & `VentEntry` (2-way private messages / entries)**:
   - `VentThread`: `StudentID`, `CounselorID`, `ComfortPreference` (`NONE` default, `BIBLE_VERSE`, `GENERAL_QUOTE`, `MINDFULNESS`), `Status` (`OPEN`, `COUNSELOR_REPLIED`, `RESOLVED`)
   - `VentEntry`: `ThreadID`, `SenderID`, `StudentID`, `Content`, `Flagged` (`bool` — red-flag keyword match), `MentionsConflict` (`bool`), `MatchedEmotion` (`ANGER`, `SADNESS`, `ANXIETY`, `LONELINESS`, `HOPELESSNESS`, `GENERAL`), `Source` (`VENT_DIRECT`, `KUDOS_CONVERTED`), `ReviewedAt` (`*time.Time`), `ReviewedByID` (`*uint`), `CreatedAt`
7. **`VerseLibrary` & `QuoteLibrary` + `DailyWidgetResponse`**:
   - `VerseLibrary`: `ID`, `EmotionCategory`, `VerseText`, `Reference`, `IsDailySuitable` (`bool`), `SourceNotes`
   - `QuoteLibrary`: `ID`, `EmotionCategory`, `QuoteText`, `Attribution`, `IsDailySuitable` (`bool`), `SourceNotes`
   - `DailyWidgetResponse`: `ID`, `UserID`, `ResponseDate` (`YYYY-MM-DD`, unique composite with `UserID`), `Choice` (`VERSE`, `WORD`, `SKIP`), `ItemID`
8. **Monitoring Signals**:
   - `AbsenceLog`: `ID`, `StudentID`, `ClassID`, `TeacherID`, `AbsenceDate`, `Reason`, `IsExcused` (`bool`), `Flagged` (`bool` — consecutive threshold hit), `ReviewedAt` (`*time.Time`), `ReviewedByID` (`*uint`)
   - `TeacherMoodCheckIn`: `ID`, `StudentID`, `TeacherID`, `CheckDate`, `MoodSelected` (`HAPPY`, `OKAY`, `SAD`, `ANGRY`, `ANXIOUS`), `Notes`, `Flagged` (`bool`), `ReviewedAt` (`*time.Time`), `ReviewedByID` (`*uint`)
   - `DailyMood` (optional Student self-mood tracker, toggleable): `ID`, `StudentID`, `CheckDate`, `Score` (`1..5`), `Note`
   - `BehavioralObservation`: `ID`, `StudentID`, `ObserverID`, `ObservationDate`, `Category`, `Details`, `Severity`, `ReviewedAt` (`*time.Time`), `ReviewedByID` (`*uint`)
9. **Concern Reporting (`PMP 5.6` — Decoupled Reporter Identity)**:
   - `ConcernReport`: `ID`, `TrackingCode`, `SubjectStudentID` (`*uint` FK, nullable only if `allow_public_submissions == "true"` unauthenticated report), `SubjectStudentName` (`string`, free-text fallback when unauthenticated), `SubjectGradeLevel` (`*int`), `ReporterType` (`PEER`, `TEACHER`, `EXTERNAL`, `PUBLIC_GUEST`), `Category`, `ObservationDetails`, `Status` (`SUBMITTED`, `UNDER_REVIEW`, `ESCALATED`, `RESOLVED`, `DISMISSED`), `AssignedCounselorID`, `EscalatedToTeacher` (`bool`), `EscalatedTeacherID` (`*uint`), `DiscloseReporterIdentity` (`bool`), `GCNotes`, `CreatedAt`, `UpdatedAt`
   - `ConcernReportReporter` (`concern_report_reporters` table): `ID`, `ReportID` (unique FK), `ReporterUserID` (`*uint`), `ExternalReporterName`, `ExternalReporterRelationship` — **queried and serialized ONLY when caller is authorized `COUNSELOR` OR (`TEACHER` matching `EscalatedTeacherID` AND `DiscloseReporterIdentity == true`)**.
10. **Formal Incident Escalation (`PMP 5.10 / 6.8`)**:
    - `FormalIncident`: `ID`, `ReferenceCode`, `StudentID`, `FiledByID`, `GradeLevel`, `AssignedGLCID`, `AssignedSWCID`, `Title`, `IncidentType`, `Location`, `IncidentDate`, `Severity`, `Description`, `Classification` (`PENDING`, `MINOR`, `MAJOR`), `Status` (`FILED`, `GLC_REVIEW`, `SETTLED`, `SWC_EVALUATION`, `PRINCIPAL_REVIEW`, `RESOLVED`), `GLCNotes`, `SettlementDetails`, `SWCRecommendation`, `PrincipalDecision`, `SLADueDate` (30 working days from `DateFiled`), `DateFiled`, `DateResolved`, `ParentContacted` (`bool`), `ParentContactDate`
11. **Counseling Case Management**:
    - `CounselingCase` + `CaseEncounter`: `CaseID`, `CounselorID`, `EncounterDate`, `Mode`, `Notes`, `FollowUpNeeded`
12. **Risk Evaluation & Historical Trend Snapshots**:
    - `RiskEvaluation`: `StudentID`, `RiskLevel` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `TotalScore`, `BreakdownJSON`, `ReviewedByCounselorID`, `ReviewedAt`, `LastEvaluatedAt`
    - `RiskSnapshot`: `ID`, `StudentID`, `GradeLevel`, `SectionName`, `SnapshotMonth` (`YYYY-MM`), `RiskLevel`, `TotalScore`, `RecordedAt` (enables true monthly historical Risk Trend reports!)
13. **Dual Audit Logs**:
    - `ClinicalAuditLog` (`COUNSELOR` scope, searchable by `AcademicYear`, `CounselorID`, `StudentID`, `ActionType`): `VIEW_PROFILE`, `REVIEW_FLAG`, `CONVERTED_POST_REVIEW`, `ESCALATE_CONCERN`, `CASE_CREATED`, `CASE_UPDATED`, `CASE_HANDOFF`, `RETENTION_DISPOSAL`
    - `SecurityAuditLog` (`ADMIN` technical scope): `MFA_LOGIN`, `LOGIN_DENIED`, `ROLE_CHANGE`, `USER_CREATED`, `USER_STATUS`, `MFA_RESET`, `CONSENT_UPDATED`, `CSV_IMPORT`, `SETTINGS_UPDATED`, `DATA_DISPOSAL`
14. **Runtime `SystemSetting`**:
    - Expanded to store campus identity, board name (`Kudos Wall` / `Freedom Wall`), hotlines, risk point weights & category cutoffs (`threshold_low_max`, `threshold_medium_max`, `threshold_high_max`), `absence_consecutive_threshold` (default `3`), `mood_negative_threshold` (default `3`), feature toggles (`enable_student_self_mood` default `"true"`, `allow_public_submissions` default `"false"`, `convert_flagged_kudos_to_vent` default `"true"`, `smtp_alerts_enabled` default `"false"`), and retention schedules (`retention_mood_absence_months` default `"6"`, `retention_vent_kudos_months` default `"6"`, `retention_concerns_years` default `"2"`, `retention_incidents_years` default `"5"`, `retention_audit_years` default `"5"`).

---

## 5. Core Module Specifications & Workflow Rules

### 5.1 Kudos / Freedom Wall + Vent Space + Comfort Messages + Daily Widget
- **Kudos Moderation (`PMP 6.3`)**:
  - `service.AnalyzeContent()` checks text against: (a) **Red-Flag Crisis List** (self-harm/suicide/weapons/threats in English & Tagalog), (b) **Bullying/Profanity/Negative Peer Conflict List**.
  - If matched on Kudos Wall: saves `KudosWallPost` with `Visibility = "CONVERTED_TO_VENT"` (never displayed on public feed!), simultaneously creates a `VentEntry` on the student's `VentThread` with `Source = "KUDOS_CONVERTED"`, `Flagged = true` (if red-flag) or `MentionsConflict = true` (if bullying), assigns emotion category, and returns HTTP `201` with neutral accepted confirmation (`converted: true` hidden or phrased gently so student does not experience confrontation).
  - Public `/api/kudos` DTO **strictly omits `Sender` / `SenderID`** for `STUDENT` callers; `COUNSELOR` monitoring view includes `Sender` details.
- **Vent Space & Comfort Message (`PMP 6.4.1`)**:
  - `POST /api/vent/entry`: Student posts entry -> `service.AnalyzeContent()` classifies `Flagged`, `MentionsConflict`, and `MatchedEmotion` (`ANGER`, `SADNESS`, `ANXIETY`, `LONELINESS`, `HOPELESSNESS`, `GENERAL`).
  - If `ComfortPreference == "BIBLE_VERSE"` or `"GENERAL_QUOTE"`, response includes a single random item from `VerseLibrary` / `QuoteLibrary` matching `MatchedEmotion` (fallback `GENERAL`), plus endpoint `GET /api/comfort/another?category=...&exclude_id=...` for **"Show Another"** button! If `NONE` (the default), no message is shown.
  - **Strict Grade-Pair Routing:** Student is assigned to a Counselor whose `[AssignedGradeStart, AssignedGradeEnd]` covers their class's `GradeLevel` (if `StudentProfile.AssignedCounselorID` is unset, dynamically resolves matching grade counselor instead of a hardcoded ID!).
- **Universal Daily Widget (`PMP 6.4.2`)**:
  - All 5 authenticated roles call `GET /api/daily-widget/status` on login/portal load (checking local client date `YYYY-MM-DD`).
  - If no `DailyWidgetResponse` exists for `(user_id, local_date)`, renders an interactive Daily Widget modal/card offering **Verse of the Day**, **Word of the Day**, or **Skip**.
  - Choosing **Verse** or **Word** selects `index = day_of_year MOD len(daily_items)` from the `90+` seeded curated entries in `VerseLibrary`/`QuoteLibrary`, records `DailyWidgetResponse`, and displays that single deterministic entry for the day (no "Show Another" button). Resets at `00:00` local date.

### 5.2 Dynamic Risk Engine (`4-Tier Scale`, Configurable Settings, Decay & Flag Resolution)
`service.EvaluateStudentRisk(db, studentID)` loads active `SystemSetting` thresholds and weights and applies rolling time windows + counselor review state (`ReviewedAt IS NULL`) so resolved past incidents do not permanently lock students into elevated tiers across grade levels:
1. **Absence Factor (Rolling 30-Day Window, Unexcused Mon–Fri School Days)**: Inspects unreviewed (`ReviewedAt IS NULL`) unexcused entries (`IsExcused == false`) in `AbsenceLog` within the past 30 days. Checks consecutive **school days (Monday–Friday)** skipping weekends (so Fri → Mon → Tue counts as 3 consecutive school days); hitting `>= absence_consecutive_threshold` sets `AbsenceLog.Flagged = true` and adds `weight_absence_flag` [default `+25`]; additional non-consecutive unexcused absences add `5` pts each capped at `30`.
2. **Mood Trend Factor (Rolling 14-Day Window)**: Unreviewed negative teacher `TeacherMoodCheckIn` (`SAD`, `ANGRY`, `ANXIOUS`) in the last 14 days (`>= mood_negative_threshold` sets `Flagged = true` and adds `weight_mood_flag` [default `+20`]); optional student `DailyMood` low pattern (`score <= 2`, `>= 3` times in last 5 entries within 14 days) adds `+10` if `enable_student_self_mood == "true"`.
3. **Behavioral Observations (Rolling 90-Day / Unreviewed)**: Unreviewed entries in last 90 days: `URGENT` (`+25`), `MODERATE` (`+15`), `MILD` (`+5`), **`POSITIVE_GROWTH` (`0` pts — never penalized)**; capped at `35`.
4. **Safety Flags & Formal Incidents**:
   - Red-flag `VentEntry` (`Flagged == true` AND `ReviewedAt IS NULL`): `+40` (forces minimum `HIGH` or `CRITICAL` tier for immediate Counselor visibility until reviewed/resolved).
   - Active `FormalIncident` (`FILED`, `GLC_REVIEW`, `SWC_EVALUATION`, `PRINCIPAL_REVIEW`): `WEAPON_THREAT` `+75`, `PHYSICAL_VIOLENCE` `+55`, `SELF_HARM` `+60`, `BULLYING` `+35`, other `+15`. Once `SETTLED` (minor) or `RESOLVED`, weight decays after `30` days post-`DateResolved` to `0` (preserving the record in history while allowing re-evaluation). **Never** scores unverified `ConcernReport`s!
5. **Counselor Flag Resolution ("Mark Reviewed / Resolve Flag")**:
   - Sets `ReviewedAt = now` and `ReviewedByID = counselorID` across active unreviewed `VentEntry`s, `AbsenceLog`s, `TeacherMoodCheckIn`s, and `BehavioralObservation`s (optional subset or all active flags) + `RiskEvaluation`, logs `REVIEW_FLAG` in `ClinicalAuditLog`, and immediately recalculates the student's `RiskEvaluation` score.
6. **4-Tier Mapping**:
   - `score >= 75` or active unreviewed critical self-harm/weapon trigger → **`CRITICAL`** (Red)
   - `score >= 50` → **`HIGH`** (Orange)
   - `score >= 25` → **`MEDIUM`** (Yellow)
   - `score < 25` → **`LOW`** (Green)
7. **Alerts**: Triggers `NotifyAssignedStaffOnCriticalRisk` both when a newly created `RiskEvaluation` is `HIGH`/`CRITICAL` **and** when an existing student crosses upward into `HIGH`/`CRITICAL`. Dispatches live SMTP mail only if `SMTP_HOST` + `smtp_alerts_enabled=true` are configured; otherwise records transparent `[SIMULATED_ALERT]` entries in telemetry/UI (never pretending unconfigured logs were real deliveries). Automatically appends/updates monthly `RiskSnapshot`!

### 5.3 Formal Incident Escalation State Machine (`PMP 5.10 / 6.8`)
- Transitions:
  1. `FILED`: Created by Teacher/Adviser (for a student in roster/grade) or escalated by GC. System computes `SLADueDate` = +30 working days (`addWorkingDays(now, 30)`) and routes `AssignedGLCID` to the grade level's `is_glc` Teacher.
  2. `GLC_REVIEW`: Assigned GLC conducts Case Conference, adds `glc_notes`, and selects:
     - `Minor` -> records `settlement_details` -> sets `Status = "SETTLED"`, `DateResolved = now` (workflow ends).
     - `Major` -> routes `AssignedSWCID` to the grade level's `is_swc_member` Teacher -> sets `Status = "SWC_EVALUATION"`.
  3. `SWC_EVALUATION`: Assigned SWC member reviews case conference details, enters `swc_recommendation` & panel notes -> sets `Status = "PRINCIPAL_REVIEW"`.
  4. `PRINCIPAL_REVIEW`: Principal reviews summary & recommendation, enters `principal_decision` -> sets `Status = "RESOLVED"`, `DateResolved = now`.

### 5.4 Static Reports & Authenticated Exports (`PMP 6.9`)
Authenticated endpoint group `/api/reports/...` accessible strictly to `COUNSELOR` (full grade-scoped) and `PRINCIPAL` (aggregate-only, zero student names/IDs!):
- **Report Types**:
  1. `monthly-incidents`: Formal & escalated incidents grouped by month, type, status, SLA compliance.
  2. `risk-breakdown`: Current risk tier counts per Grade Level & Section (`Per Section` / `Per Grade`).
  3. `risk-trends`: Monthly longitudinal tier counts queried from `RiskSnapshot`.
  4. `mood-trends`: Monthly/weekly mood tag distributions (Teacher mood flags + optional Student self-moods).
  5. `absence-trends`: Section & grade absence counts and 3-day consecutive flags.
  6. `case-resolution`: Counseling case stage breakdown & Formal Incident resolution times vs. 30-day SLA.
- **Delivery Formats**: Filterable JSON preview in UI, authenticated `Blob` **CSV/Excel (.csv with UTF-8 BOM for clean Excel opening)** download via `Authorization: Bearer`, and structured **Print-to-PDF Report View** (`window.print()` print stylesheet).

---

## 6. Clean Modular Code Structure

### Backend (`backend/internal/...`)
- `model/`: Split into `models.go` (or domain model files under `model/`) covering all entities cleanly.
- `database/`: `db.go`, `redis.go`, `seeder.go` (seeds realistic Grades 7–12 UPIS sections, grade-pair counselors, GLC/SWC flagged teachers, `ConsentRecord`s, `EnrollmentHistory`, `96` curated public-domain `VerseLibrary` + `96` curated `QuoteLibrary` entries so daily rotation has zero repeats over the 12-week term!).
- `service/`: `totp.go`, `google_oauth.go` (server-side token verification), `moderation.go` (red-flag + bullying + emotion classifier), `risk_engine.go`, `sla.go` (working-day calculator), `emailer.go` (SMTP / transparent simulation).
- `middleware/`: `auth.go` (JWT + `RequireRole` + `RequireTeacherFlag` + dual `LogSecurityAudit` / `LogClinicalAudit`).
- `handler/`: Split cleanly into:
  - `auth.go` (Google verified OAuth, TOTP MFA, Assent, Profile, gated DemoSwitch)
  - `wellness.go` (Kudos/Freedom Wall w/ silent conversion, Vent Inbox & replies, Comfort Message + Show Another, Daily Widget)
  - `monitoring.go` (Absence Log, Teacher Mood Flags, Optional Student Moods, Behavioral Observations, Concern Reporting w/ protected Reporter table)
  - `incidents.go` (Formal Incident filing, GLC/SWC/Principal escalation workflow)
  - `counselor.go` (Dashboard stats/matrix, 360° profile, Case Management + Encounters, Clinical Audit Log)
  - `principal.go` (Aggregate-only dashboard, Major case decision queue)
  - `reports.go` (Authenticated JSON + BOM-CSV report exports across all 6 report types)
  - `admin.go` (User/Role/GLC/SWC/GC-range provisioning, Consent registry, CSV Class List import + yearly merge, Retention & Disposal, Settings & Curated Library CRUD, Security Audit Log)

### Frontend (`frontend/src/...`)
- `contexts/SettingsContext.tsx`: Fetches `/api/system/settings` on boot and exposes live branding, hotlines, thresholds, and feature flags globally.
- `components/`:
  - `CampusLogo.tsx`, `Navbar.tsx` (dynamic branding, role badge, notification/privacy pill, `DEMO_MODE`-only switcher, Profile dropdown w/ Edit Profile & Sign Out)
  - `ProfileModal.tsx` (setup & edit name, avatar, phone, bio)
  - `PrivacyGateModal.tsx` (Student first-login Assent + *"Not Grounds for a Case"* disclosure + per-module disclosure prompts)
  - `DailyWidgetBanner.tsx` (interactive Verse / Word / Skip modal/card once per local day for all 5 roles)
  - `ReportsPanel.tsx` (shared filterable UI + authenticated Blob CSV export + clean Print-to-PDF view, strictly scoped by `COUNSELOR` vs `PRINCIPAL` aggregate mode)
- `pages/`:
  - `LoginPage.tsx` (verified Google OAuth token forwarding, TOTP MFA setup/verify, no unverified manual login when `DEMO_MODE != true`, clear link to Emergency Hotlines / Public status check if enabled)
  - `PublicConcernPage.tsx` (clean Emergency Hotlines & Advisory directory; public submission form rendered *only* if `allow_public_submissions == "true"`, otherwise directs users to sign in for authenticated Peer/Teacher Concern Reporting)
  - `StudentPortal.tsx` (Kudos/Freedom Wall w/ First-Use Disclosure, Confidential Vent Space w/ opt-in Comfort Message & "Show Another", Named Peer Concern form, Optional Daily Mood Check-In when enabled)
  - `TeacherPortal.tsx` (Scoped Advisory Roster w/ Consent indicator, Lightweight Absence Log, Ad-Hoc Quick Mood Flag, Detailed Observations, Teacher Concern Reporting & GC-Escalated View, Formal Incident Filer, plus dynamic **`GLC Case Conference` tab** when `is_glc` and **`SWC Evaluation` tab** when `is_swc_member`)
  - `CounselorPortal.tsx` (Grade-pair scoped Whole-System Overview + 4-tier Risk Matrix [Student/Section/Grade views] + 360° Drilldown + Flag Resolution, Mood/Absence Flags, Kudos/Vent Inbox w/ Red-Flag triage, Concern Reporting Hub w/ External entry & Reporter Disclosure toggle, Counseling Case Create/Edit + Follow-ups, Formal Incident Read-Only Sync, Clinical Audit Trail, Full Reports)
  - `PrincipalPortal.tsx` (Aggregate-Only Risk & Wellness Dashboard w/ zero student PII, Major Incident Decision Queue w/ 30-day SLA timer, Aggregate Reports)
  - `AdminPortal.tsx` (Least-Privilege Console: User & RBAC Directory w/ GLC/SWC flags & Counselor grade ranges, Parental Consent Registry, Class List Manager & CSV Re-Import Preview/Merge, Runtime Campus & Rule Customization, Curated Verse/Quote Library Manager, Data Retention & Disposal Console, Technical Security Audit Log)

---

## 7. Verification Strategy
1. **Backend Automated Tests (`go test ./...`)**:
   - Auth security tests: verified vs unverified Google token handling, `DEMO_MODE` strict gating, Consent gating blocking unconsented student login, TOTP MFA flow, JWT immediate revocation on deactivation.
   - Option A RBAC tests: verifying `ADMIN` receives `403` on clinical/case/vent endpoints, `PRINCIPAL` receives zero student PII on aggregate endpoints, `GLC`/`SWC` flags enforce grade scoping without leaking informal `ConcernReport`s, `ConcernReportReporter` never leaks identity to `TEACHER` unless `DiscloseReporterIdentity == true`.
   - Core engine tests: Kudos silent conversion (`Converted_to_Vent`), Vent Comfort matching, Daily Widget deterministic midnight rotation, 3-day consecutive Absence & 3+ Mood auto-flags, 4-tier Risk Engine (verifying `POSITIVE_GROWTH` = 0 pts and unverified concerns don't inflate disciplinary status), Formal Incident escalation (`Minor -> Settled`, `Major -> SWC -> Principal -> Resolved` w/ 30 working-day SLA), CSV Class List yearly update-not-overwrite.
2. **Frontend Build & Typecheck (`npm run build` + `npm run lint`)**:
   - Zero TypeScript errors, zero Vite bundling errors, clean Docker multi-arch build (`linux/amd64`, `linux/arm64`).
