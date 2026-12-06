# Campus Sentinel Duolingo × UPIS Redesign & Hierarchical RBAC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Campus Sentinel's visual experience (Duolingo tactile aesthetic + UP Diliman / UPIS Maroon, Forest Green, and Gold palette + late-adulthood large typography + 2-column login + collapsible full-width sidebar) alongside full-stack Hierarchical RBAC and an editable User Permission Matrix.

**Architecture:** Extend `model.User` with `PermissionsJSON`, computed hierarchy rank (`0..5`), and a single Go source-of-truth catalog of 26 module permissions exposed via `/api/rbac/matrix` and enforced by `RequirePermission` middleware on every route. Refactor the frontend into one `SidebarShell` driving permission-filtered views across all 5 portals plus a dedicated `PermissionMatrixPanel`, with all branding, emergency hotlines, and academic metadata hydrated dynamically from `SettingsContext`.

**Tech Stack:** Go 1.24, Gin, GORM (SQLite/PostgreSQL), React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Oxlint.

**Spec:** [2026-12-06-duolingo-upis-redesign-rbac-design.md](file:///c:/Users/gersa/OneDrive/Desktop/Web%20App/campus-sentinel/docs/superpowers/specs/2026-12-06-duolingo-upis-redesign-rbac-design.md)

## Global Constraints

- Hierarchy ranks: `SUPER_ADMIN` (`ADMIN` matching `GetBootstrapSuperAdminEmail()`, default `gersanibalerwin@gmail.com`) = `5` > `ADMIN` = `4` > `PRINCIPAL` = `3` > `COUNSELOR` = `2` > `TEACHER` = `1` > `STUDENT` = `0`.
- `SUPER_ADMIN` (`5`) and `ADMIN` (`4`) hold all 26 module permissions permanently `true`.
- Downward-only editing: callers cannot edit their own permissions/status/role, cannot edit equal or higher rank (`Rank(actor) > Rank(target)` required), cannot create/promote roles `>= Rank(actor)` (`Option 1A`), and cannot grant/modify/reset keys they do not hold.
- Staff Wellness Isolation (`Option 2A`): non-`STUDENT` accounts granted wellness permissions work interactively without creating clinical student Vent Inbox entries, `RiskEvaluation`/`RiskSnapshot` records, or inflating `reports.go` student counts.
- Reports PII redaction: JSON `student_rows` and CSV `at-risk` student PII export require `ADMIN`/`SUPER_ADMIN`/`COUNSELOR` or explicit `counselor_dashboard`; all other roles receive aggregates only.
- Theme tokens: UP Maroon `#7B1113`, UP Forest Green `#014421`, UP Gold `#F3C623`, Warm Canvas `#FAF8F5`, Card Surface `#FFFFFF`, Base Body `17px` (`19px` in Comfort XL toggle), Controls/Inputs `>= 16px` and `min-h-[48px]`, Tactile 3D borders (`border-2 border-b-4`).
- Zero hardcoded `CAMPUS SENTINEL` / `UPIS` / `Option A` / `PMP` jargon or static demo persona lists outside `demo_mode === true`.

## Review Focus

1. **Stale JWT vs Live RBAC Mutation:** After an Admin modifies a subordinate's permissions or changes their role, subsequent API calls using the subordinate's existing JWT must immediately obey live DB `PermissionsJSON` and cleared role overrides (`middleware/auth.go`, `admin.go` -> covered in Task 2).
2. **Privilege Escalation via Indirect Endpoints:** Subordinates granted `admin_users` or `rbac_manage` attempting to mint/promote an `ADMIN`, deactivate self/peers, or call `reset_to_default: true` for unheld role defaults must receive `403` (`admin.go`, `rbac.go` -> covered in Task 2).
3. **Staff Wellness Entries Polluting Clinical Queues:** `ADMIN`/staff submitting Vent/Mood/Kudos must succeed (`200`/`201`) without appearing in `GetCounselorVentInbox`, triggering `EvaluateStudentRisk`, or changing `reports.go` counts (`risk_engine.go`, `counselor.go`, `reports.go` -> covered in Task 2).
4. **Non-Clinical Role CSV/JSON PII Leak:** `TEACHER`/`STUDENT`/`PRINCIPAL` granted `reports_analytics` without `counselor_dashboard` calling `/api/reports/overview` or `/api/reports/export?type=at-risk` must receive zero student PII (`reports.go` -> covered in Task 2).
5. **Frontend Infinite Re-Fetch / Viewport Overflow on Sidebar Switch:** Rapidly switching across cross-domain modules or toggling Comfort XL / mobile drawer must never stack `onError` re-renders or truncate matrix columns without clean horizontal scroll (`SidebarShell.tsx`, `PermissionMatrixPanel.tsx` -> covered in Tasks 5–7).

---

### Task 1: Backend Canonical RBAC Catalog, Hierarchy Ranks & Permission Resolution

**Files:**
- Create: `backend/internal/model/rbac.go`
- Modify: `backend/internal/model/models.go:27-60`
- Test: `backend/internal/model/rbac_test.go`

**Interfaces:**
- Consumes: `model.User`, `model.Role*` constants from `backend/internal/model/models.go`
- Produces:
  - `PermissionDefinition` (`Key`, `Label`, `Description`, `Group` string) & `AllPermissionCatalog []PermissionDefinition` (26 keys)
  - `HierarchyRank(u User, superAdminEmail string) int`
  - `IsSuperAdminUser(u User, superAdminEmail string) bool`
  - `DefaultPermissionsForUser(u User) map[string]bool`
  - `ResolveUserPermissions(u User) (effective map[string]bool, custom map[string]bool)`
  - `HydrateUserRBAC(u *User, superAdminEmail string)` & `HydrateUsersRBAC(users []User, superAdminEmail string)`
  - `ValidatePermissionPatch(actor User, target User, requested map[string]bool, resetToDefault bool, superAdminEmail string) (normalizedJSON string, err error, statusCode int)`

- [ ] **Step 1: Write failing unit tests in `backend/internal/model/rbac_test.go`**

```go
package model_test

import (
	"net/http"
	"testing"

	"campus-sentinel/backend/internal/model"
)

func TestHierarchyRankAndSuperAdminFullAccess(t *testing.T) {
	super := model.User{ID: 1, Email: "gersanibalerwin@gmail.com", Role: model.RoleAdmin}
	admin := model.User{ID: 2, Email: "admin@sentinel.edu", Role: model.RoleAdmin}
	principal := model.User{ID: 3, Email: "principal@sentinel.edu", Role: model.RolePrincipal}
	teacherGLC := model.User{ID: 4, Email: "glc@sentinel.edu", Role: model.RoleTeacher, IsGLC: true}
	student := model.User{ID: 5, Email: "stu@sentinel.edu", Role: model.RoleStudent}

	if got := model.HierarchyRank(super, "gersanibalerwin@gmail.com"); got != 5 {
		t.Fatalf("expected super admin rank 5, got %d", got)
	}
	if got := model.HierarchyRank(admin, "gersanibalerwin@gmail.com"); got != 4 {
		t.Fatalf("expected admin rank 4, got %d", got)
	}
	model.HydrateUserRBAC(&super, "gersanibalerwin@gmail.com")
	model.HydrateUserRBAC(&admin, "gersanibalerwin@gmail.com")
	for _, def := range model.AllPermissionCatalog {
		if !super.EffectivePermissions[def.Key] || !admin.EffectivePermissions[def.Key] {
			t.Fatalf("expected full 26-key access on admin/super_admin, missing %s", def.Key)
		}
	}
	model.HydrateUserRBAC(&teacherGLC, "gersanibalerwin@gmail.com")
	if !teacherGLC.EffectivePermissions["incident_glc"] || teacherGLC.EffectivePermissions["admin_users"] {
		t.Fatalf("unexpected GLC defaults: %+v", teacherGLC.EffectivePermissions)
	}
	model.HydrateUserRBAC(&principal, "gersanibalerwin@gmail.com")
	if !principal.EffectivePermissions["principal_overview"] || principal.EffectivePermissions["counselor_dashboard"] {
		t.Fatalf("unexpected principal defaults: %+v", principal.EffectivePermissions)
	}
	_ = student
}

func TestValidatePermissionPatchHierarchyAndAntiEscalation(t *testing.T) {
	superEmail := "gersanibalerwin@gmail.com"
	admin := model.User{ID: 2, Email: "admin@sentinel.edu", Role: model.RoleAdmin}
	otherAdmin := model.User{ID: 3, Email: "admin2@sentinel.edu", Role: model.RoleAdmin}
	principal := model.User{
		ID: 4, Email: "principal@sentinel.edu", Role: model.RolePrincipal,
		PermissionsJSON: `{"rbac_manage":true}`,
	}
	teacher := model.User{ID: 5, Email: "teacher@sentinel.edu", Role: model.RoleTeacher}

	// Self edit blocked
	if _, _, code := model.ValidatePermissionPatch(admin, admin, map[string]bool{"wellness_kudos": false}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 editing self, got %d", code)
	}
	// Peer admin edit blocked
	if _, _, code := model.ValidatePermissionPatch(admin, otherAdmin, map[string]bool{"wellness_kudos": false}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 editing equal rank admin, got %d", code)
	}
	// Principal with rbac_manage cannot grant unheld admin_settings to Teacher
	if _, _, code := model.ValidatePermissionPatch(principal, teacher, map[string]bool{"admin_settings": true}, false, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 granting unheld permission, got %d", code)
	}
	// Principal with rbac_manage CAN grant held reports_analytics to Teacher
	raw, err, code := model.ValidatePermissionPatch(principal, teacher, map[string]bool{"reports_analytics": true}, false, superEmail)
	if err != nil || code != http.StatusOK || raw == "" {
		t.Fatalf("expected 200 granting held permission to lower rank, got code=%d err=%v raw=%q", code, err, raw)
	}
	// Subordinate reset_to_default rejected when actor lacks Teacher default keys (e.g. teacher_monitoring)
	if _, _, code := model.ValidatePermissionPatch(principal, teacher, nil, true, superEmail); code != http.StatusForbidden {
		t.Fatalf("expected 403 resetting defaults actor does not hold, got %d", code)
	}
	// Admin reset_to_default succeeds cleanly
	if rawReset, err, code := model.ValidatePermissionPatch(admin, teacher, nil, true, superEmail); err != nil || code != http.StatusOK || rawReset != "" {
		t.Fatalf("expected 200 empty json on admin reset, got code=%d err=%v raw=%q", code, err, rawReset)
	}
}
```

- [ ] **Step 2: Run unit test to verify it fails**

Run: `Set-Location backend; go test ./internal/model/...`
Expected: FAIL (`undefined: model.HierarchyRank`, etc.)

- [ ] **Step 3: Add `PermissionsJSON` + transient RBAC JSON fields to `backend/internal/model/models.go` and create `backend/internal/model/rbac.go`**

Extend `User` struct in `backend/internal/model/models.go` with `PermissionsJSON string` (`gorm:"type:text"`, `json:"-"`), `IsSuperAdmin bool` (`gorm:"-" json:"is_super_admin"`), `HierarchyRank int` (`gorm:"-" json:"hierarchy_rank"`), `EffectivePermissions map[string]bool` (`gorm:"-" json:"effective_permissions"`), and `CustomPermissions map[string]bool` (`gorm:"-" json:"custom_permissions,omitempty"`).
Implement `rbac.go` with the exact 26 canonical keys across the 5 domain groups (`Wellness`, `Monitoring`, `Counseling`, `Principal`, `Administration`), `DefaultPermissionsForUser`, override merge (clearing stale overrides matching defaults so JSON stays compact), `ValidatePermissionPatch` (checking self, `Rank(actor) > Rank(target)`, target `ADMIN`/`SUPER_ADMIN`, valid key lookup, `actorEffective[key]`, and `reset_to_default` subset check), and helper `CanActorResetUserDefaults`.

- [ ] **Step 4: Run tests to verify Task 1 passes**

Run: `Set-Location backend; go vet ./internal/model/...; go test -v -count=1 ./internal/model/...`
Expected: PASS (`TestHierarchyRankAndSuperAdminFullAccess`, `TestValidatePermissionPatchHierarchyAndAntiEscalation`)

- [ ] **Step 5: Commit Task 1**

```powershell
git add backend/internal/model/models.go backend/internal/model/rbac.go backend/internal/model/rbac_test.go
git commit -m "feat(rbac): add 26-key capability catalog, hierarchy ranks, and patch validation"
```

---

### Task 2: Backend RBAC Middleware, Matrix API, Provisioning Ceiling & Wellness Isolation

**Files:**
- Create: `backend/internal/handler/rbac.go`
- Modify: `backend/internal/middleware/auth.go`
- Modify: `backend/internal/handler/router.go`
- Modify: `backend/internal/handler/auth.go`
- Modify: `backend/internal/handler/admin.go`
- Modify: `backend/internal/handler/helpers.go`
- Modify: `backend/internal/handler/counselor.go`
- Modify: `backend/internal/handler/monitoring.go`
- Modify: `backend/internal/handler/incidents.go`
- Modify: `backend/internal/handler/reports.go`
- Modify: `backend/internal/service/risk_engine.go`
- Test: `backend/internal/handler/role_permissions_test.go`

**Interfaces:**
- Consumes: `model.HydrateUserRBAC`, `model.HydrateUsersRBAC`, `model.HierarchyRank`, `model.ValidatePermissionPatch`, `model.CanActorResetUserDefaults`, `model.AllPermissionCatalog`, `database.GetBootstrapSuperAdminEmail()`
- Produces:
  - `middleware.RequirePermission(key string) gin.HandlerFunc` & `middleware.RequireAnyPermission(keys ...string) gin.HandlerFunc`
  - `handler.GetRBACMatrix(c *gin.Context)` (`GET /api/rbac/matrix`)
  - `handler.UpdateUserPermissions(c *gin.Context)` (`PUT /api/rbac/users/:id/permissions`)
  - Updated `buildReportsPayload` / `ExportReportCSV` redacting PII unless caller is `ADMIN`/`SUPER_ADMIN`/`COUNSELOR` or holds `counselor_dashboard`
  - Updated `EvaluateStudentRisk` no-op for `Role != RoleStudent`

- [ ] **Step 1: Update `backend/internal/handler/role_permissions_test.go` with Hierarchical Full Access, Option 1A, Option 2A, PII redaction, and Matrix tests**

Write comprehensive HTTP tests verifying:
1. `SUPER_ADMIN` (`gersanibalerwin@gmail.com`) and `ADMIN` (`admin@sentinel.edu`) receive `200 OK` across `/api/counselor/dashboard`, `/api/counselor/vent-inbox`, `/api/teacher/classes`, `/api/incidents/glc`, `/api/incidents/swc`, `/api/principal/dashboard`, `/api/reports/overview`, `/api/rbac/matrix`, and interactive `/api/vent` + `/api/student/moods` + `/api/kudos`.
2. Option 2A isolation: Admin `POST /api/vent` and `POST /api/student/moods` succeed (`201`), do NOT create `RiskEvaluation` rows for the Admin, do NOT surface in `/api/counselor/vent-inbox`, and do NOT increment `/api/reports/overview` student `self_mood_entries`.
3. Subordinate RBAC & Option 1A provisioning ceiling: `TEACHER` without `counselor_dashboard` gets `403` on `/api/counselor/dashboard`; `ADMIN` (`Rank 4`) receives `403` when trying to create or promote another `ADMIN` (`POST /api/admin/users` or `PATCH /api/admin/users/:id/role`), while `SUPER_ADMIN` (`Rank 5`) gets `201`/`200`; changing a user's role clears custom `PermissionsJSON`.
4. Permission Matrix downward editing: `ADMIN` (`Rank 4`) grants `reports_analytics` to `TEACHER` via `PUT /api/rbac/users/:id/permissions` -> Teacher now gets `200` on `/api/reports/overview` with `pii_redacted: true` and redacted CSV `at-risk` output (no student names/IDs); `ADMIN` cannot edit self or `SUPER_ADMIN` or peer `ADMIN` (`403`); Counselor grade-pair scoping and Teacher advisory scoping remain enforced for regular `COUNSELOR`/`TEACHER` accounts.

- [ ] **Step 2: Run handler permission tests to confirm failure against current Option A code**

Run: `Set-Location backend; go test -v -run "TestStrictOptionA|TestHierarchical" ./internal/handler/...`
Expected: FAIL (`ADMIN` receives `403`, `/api/rbac/matrix` returns `404`)

- [ ] **Step 3: Update `backend/internal/middleware/auth.go`**

Hydrate RBAC onto `user` right after loading `user` in `AuthMiddleware()` (`model.HydrateUserRBAC(&user, database.GetBootstrapSuperAdminEmail())`), add `RequirePermission(key string)` and `RequireAnyPermission(keys ...string)` checking `user.EffectivePermissions[k]` (logging clear `"Insufficient permission: requires ..."` `403` JSON), and remove unused `RequireTeacherFlag` (or delegate it to `RequirePermission("incident_glc"/"incident_swc")`).

- [ ] **Step 4: Create `backend/internal/handler/rbac.go` and update `router.go`, `auth.go`, `admin.go`**

- `rbac.go`: Implement `GetRBACMatrix` (returns `actor_id`, `actor_rank`, `permission_catalog`, `users` list with `can_edit_permissions`, `can_reset_to_default`, `lock_reason`) and `UpdateUserPermissions` (validates patch via `model.ValidatePermissionPatch`, synchronizes `IsGLC` when `incident_glc` toggles and `IsSWCMember` when `incident_swc` toggles on `RoleTeacher`, logs `RBAC_PERMISSIONS_UPDATED`, returns hydrated user).
- `router.go`: Migrate all authenticated groups/routes cleanly to `middleware.RequirePermission(...)` / `RequireAnyPermission(...)`, mounting `GET /api/rbac/matrix` and `PUT /api/rbac/users/:id/permissions` under `RequirePermission("rbac_manage")`. Note: `POST /api/auth/demo-switch` uses `RequirePermission("admin_users")`; `/api/concerns` & `/api/students/directory-lookup` use `RequireAnyPermission(...)` matching all 26-key consumers.
- `auth.go`: Call `model.HydrateUserRBAC(&user, ...)` before returning `user` in `GoogleAuth`, `VerifyMFA`, `DemoSwitchUser`, `GetMe`, `UpdateProfile`.
- `admin.go`: Call `model.HydrateUsersRBAC` in `ListAdminUsers` and `model.HydrateUserRBAC` in mutations; enforce `Rank(req.Role) < Rank(actor)` in `CreateAdminUser` & `UpdateAdminUserRoleFlags` (`Option 1A`); enforce `actor.ID != target.ID && Rank(actor) > Rank(target)` in `UpdateAdminUserRoleFlags`, `UpdateAdminUserStatus`, `ResetAdminUserMFA`; clear `target.PermissionsJSON = ""` whenever `target.Role` changes in `UpdateAdminUserRoleFlags`.

- [ ] **Step 5: Update `helpers.go`, `counselor.go`, `monitoring.go`, `incidents.go`, `reports.go`, `risk_engine.go` for Hierarchical Access & Option 2A**

- `service/risk_engine.go`: Return early cleanly in `EvaluateStudentRisk` when `student.Role != model.RoleStudent`.
- `helpers.go`: Update `counselorCanAccessGrade(u, grade)` so `u.Role == model.RoleAdmin` or (`u.Role != model.RoleCounselor`) returns `true` (school-wide Grades 7–12), keeping `AssignedGradeStart..AssignedGradeEnd` scoping when `u.Role == model.RoleCounselor`.
- `counselor.go`: Filter `GetCounselorDashboard` and `GetCounselorVentInbox` to `Role == RoleStudent` (`Joins("JOIN users ...")` on `VentThread` / `profiles` where `users.role = 'STUDENT'`) so Admin/staff test entries never pollute clinical queues.
- `monitoring.go`: When `u.Role == model.RoleTeacher`, enforce `adviser_id = u.ID` and `verifyTeacherAdvisesStudent`; when elevated (`u.Role != model.RoleTeacher` holding `teacher_monitoring`), query all active classes/absences/moods school-wide; update `reporterType` in `CreateConcernReport` to handle `ADMIN`/`PRINCIPAL` cleanly.
- `incidents.go`: Allow all-grade queue access in `GetGLCIncidents`/`GetSWCIncidents` when `u.Role != model.RoleTeacher` or `GLCGradeLevel`/`SWCGradeLevel` is `nil`.
- `reports.go`: Compute `canSeeClinicalPII := u.Role == model.RoleAdmin || u.Role == model.RoleCounselor || u.EffectivePermissions["counselor_dashboard"]`; set `redactPII := !canSeeClinicalPII` consistently in BOTH `buildReportsPayload` and `ExportReportCSV`; filter `DailyMood`/`VentEntry`/`KudosWallPost` cohort counts to `users.role = 'STUDENT'`.

- [ ] **Step 6: Run entire backend vet + test suite**

Run: `Set-Location backend; go vet ./...; go test -count=1 ./...`
Expected: Exit `0`, all packages (`database`, `handler`, `service`, `model`) PASS. Check existing `workflows_test.go` and `auth_mfa_test.go` pass without regression!

- [ ] **Step 7: Commit Task 2**

```powershell
git add backend/internal/
git commit -m "feat(rbac): enforce hierarchical permissions, provisioning ceiling, and wellness isolation"
```

---

### Task 3: Frontend UP Diliman / UPIS × Duolingo Design System, Crest Logo, Types & API

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/public/favicon.svg`
- Modify: `frontend/src/index.css`
- Modify: `frontend/src/components/CampusLogo.tsx`
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/services/api.ts`

**Interfaces:**
- Consumes: Backend RBAC user fields & `/api/rbac/*` endpoints from Task 2
- Produces:
  - CSS variables + utility classes (`.duo-card`, `.duo-btn-green`, `.duo-btn-maroon`, `.duo-btn-gold`, `.duo-btn-outline`, `.comfort-xl`)
  - Updated `User`, `PermissionDefinition`, `RBACMatrixUser`, `RBACMatrixResponse`, `ModuleKey` types in `frontend/src/types.ts`
  - `api.rbac.getMatrix()` & `api.rbac.updateUserPermissions(id, payload)` in `frontend/src/services/api.ts`

- [ ] **Step 1: Update `frontend/index.html` with `Nunito` + `Plus Jakarta Sans` fonts and UPIS Campus Sentinel title**

Keep existing Google Identity Services `<script>` and `favicon.svg` cache-busted link (`?v=4`); add Google Fonts preconnect + stylesheet for `Nunito:wght@600;700;800;900` & `Plus+Jakarta+Sans:wght@500;600;700;800`.

- [ ] **Step 2: Redesign `frontend/src/components/CampusLogo.tsx` and `frontend/public/favicon.svg` in UPIS × Duolingo aesthetic**

Build a friendly, crisp tactile vector emblem uniting a bold rounded UP Maroon `#7B1113` shield, UP Forest Green `#014421` academic laurel/pillars accent, and bright UP Gold `#F3C623` star/crest highlight with optional `animated?: boolean` hover tilt/bounce class.

- [ ] **Step 3: Replace `frontend/src/index.css` with UP Diliman / UPIS theme variables, large-text baseline (`17px` / `19px` `.comfort-xl`), tactile 3D Duolingo utility classes, and smooth animations**

Include accessible table/input defaults, `.duo-card`, `.duo-btn`, `.duo-btn-green`, `.duo-btn-maroon`, `.duo-btn-gold`, `.duo-btn-outline`, high-contrast scrollbars, and `@media (prefers-reduced-motion: reduce)` safeguard.

- [ ] **Step 4: Extend `frontend/src/types.ts` and `frontend/src/services/api.ts` for Permission Matrix**

Add `ModuleKey` union type matching all 26 Go permission keys, `is_super_admin`, `hierarchy_rank`, `effective_permissions: Record<string, boolean>`, `custom_permissions?: Record<string, boolean>` onto `User`, define `PermissionDefinition`, `RBACMatrixUser`, `RBACMatrixResponse`, and add `api.rbac.getMatrix` + `api.rbac.updateUserPermissions`.

- [ ] **Step 5: Verify frontend TypeScript + lint**

Run: `Set-Location frontend; npm run lint; npx tsc -b --noEmit`
Expected: Exit `0`, 0 errors.

- [ ] **Step 6: Commit Task 3**

```powershell
git add frontend/index.html frontend/public/favicon.svg frontend/src/index.css frontend/src/components/CampusLogo.tsx frontend/src/types.ts frontend/src/services/api.ts
git commit -m "feat(ui): establish UPIS x Duolingo design system, accessible typography, and RBAC API types"
```

---

### Task 4: 2-Column Split Login Page, Public Concern Page & Accessible Modals

**Files:**
- Modify: `frontend/src/pages/LoginPage.tsx`
- Modify: `frontend/src/pages/PublicConcernPage.tsx`
- Modify: `frontend/src/components/Toast.tsx`
- Modify: `frontend/src/components/ProfileModal.tsx`
- Modify: `frontend/src/components/SafetyHotlinesModal.tsx`
- Modify: `frontend/src/components/DailyWidgetBanner.tsx`
- Modify: `frontend/src/components/PrivacyGateModal.tsx`
- Modify: `frontend/src/components/StudentDirectoryPicker.tsx`

**Interfaces:**
- Consumes: `.duo-card`/`.duo-btn-*` classes, `CampusLogo`, `useSettings()`, `User` types from Task 3
- Produces: Redesigned pre-login screens and global modals matching the large-text UPIS × Duolingo visual language with dynamic copy

- [ ] **Step 1: Redesign `frontend/src/pages/LoginPage.tsx` as the 2-column UPIS × Duolingo split layout**

- Left column: animated `CampusLogo` (`size={92}`), prominent heading `settings.school_name || 'University of the Philippines Integrated School'`, subtitle `Campus Sentinel: School Behavior Monitoring System` (composed dynamically from `settings`), dynamic `AY {settings.academic_year} · {settings.academic_quarter}` UP Gold/Maroon badge, and 3 tactile highlight rows (`Wellness & Kudos`, `Early Behavioral Radar`, `Guided Student Care`).
- Right column: clean bordered `.duo-card` with chunky Google Sign-In CTA (`min-h-[56px]`, `18px` bold), TOTP MFA setup QR & challenge form, conditional `DEMO_MODE`-only quick persona buttons (omitted completely when `!authConfig.demo_mode`), and prominent bottom outline CTA to `#/public` Public Concern & Hotlines. Zero `"Option A"` / `"PMP"` jargon.

- [ ] **Step 2: Redesign `PublicConcernPage.tsx` and the 6 shared components (`Toast.tsx`, `ProfileModal.tsx`, `SafetyHotlinesModal.tsx`, `DailyWidgetBanner.tsx`, `PrivacyGateModal.tsx`, `StudentDirectoryPicker.tsx`)**

- Upgrade every input, select, button, and body paragraph to large readable typography (`16px–18px`), tactile `.duo-btn-*` controls, and UP Maroon / Forest Green / Gold accents.
- Hydrate every school label, hotline number, office email, and academic year exclusively from `useSettings()`, removing hardcoded hotline duplicates, static `UPIS-2026` placeholder locks (`e.g. UPIS-2026` -> neutral dynamic placeholder using `settings.school_short_name`), and `RA 10173` / `PMP` developer jargon in UI headers.

- [ ] **Step 3: Verify lint & TypeScript build**

Run: `Set-Location frontend; npm run lint; npx tsc -b --noEmit`
Expected: Exit `0`, 0 errors.

- [ ] **Step 4: Commit Task 4**

```powershell
git add frontend/src/pages/LoginPage.tsx frontend/src/pages/PublicConcernPage.tsx frontend/src/components/
git commit -m "feat(ui): redesign 2-column UPIS x Duolingo login, public page, and large-text modals"
```

---

### Task 5: Collapsible Sidebar Shell, Domain Module Catalog & App Wiring

**Files:**
- Create: `frontend/src/config/modules.ts`
- Create: `frontend/src/components/SidebarShell.tsx`
- Modify: `frontend/src/App.tsx`
- Delete: `frontend/src/components/Navbar.tsx`

**Interfaces:**
- Consumes: `User.effective_permissions`, `User.hierarchy_rank`, `User.is_super_admin`, `useSettings()`, modals from Task 4
- Produces:
  - `WORKSPACE_DOMAINS` & `ALL_MODULES` in `frontend/src/config/modules.ts` mapping all 26 permission keys 1-to-1 to labels, icons, domain headers, and default landing selection helper `getDefaultModuleForUser(user: User): ModuleKey`
  - `SidebarShell` wrapping full-width workspace content (`activeModule`, `onSelectModule`, collapsible desktop rail `320px`/`96px` persisted in `localStorage`, mobile drawer, slim top header with `Aa` Comfort XL toggle stored in `localStorage`, Daily Reflection button, Hotlines button, Profile dropdown with `Edit Profile` + `Log Out`, `DEMO_MODE`-only quick persona switcher when `authConfig.demo_mode && user.hierarchy_rank >= 4`)

- [ ] **Step 1: Create `frontend/src/config/modules.ts` defining all 26 modules grouped across the 5 domains**

Ensure exact 1-to-1 key parity with `AllPermissionCatalog` (`wellness_kudos`, `wellness_vent`, `wellness_concerns`, `wellness_mood`, `teacher_monitoring`, `teacher_concerns`, `incident_file`, `incident_glc`, `incident_swc`, `counselor_dashboard`, `counselor_vent`, `counselor_concerns`, `counselor_cases`, `counselor_incidents`, `counselor_audit`, `principal_overview`, `principal_incidents`, `reports_analytics`, `admin_users`, `rbac_manage`, `admin_consents`, `admin_classes`, `admin_settings`, `admin_libraries`, `admin_retention`, `admin_audit`) plus clean `getDefaultModuleForUser(user)` choosing the natural home module first (falling back to the first permitted key if custom).

- [ ] **Step 2: Create `frontend/src/components/SidebarShell.tsx` and update `frontend/src/App.tsx`, retiring `Navbar.tsx`**

- `SidebarShell.tsx`: Implement collapsible left sidebar with UP Maroon gradient brand header (`CampusLogo` + `settings.system_title`), large readable group titles and nav pills (`text-base font-bold py-3 px-4 rounded-2xl`), collapsed tooltip labels on hover, responsive mobile overlay drawer, and slim top header bar (`min-h-[72px]`).
- `App.tsx`: Manage `activeModule` state (validated whenever `user` changes or permissions update so user never stays stranded on a revoked module), apply `.comfort-xl` class on root container when toggled, and dispatch `activeModule` cleanly to the owning view (`StudentPortal`, `TeacherPortal`, `CounselorPortal`, `PrincipalPortal`, `AdminPortal`, `ReportsPanel`, or `PermissionMatrixPanel`). Include a clean `SidebarShell` module switch helper function (`renderWorkspaceModule`).

- [ ] **Step 3: Check build compilation (temporarily stubbing/passing `activeModule` props cleanly or coordinate interface alignment across Task 6 & Task 7 if portal props change)**

Note: In `App.tsx`, ensure portal props (`activeModule: ModuleKey`) match what Tasks 6 & 7 immediately wire — OR pass `activeModule` cleanly with matching default prop on existing portals first so Task 5 compiles green right away! Yes! Adding optional `activeModule?: ModuleKey` during transition keeps Task 5 independently green under `tsc -b` before Tasks 6–7 upgrade each portal!

Run: `Set-Location frontend; npm run lint; npx tsc -b --noEmit`
Expected: Exit `0`, 0 errors.

- [ ] **Step 4: Commit Task 5**

```powershell
git add frontend/src/config/modules.ts frontend/src/components/SidebarShell.tsx frontend/src/App.tsx
git rm frontend/src/components/Navbar.tsx
git commit -m "feat(ui): replace top-bar navigation with collapsible 26-module sidebar shell"
```

---

### Task 6: User Permission Matrix Panel & Admin / Principal / Reports Redesign

**Files:**
- Create: `frontend/src/components/PermissionMatrixPanel.tsx`
- Modify: `frontend/src/pages/AdminPortal.tsx`
- Modify: `frontend/src/pages/PrincipalPortal.tsx`
- Modify: `frontend/src/components/ReportsPanel.tsx`

**Interfaces:**
- Consumes: `api.rbac.*`, `api.admin.*`, `api.principal.*`, `api.reports.*`, `activeModule: ModuleKey`, `currentUser: User`
- Produces:
  - `PermissionMatrixPanel({ currentUser, onSuccess, onError })`
  - Refactored `AdminPortal` (`activeModule` routing across `admin_users`, `admin_consents`, `admin_classes`, `admin_settings`, `admin_libraries`, `admin_retention`, `admin_audit`)
  - Refactored `PrincipalPortal` (`activeModule` routing across `principal_overview`, `principal_incidents`)
  - Refactored `ReportsPanel` (tactile UPIS cards, accessible enlarged charts/tables, full width)

- [ ] **Step 1: Create `frontend/src/components/PermissionMatrixPanel.tsx`**

- Fetches `/api/rbac/matrix` cleanly (`onErrorRef` pattern to avoid toast/fetch loops).
- Top summary banner explaining downward hierarchy rule clearly in plain language.
- Search bar + Role filter pills + Domain group tabs (`All Domains`, `Wellness`, `Monitoring`, `Counseling`, `Principal`, `Administration`) so wide 26-column permission editing stays super clean and readable at `16px+` even on tablets!
- Each user row displays full name, email, role/crown badge (`SUPER_ADMIN`, `ADMIN`, etc.), status chip (`Your Account — Protected`, `Full Access — Role Inherited`, `Higher / Equal Role — Read Only`, or `Editable`), tactile `48x28px` Duolingo switches per permission key (disabled for locked rows or keys the caller doesn't hold), dirty state highlight, **Save Changes**, and **Reset Role Defaults** (`disabled={!u.can_reset_to_default}`).
- Updates UI smoothly after save and shows crisp success confirmation.

- [ ] **Step 2: Refactor `AdminPortal.tsx`, `PrincipalPortal.tsx`, and `ReportsPanel.tsx` for `activeModule`, large-text UPIS × Duolingo UI & Hierarchy Rules**

- Remove inner top pill tab bars (navigation now lives in `SidebarShell`).
- In `AdminPortal.tsx` (`admin_users`): Filter assignable role `<select>` options in Create User and Role Update rows strictly to roles below `currentUser.hierarchy_rank` (`Option 1A`: only `SUPER_ADMIN` sees `ADMIN` option in create/role selectors!), and lock action controls (`Role`, `Reset MFA`, `Deactivate`) cleanly when `actorRank <= targetRank || actor.id === target.id`. Keep CSV Builder, Consent Registry, Settings/Risk Rules, Verse & Quote Library, Retention Disposal, and Security Audit cleanly intact with generous padding, `.duo-card`/`.duo-btn-*` styling, and no hardcoded jargon. Fix pre-existing `only-export-components` lint cleanup if trivial or leave clean.
- In `PrincipalPortal.tsx` and `ReportsPanel.tsx`: Remove `"Option A RBAC"` jargon badge -> clean `"Aggregate School Overview (Privacy Protected)"`, upgrade all typography/stat tiles/tables to `16px+` high-contrast UP Maroon/Forest Green/Gold design.

- [ ] **Step 3: Verify lint & TypeScript build**

Run: `Set-Location frontend; npm run lint; npm run build`
Expected: Exit `0`, 0 errors.

- [ ] **Step 4: Commit Task 6**

```powershell
git add frontend/src/components/PermissionMatrixPanel.tsx frontend/src/pages/AdminPortal.tsx frontend/src/pages/PrincipalPortal.tsx frontend/src/components/ReportsPanel.tsx
git commit -m "feat(admin): add User Permission Matrix UI and redesign Admin/Principal/Reports modules"
```

---

### Task 7: Student, Teacher & Counselor Portals Redesign + Full End-to-End Verification

**Files:**
- Modify: `frontend/src/pages/StudentPortal.tsx`
- Modify: `frontend/src/pages/TeacherPortal.tsx`
- Modify: `frontend/src/pages/CounselorPortal.tsx`
- Modify: `frontend/src/App.tsx` (remove any transitional fallback prop if needed)

**Interfaces:**
- Consumes: `activeModule: ModuleKey`, `User`, `.duo-card`/`.duo-btn-*` theme classes
- Produces: Complete redesigned `StudentPortal`, `TeacherPortal`, and `CounselorPortal` views seamlessly driven by `SidebarShell`

- [ ] **Step 1: Refactor `StudentPortal.tsx`, `TeacherPortal.tsx`, and `CounselorPortal.tsx` to `activeModule` + UPIS × Duolingo Accessible Design**

- Remove redundant inline top tab strips from all 3 portals so the sidebar drives every view directly (`wellness_kudos`, `wellness_vent`, `wellness_concerns`, `wellness_mood`; `teacher_monitoring`, `teacher_concerns`, `incident_file`, `incident_glc`, `incident_swc`; `counselor_dashboard`, `counselor_vent`, `counselor_concerns`, `counselor_cases`, `counselor_incidents`, `counselor_audit`).
- Keep `onErrorRef` + functional state setters (`setAbsStudentId((prev) => ...)`, clean `useState(() => new Date().toISOString().slice(0, 10))` fixing TeacherPortal purity warning too!) so there are zero render loops or lint warnings.
- Upgrade all forms, tables, Risk badges (CRITICAL/HIGH/MEDIUM/LOW), Kudos Wall cards, Vent chat bubbles, 360 Student Profile modal, and Counseling Case drawers to large readable `16px–18px` UPIS × Duolingo cards, `min-h-[48px]` inputs/buttons, and full-width grids. Strip all `"PMP"`/`"Option A"` jargon and hardcoded copy (`Campus Sentinel` -> dynamic `settings`).

- [ ] **Step 2: Run full backend and frontend automated verification suites**

Run backend: `Set-Location backend; go vet ./...; go test -count=1 ./...`
Run frontend: `Set-Location frontend; npm run lint; npm run build`
Expected: Both exit `0` with zero test failures, zero lint errors, and clean Vite bundle output.

- [ ] **Step 3: Live browser verification**

Start backend (`go run ./cmd/api` with `DEMO_MODE=true` in test sandbox or verify local build) + frontend (`npm run dev`), and dispatch a `browser` subagent to visually inspect & test:
1. 2-column Login Page (left UPIS title + crest; right Google sign-in + demo selector if enabled).
2. Collapsible left sidebar (`expand` / `collapse` toggle + responsive check + large typography + UP Maroon/Forest Green/Gold visual harmony).
3. Super-Admin accessing Student/Teacher/Counselor/Principal/Admin modules cleanly with zero `403` loops.
4. User Permission Matrix (`rbac_manage`): self & equal/higher rows locked, toggling permission on a lower-ranked user saves & updates cleanly.

- [ ] **Step 4: Commit Task 7 & Final Verification Cleanups**

```powershell
git add frontend/src/pages/StudentPortal.tsx frontend/src/pages/TeacherPortal.tsx frontend/src/pages/CounselorPortal.tsx frontend/src/App.tsx
git commit -m "feat(portals): complete UPIS x Duolingo redesign for Student, Teacher, and Counselor workspaces"
```
