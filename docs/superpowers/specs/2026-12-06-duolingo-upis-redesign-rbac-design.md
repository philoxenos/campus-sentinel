# Campus Sentinel — Duolingo × UP Diliman / UPIS Redesign & Hierarchical RBAC Design Spec

**Date:** 2026-12-06
**Branch Target:** `main`
**Approach:** Approach A — Capability-Driven Unified Shell + Backend Permission Matrix Middleware + Full UPIS × Duolingo Accessibility Redesign

---

## 1. Intent & Why

Campus Sentinel serves school staff, faculty, counselors, administrators, and students at **University of the Philippines Integrated School (UPIS)** — many of whom are in **late adulthood** and need high-contrast, generously scaled typography, uncluttered navigation, and full-width layouts that eliminate wasted viewport space. At the same time, the visual language should feel welcoming, responsive, and intuitive like **Duolingo** (clean rounded cards, crisp tactile push-buttons, clear visual hierarchy, playful micro-animations, zero clutter) grounded in **UP Diliman / UPIS institutional colors** (UP Maroon, UP Forest Green, UP Gold, and warm alabaster canvas).

Functionally, administrators (`SUPER_ADMIN` and `ADMIN`) require **Hierarchical Full Access** across every module in the platform rather than the prior Option A "Admin blocked from clinical routes" silo, paired with a dynamic **User Permission Matrix** where higher roles manage module permissions strictly for users in **roles below their own** and cannot alter their own permissions.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Duolingo × UP Diliman / UPIS Visual Overhaul (Inside & Outside):** Transform Login, Public Concern Portal, modals, navigation shell, and every module view using Duolingo-inspired tactile geometry, clean vector emblem animation, and official UP Diliman / UPIS colors.
2. **Late-Adulthood Readability & Full-Space Layout:** Significantly enlarge base typography (`17px` default / `19px` optional Comfort toggle, `16px+` controls/tables, `26px–32px` headings), enforce `>= 48px` interactive targets, and replace the narrow single-bar header + portal tabs with a **collapsible left sidebar** spanning the full screen width comfortably across desktop, tablet, and mobile.
3. **Two-Column Split Login Page:**
   - **Left column:** UPIS logo/crest + `"University of the Philippines Integrated School"` + `"Campus Sentinel: School Behavior Monitoring System"` + live academic year/quarter pill.
   - **Right column:** Focused institutional Google Sign-In card (plus MFA setup/challenge flow when required, `DEMO_MODE`-only quick persona selector, and link to Public Concern & Hotlines).
4. **Zero Hardcoded Copy / Unnecessary Bloat:** Replace hardcoded school names, sample phrases, hotlines, `"Option A"` / `"PMP"` implementation jargon labels, and static UI chrome with clean plain-English copy hydrated dynamically from `SystemSettings`.
5. **Hierarchical Full Access & User Permission Matrix:**
   - `SUPER_ADMIN` (`Rank 5`) and `ADMIN` (`Rank 4`) hold full permissions across every module (`Student`, `Teacher/GLC/SWC`, `Counselor`, `Principal`, `Admin`, `RBAC`).
   - Fine-grained per-user `permissions_json` overrides layered on top of role defaults, enforced on both backend middleware (`RequirePermission`) and frontend sidebar navigation.
   - Strict downward-only permission editing: `Rank(actor) > Rank(target) && actor.ID !== target.ID`, and callers can only grant/toggle permissions they themselves possess.

### Non-Goals
- Rebuilding Google OAuth2 / TOTP MFA protocols or changing SQLite/Postgres schema engines.
- Removing RA 10173 student parental consent / student assent gating for `STUDENT` users, SLA timers, or clinical/security audit logging.

### Anti-Goals (Failure Conditions)
- A Permission Matrix whose switches change sidebar visibility without server-side API enforcement (or vice versa, causing `403` errors when an Admin opens Counseling, Teaching, Principal, or Wellness modules).
- Tiny `11px–12px` low-contrast labels anywhere inside primary workflows, tables, or forms.
- Allowing any user to escalate their own permissions, edit peers of equal rank, or edit accounts above their rank.

---

## 3. Architectural Approaches Considered

1. **Approach A — Capability-Driven Unified Shell + Backend Permission Matrix Middleware *(Selected)*:**
   Keep the 5 canonical DB roles (`STUDENT`, `TEACHER`, `COUNSELOR`, `PRINCIPAL`, `ADMIN`) alongside computed hierarchy rank (`SUPER_ADMIN = 5`, `ADMIN = 4`, `PRINCIPAL = 3`, `COUNSELOR = 2`, `TEACHER = 1`, `STUDENT = 0`) and a validated `permissions_json` capability map per user. Enforce `RequirePermission(...)` across all API route groups, update handler scoping so Admins and cross-role grantees get full school-wide views, and replace isolated role portals with one collapsible sidebar-driven shell.
2. **Approach B — Admin Full-Access Bypass + UI-Only Toggles *(Rejected)*:**
   Grants Admin access across route groups while keeping non-admin routes locked by coarse role checks and only filtering frontend tabs via JSON flags. Rejected because toggling extra capabilities onto a Principal, Counselor, or Teacher would either fail with API `403` or require refactoring route permissions anyway.
3. **Approach C — Separate `SUPER_ADMIN` DB Role + Normalized `user_permissions` Join Table *(Rejected)*:**
   Creates a 6th DB role enum and relational join table. Rejected as unnecessary schema churn that breaks existing `ADMIN` account compatibility without adding capability value.

---

## 4. Visual & Accessibility Design Specification

### Color Palette (UP Diliman / UPIS)
- **UP Maroon (Primary Identity / Structural Accent):** `#7B1113` (Hover `#911619`, Tactile Lip `#4F090B`, Soft Tint `#FDF2F2`, Border `#EAC5C6`)
- **UP Forest Green (Primary Action CTA / Positive State):** `#014421` (Hover `#015D2D`, Tactile Lip `#002813`, Soft Tint `#ECFDF3`, Border `#A7F3D0`)
- **UP Sunburst Gold (Highlights, Badges, Super-Admin Crown, Streaks):** `#F3C623` (Hover `#FACC15`, Tactile Lip `#B98900`, Soft Tint `#FEF9E6`, Ink `#422006`)
- **Warm Ivory Canvas & Surfaces:** Canvas `#FAF8F5`, Card Surface `#FFFFFF`, Card Border `#E5DFD7`, Card Tactile Bottom Lip `0 4px 0 #E5DFD7`
- **High-Contrast Typography Ink:** Primary Ink `#1C1917`, Secondary Ink `#44403C`, Muted Ink `#57534E` (all meeting WCAG AA+ contrast for older eyes)

### Typography & Late-Adulthood Ergonomics
- Load Google Fonts **`Nunito`** (rounded, friendly Duolingo-style geometric display & button type) and **`Plus Jakarta Sans`** (clean, wide-aperture UI/reading font) in `frontend/index.html`.
- Global accessible baseline in `frontend/src/index.css`:
  - Root/Body text: **`17px` (`1.0625rem`)** default (`19px` when `"Comfort XL"` text toggle is active via root CSS class), line-height `1.6`.
  - Inputs, Selects, Buttons, Sidebar links, Table cells: minimum **`16px`**, height **`48px+`** on buttons and inputs.
  - Card Headings: **`20px–24px` (`font-extrabold`)**; Page Titles: **`28px–34px` (`font-extrabold`)**.
  - Badges / Metadata: minimum **`13px–14px` bold** — eliminate unreadable `10px`/`11px` labels on operational screens.

### Duolingo Tactile Motion & Crest (`CampusLogo.tsx`)
- Replace existing indigo emblem in `CampusLogo.tsx` and `public/favicon.svg` with a bright, crisp UP Diliman / UPIS × Duolingo vector crest in UP Maroon, UP Forest Green, and Gold with gentle hover tilt/bounce and subtle float animation.
- Add `.duo-card`, `.duo-btn-green`, `.duo-btn-maroon`, `.duo-btn-gold`, and `.duo-btn-outline` utility classes (`rounded-2xl`, `border-2`, `border-b-4`, `active:border-b-2 active:translate-y-[2px]`, smooth spring hover transitions).
- Ensure interactive animations respect `prefers-reduced-motion`.

---

## 5. Layout & UI Flows

### A. Pre-Login: 2-Column Split Login Page (`LoginPage.tsx`)
- Full-height responsive container (`min-h-screen`, max content width `1280px`, `grid-cols-1 lg:grid-cols-12`, generous padding).
- **Left Column (`lg:col-span-6`):**
  - Animated `CampusLogo` badge (`size={88}`) + subtle UP Maroon / Forest Green pill (`AY {academic_year} · {academic_quarter}` hydrated from `settings`).
  - Primary School Title: **`University of the Philippines Integrated School`** (dynamically falls back only to `settings.school_name`, styled prominently).
  - System Title & Subtitle: **`Campus Sentinel: School Behavior Monitoring System`** (combining `settings.system_title` and `settings.system_tagline`).
  - Three large visual pill highlights (Student Support, Early Risk Monitoring, Unified Guidance Care) using Duolingo-style bordered icon badges.
- **Right Column (`lg:col-span-6`):**
  - Elevated `.duo-card` housing:
    - Large heading: **`Sign in to your account`**
    - Prominent Duolingo-style tactile **Continue with Google** button (`min-h-[56px]`, full Google icon, calls existing OAuth2 `initTokenClient` with `prompt: 'select_account'`).
    - When `MFA_SETUP_REQUIRED` or `MFA_REQUIRED` is active: clear step-by-step TOTP QR setup & large 6-digit numeric input box.
    - When `authConfig.demo_mode === true` ONLY: collapsible `"Developer Sandbox Login"` panel (never rendered in production).
    - Prominent secondary tactile CTA linking to **`Public Concern & Emergency Hotlines`** (`#/public`).

### B. Inside the System: Collapsible Sidebar Shell (`SidebarShell.tsx`)
- Replaces the top horizontal tab strip + standalone portal headers with a unified application frame:
  - **Left Collapsible Sidebar (`aside`):**
    - Expanded width **`w-80` (`320px`)** showing UPIS emblem + Campus Sentinel label, collapse button (`ChevronLeft` / `PanelLeftClose`), and grouped module links built dynamically from `user.effective_permissions`.
    - Collapsed desktop width **`w-24` (`96px`)** displaying large crisp `24px` icons inside tactile maroon/green active pill highlights with readable hover tooltips + expand toggle.
    - Mobile & tablet: clean slide-over drawer triggered from the top bar hamburger button.
    - Every active link uses a chunky UP Maroon / Forest Green Duolingo pill style with clear `16px` bold labels and subtle entry motion.
  - **Slim Top Utility Header:**
    - Left: Mobile menu button + current module title & domain breadcrumb + live `settings.academic_year` badge.
    - Right: **`Aa` Text Size Toggle** (`Standard 17px` / `Large 19px`), **`Daily Reflection`** tactile gold/green button, **`Safety & Hotlines`** tactile maroon-outline modal button, `DEMO_MODE`-only quick persona switcher (when `demo_mode && is_admin`), and **User Profile Dropdown** (`Edit Profile & Account`, `Log Out`) with large user avatar + full name + role pill.
  - **Full-Width Fluid Content Area:** Renders directly to the right of the sidebar across the remaining screen width (`flex-1 min-w-0 p-5 sm:p-8 lg:p-10`), maximizing left/right space without cramped centering bottlenecks.

### C. Sidebar Module Structure & Portal Refactoring
Rather than locking each user to one rigid page component, each existing portal exposes clean module views switched directly by the sidebar's `activeModule` state:
- **Student & Community Wellness (`StudentPortal` views):**
  - `wellness_kudos` — Kudos Wall
  - `wellness_vent` — Private Vent Box
  - `wellness_concerns` — Concern Reports
  - `wellness_mood` — Daily Mood Check
- **Advisory & Escalation (`TeacherPortal` views):**
  - `teacher_monitoring` — Class Monitoring (Roster, Absences, Quick Moods & Behavioral Observations)
  - `teacher_concerns` — Escalated Concerns & Informal Filing
  - `incident_file` — File Formal Incident
  - `incident_glc` — GLC Review Queue
  - `incident_swc` — SWC Evaluation Queue
- **Guidance & Clinical Services (`CounselorPortal` views):**
  - `counselor_dashboard` — Risk Radar & 360 Student Profiles
  - `counselor_vent` — Student Vent Inbox
  - `counselor_concerns` — Concerns Triage & External Intake
  - `counselor_cases` — Counseling Cases & Encounters
  - `counselor_incidents` — Formal Incidents Monitor
  - `counselor_audit` — Clinical Access Audit
- **Principal & Institutional Analytics (`PrincipalPortal` & `ReportsPanel` views):**
  - `principal_overview` — School Overview & Trends
  - `principal_incidents` — Major Sanction Approvals
  - `reports_analytics` — Analytics & CSV Export
- **Administration & Governance (`AdminPortal` & `PermissionMatrixPanel` views):**
  - `admin_users` — Directory & Role Management
  - `rbac_manage` — **User Permission Matrix (RBAC)**
  - `admin_consents` — RA 10173 Consent Registry
  - `admin_classes` — Classes & CSV Import
  - `admin_settings` — System Settings & Risk Rules
  - `admin_libraries` — Verse & Quote Library
  - `admin_retention` — Retention Disposal
  - `admin_audit` — Security Audit

Default landing module per role (first permitted item for that role's natural home domain):
- `ADMIN` / `SUPER_ADMIN` -> `admin_users` (with all 5 domain groups accessible in the sidebar!)
- `PRINCIPAL` -> `principal_overview`
- `COUNSELOR` -> `counselor_dashboard`
- `TEACHER` -> `teacher_monitoring`
- `STUDENT` -> `wellness_kudos`

### D. Cleanup of Hardcoded Texts & Unnecessary Information
- Sweep all frontend components (`LoginPage`, `PublicConcernPage`, `SafetyHotlinesModal`, `PrivacyGateModal`, `ProfileModal`, `DailyWidgetBanner`, `ReportsPanel`, all 5 Portals) to:
  - Always display `settings.school_name`, `settings.school_short_name`, `settings.system_title`, `settings.system_tagline`, `settings.academic_year`, `settings.academic_quarter`, and emergency hotlines dynamically from `SettingsContext` (using neutral defaults only before settings fetch completes).
  - Remove internal/PMP implementation labels (`Option A RBAC`, `Zero Clinical Data Access (Option A)`, `PMP 5.10`, `PMP 6.x`, redundant instruction paragraphs) in favor of warm, concise, self-explanatory user copy.
  - Ensure no demo user lists appear anywhere when `authConfig.demo_mode === false`.

---

## 6. Backend Hierarchical RBAC & User Permission Matrix Architecture

### Hierarchy Rank Definition
Computed consistently on backend & exposed on user JSON (`is_super_admin`, `hierarchy_rank`):
- **`5` (`SUPER_ADMIN`):** Active `ADMIN` whose email matches `database.GetBootstrapSuperAdminEmail()` (`gersanibalerwin@gmail.com` or `SUPER_ADMIN_EMAIL` env var)
- **`4` (`ADMIN`):** Role `ADMIN`
- **`3` (`PRINCIPAL`):** Role `PRINCIPAL`
- **`2` (`COUNSELOR`):** Role `COUNSELOR`
- **`1` (`TEACHER`):** Role `TEACHER`
- **`0` (`STUDENT`):** Role `STUDENT`

### User Model Extension (`backend/internal/model/models.go`)
- Add `PermissionsJSON string` (`gorm:"type:text"`, `json:"-"`) to `User`.
- Add transient computed response fields (`gorm:"-"`) populated via `HydrateUserRBAC(&user)` so every API auth/user payload returns:
  - `is_super_admin bool` (`json:"is_super_admin"`)
  - `hierarchy_rank int` (`json:"hierarchy_rank"`)
  - `effective_permissions map[string]bool` (`json:"effective_permissions"`)
  - `custom_permissions map[string]bool` (`json:"custom_permissions,omitempty"`)

### Canonical Permission Catalog (26 Module Keys)
Grouped into 5 domains in a single Go source-of-truth slice (`AllPermissionCatalog`) and exposed via `GET /api/rbac/matrix` so the frontend does not duplicate permission metadata:
- **Wellness:** `wellness_kudos`, `wellness_vent`, `wellness_concerns`, `wellness_mood`
- **Monitoring & Escalation:** `teacher_monitoring`, `teacher_concerns`, `incident_file`, `incident_glc`, `incident_swc`
- **Counseling & Clinical:** `counselor_dashboard`, `counselor_vent`, `counselor_concerns`, `counselor_cases`, `counselor_incidents`, `counselor_audit`
- **Principal & Reports:** `principal_overview`, `principal_incidents`, `reports_analytics`
- **Administration:** `admin_users`, `rbac_manage`, `admin_consents`, `admin_classes`, `admin_settings`, `admin_libraries`, `admin_retention`, `admin_audit`

Default permissions per base role before `PermissionsJSON` overrides:
- **`ADMIN` / `SUPER_ADMIN`:** All 26 keys permanently `true` (cannot be restricted).
- **`PRINCIPAL`:** `principal_overview`, `principal_incidents`, `reports_analytics`.
- **`COUNSELOR`:** `counselor_dashboard`, `counselor_vent`, `counselor_concerns`, `counselor_cases`, `counselor_incidents`, `counselor_audit`, `reports_analytics`, `teacher_concerns`, `incident_file`, `wellness_kudos`.
- **`TEACHER`:** `teacher_monitoring`, `teacher_concerns`, `incident_file`, `wellness_kudos`, plus `incident_glc` when `IsGLC == true` and `incident_swc` when `IsSWCMember == true`.
- **`STUDENT`:** `wellness_kudos`, `wellness_vent`, `wellness_concerns`, `wellness_mood`.

### Middleware & Endpoint Migration (`middleware/auth.go` & `handler/router.go`)
- `AuthMiddleware()` hydrates `EffectivePermissions` and `HierarchyRank` onto `currentUser` on every authenticated request.
- Replace coarse `RequireRole(...)` route guards with `middleware.RequirePermission(key)` / `middleware.RequireAnyPermission(keys...)` (including `POST /api/kudos` -> `RequirePermission("wellness_kudos")` and `GET /api/kudos` -> `RequireAnyPermission("wellness_kudos", "teacher_monitoring", "counselor_dashboard")`).
- Retain `RequireStudentConsentAndAssent()` strictly for `RoleStudent` (non-student staff & Admins accessing wellness routes are unaffected by parental consent gating).
- Keep `Rank`-aware teacher flag behavior (`incident_glc` / `incident_swc` routes check `RequirePermission("incident_glc")` / `RequirePermission("incident_swc")`, replacing `RequireTeacherFlag`).

### Handler Scoping & Wellness Isolation Adjustments
1. **`counselorCanAccessGrade(u, grade)` (`helpers.go`) & Clinical Queues (`counselor.go`):** Allow Grades 7–12 access if caller is `ADMIN`/`SUPER_ADMIN` or is not grade-range-restricted (`Role != RoleCounselor` or `AssignedGradeStart == nil`), preserving grade-pair isolation for `COUNSELOR` accounts that have `AssignedGradeStart` / `AssignedGradeEnd`. Additionally, `GetCounselorDashboard`, `GetCounselorVentInbox`, and clinical student queries filter exclusively to users whose `role == 'STUDENT'` so staff/Admin test entries never appear in clinical student queues.
2. **Staff Isolation on Student Wellness Endpoints (`Option 2A — Selected by User`, `wellness.go`, `risk_engine.go`, `reports.go`):** Admins and non-student staff holding `wellness_kudos`, `wellness_vent`, or `wellness_mood` can interactively post Kudos, log personal moods, and write/read personal Vent Box entries, while:
   - `service.EvaluateStudentRisk(db, userID)` returns immediately without creating `RiskEvaluation`, `RiskSnapshot` (`grade 0`), or staff alert emails whenever the user's `Role != RoleStudent`.
   - `GetCounselorVentInbox` and counselor student lists ignore `VentThread`s belonging to non-`STUDENT` users (`users.role = 'STUDENT'`).
   - `reports.go` cohort counts (`self_mood_entries`, `total_vent_entries`, `cohort_progress`) filter to `users.role = 'STUDENT'`.
3. **`monitoring.go` (`GetTeacherClasses`, `LogAbsence`, `DeleteAbsence`, `LogTeacherMoodFlag`, `CreateObservation`, `GetTeacherAbsences`, `GetTeacherMoodFlags`, `GetTeacherObservations`, `GetTeacherEscalatedConcerns`):** For callers with `Role == RoleTeacher`, enforce section adviser scoping (`adviser_id = u.ID`). For elevated staff (`Role != RoleTeacher`, e.g., `ADMIN` / `SUPER_ADMIN` / `PRINCIPAL` / `COUNSELOR` with `teacher_monitoring`), serve school-wide active classes and rosters cleanly so Admins have real full access without needing dummy homeroom assignments.
4. **`incidents.go` (`GetGLCIncidents`, `GetSWCIncidents`):** Scope by `GLCGradeLevel` / `SWCGradeLevel` only when set on the user; otherwise return school-wide queue items cleanly for `ADMIN` / `SUPER_ADMIN` / global grantees.
5. **Zero-PII Redaction in `reports.go` (`buildReportsPayload` & `ExportReportCSV` — Engineering Call):** Individual student PII rows (`student_rows` in JSON and individual at-risk rows in CSV export) are included **only** when the caller is `ADMIN`, `SUPER_ADMIN`, `COUNSELOR` (within grade scope), or explicitly holds `counselor_dashboard`. Any `PRINCIPAL`, `TEACHER`, or `STUDENT` granted `reports_analytics` without `counselor_dashboard` receives strictly aggregated numbers with zero student PII across both JSON and CSV endpoints.
6. **`GetStudentDirectoryLookup` (`handler`):** Ensure `RequireAnyPermission("wellness_concerns", "teacher_monitoring", "teacher_concerns", "incident_file", "counselor_concerns", "counselor_dashboard")` covers Admins and all authorized staff.

### New RBAC Matrix API Endpoints (`backend/internal/handler/rbac.go`)
- **`GET /api/rbac/matrix`** (requires `rbac_manage`):
  - Returns `actor_id`, `actor_rank`, `permission_catalog` (labels, keys, groups), `role_defaults`, and `users` list (ordered by `hierarchy_rank desc, last_name asc`) including `effective_permissions`, `custom_permissions`, `can_edit_permissions`, `can_reset_to_default` (true only if actor holds all default keys of the target's role), and lock reason (`"SELF"`, `"EQUAL_OR_HIGHER_RANK"`, `"FULL_ACCESS_ROLE"`, or `""`).
- **`PUT /api/rbac/users/:id/permissions`** (requires `rbac_manage`):
  - Payload: `{ "permissions": { "<key>": true | false } }` (partial or full map) or `{ "reset_to_default": true }`.
  - Guards:
    1. `target.ID == actor.ID` -> `403`: `"You cannot edit your own permissions."`
    2. `Rank(actor) <= Rank(target)` -> `403`: `"You can only edit permissions for users in roles strictly below yours."`
    3. `target.Role == ADMIN || target.IsSuperAdmin` -> `403`: `"Admin and Super-Admin accounts retain full access to all system modules."`
    4. Any requested permission change where `!actorEffectivePermissions[key]` -> `403`: `"You cannot grant or modify permissions you do not hold."`
    5. **`reset_to_default: true` Subset Check (Engineering Call):** Validate that every built-in default key for `target.Role` is held by the actor (`actorEffectivePermissions[defaultKey]`); reject `403` if a subordinate attempts to restore defaults they themselves do not hold. (`ADMIN` / `SUPER_ADMIN` hold all 26 keys, so reset always succeeds for them.)
    6. Unknown keys -> `400 Bad Request`.
  - Updates `target.PermissionsJSON` (and keeps `IsGLC` / `IsSWCMember` flags synchronized when `incident_glc` / `incident_swc` are toggled), logs `RBAC_PERMISSIONS_UPDATED` in `SecurityAuditLog`, and returns the updated hydrated user.
- **User Provisioning & Role/Status Hierarchy in `admin.go` (`Option 1A — Selected by User` + Engineering Call):**
  - `CreateAdminUser` (`POST /api/admin/users`) and `UpdateAdminUserRoleFlags` (`PATCH /api/admin/users/:id/role`) enforce strict ceiling `Rank(requestedRole) < Rank(actor)`: **only `SUPER_ADMIN` (`Rank 5`)** can create new `ADMIN` (`Rank 4`) users or promote/demote `ADMIN` accounts, while regular `ADMIN`s (`Rank 4`) manage `PRINCIPAL` (`Rank 3`) through `STUDENT` (`Rank 0`) and subordinate `admin_users` grantees manage only roles strictly below their own.
  - `UpdateAdminUserRoleFlags`, `UpdateAdminUserStatus`, and `ResetAdminUserMFA` enforce `actor.ID != target.ID` and `Rank(actor) > Rank(target)`.
  - **Reset Overrides on Role Change (Engineering Call):** Whenever `UpdateAdminUserRoleFlags` changes `target.Role`, clear `target.PermissionsJSON = ""` so stale elevated overrides from an old role never carry over to a reassigned or demoted user.

### Dedicated User Permission Matrix UI (`PermissionMatrixPanel.tsx`)
- Rendered inside `rbac_manage` sidebar view (accessible to `SUPER_ADMIN`, `ADMIN`, and any subordinate granted `rbac_manage`).
- Top explanation banner + **Search & Role Filter** + horizontal/card responsive permission matrix grouped cleanly by domain (`Wellness`, `Monitoring`, `Counseling`, `Principal`, `Administration`).
- Clear visual hierarchy status per row:
  - Own row: Badge `"Your Account (Protected)"` — all switches locked.
  - Higher/equal role or Admin/Super-Admin row: Badge `"Full Access — Protected"` or `"Higher / Equal Role — Read Only"`.
  - Editable lower-role rows: Tactile Duolingo toggle switches (`48x28px`) per permission key (disabled for keys the caller themselves does not hold), dirty-change highlight, **"Save Permissions"** action, and **"Reset Role Defaults"** action (enabled when `can_reset_to_default` is true), with instant toast confirmation.

---

## 7. Verification Strategy

1. **Backend (`backend/`):**
   - Update `role_permissions_test.go` to verify **Hierarchical Full Access**:
     - `SUPER_ADMIN` (`gersanibalerwin@gmail.com`) and `ADMIN` access Counselor, Principal, Teacher, GLC, SWC, Wellness, Reports, and Admin routes (`200 OK`).
     - Subordinate RBAC guards: users without granted permissions still get `403`; Counselors remain grade-pair scoped; Teachers remain section-adviser scoped; Principals/Teachers/Students granted `reports_analytics` without clinical access see zero student PII in JSON & CSV exports.
     - Provisioning & role-change hierarchy (`Option 1A`): only `SUPER_ADMIN` can create or promote `ADMIN` accounts (`403` for lower roles); changing a user's role clears stale `PermissionsJSON` overrides.
     - Staff wellness isolation (`Option 2A`): Admin/staff Vent, Mood, and Kudos entries succeed cleanly without entering Counselor `VentInbox` or triggering `EvaluateStudentRisk`.
     - Downward-only Permission Matrix rules: `ADMIN` can edit `PRINCIPAL`/`COUNSELOR`/`TEACHER`/`STUDENT`, cannot edit self (`403`) or `SUPER_ADMIN` (`403`) or peer `ADMIN` (`403`); `PRINCIPAL` granted `rbac_manage` can edit `TEACHER`/`STUDENT` only for permissions they hold and receives `403` when targeting `ADMIN` or self or trying to escalate/reset unheld permissions; newly granted permission unlocks corresponding endpoint (`200 OK`) cleanly.
   - Run `go vet ./...` and `go test -count=1 ./...` cleanly.
2. **Frontend (`frontend/`):**
   - Update Vite TypeScript build & lint checks (`npm run lint` — `0` errors, `npm run build` clean production bundle).
   - Live browser / visual inspection check (via `browser` subagent against local Vite/API or dev server) verifying the 2-column UPIS × Duolingo login page, UP Maroon/Forest Green/Gold palette, enlarged late-adulthood typography, collapsible sidebar across roles, and working User Permission Matrix toggles.
