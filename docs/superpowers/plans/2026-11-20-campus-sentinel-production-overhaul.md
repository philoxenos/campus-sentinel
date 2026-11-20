# Campus Sentinel Production-Ready Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Overhaul Campus Sentinel from prototype to production-grade by enforcing 5 exact roles, restricting account deactivation to Admin and Concerned Reports to Guidance Counselor, replacing password auth with Google OAuth + Google Authenticator TOTP MFA, fixing mobile overflows, maximizing desktop UI space with new campus aesthetics, and provisioning MySQL 8.0 + Redis in Docker Compose.

**Architecture:** Go/Gin backend with GORM (MySQL 8.0) and Redis 7 for MFA session state, paired with a React 19 + TypeScript + Tailwind CSS frontend. Authentication transitions to Google OAuth2 token exchange followed by RFC 6238 TOTP verification, while role guards enforce strict access boundaries across API routes and portal views.

**Tech Stack:** Go (Gin, GORM, crypto, go-redis, pquerna/otp), React 19, TypeScript, Tailwind CSS, Lucide Icons, MySQL 8.0, Redis 7, Docker Compose, Traefik.

**Spec:** `docs/superpowers/specs/2026-11-20-campus-sentinel-production-overhaul-design.md`

## Global Constraints
- Exactly 5 roles: `STUDENT`, `TEACHER`, `COUNSELOR`, `GLC`, `ADMIN`.
- Only `ADMIN` role can deactivate accounts; self-deactivation is strictly prohibited.
- Only `COUNSELOR` role can view or manage Concerned / Incident Reports.
- All username and password login flows are permanently removed; only Google OAuth + TOTP MFA allowed.
- Zero horizontal overflow on mobile viewports ($\le 390$px).
- Prominent Campus Sentinel brand emblem featuring school building and student community aesthetic.
- Complete MySQL 8.0 + Redis 7 services included in `docker-compose.yml`.

## Review Focus
1. Inactive or non-enrolled user attempting Google sign-in: must receive 403 Forbidden with clear error message; no MFA ticket issued.
2. Non-Counselor (e.g. GLC, Teacher, Student, Admin) attempting to hit `/api/incidents`: must be rejected with 403 Forbidden.
3. TOTP code verification with expired or replayed ticket: must be rejected with 401 Unauthorized.
4. Mobile viewport ($\le 375$px): entire page width must stay within 100vw without horizontal scrolling.
5. Admin account self-deactivation: must return 400 Bad Request and remain active.

---

### Task 1: Backend Role Hardening & Permission Enforcement

**Files:**
- Modify: `backend/internal/model/models.go:7-16`
- Modify: `backend/cmd/api/main.go:90-118`
- Modify: `backend/internal/handler/handlers.go:940-985`
- Test: `backend/internal/handler/role_permissions_test.go`

**Interfaces:**
- Consumes: `model.Role` definitions, `middleware.RequireRole`
- Produces: Strict role isolation on `/api/incidents` (only `COUNSELOR`) and `/api/users/:id/status` (only `ADMIN`)

- [ ] **Step 1: Write the failing tests for role authorization**

Create `backend/internal/handler/role_permissions_test.go` testing that `/api/incidents` returns 403 for `GLC`, `TEACHER`, and `ADMIN`, returning 200 only for `COUNSELOR`. Also test that Admin cannot deactivate their own ID.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./backend/internal/handler -run TestRolePermissions -v`  
Expected: FAIL

- [ ] **Step 3: Update `model.Role` and Route Protection in `backend/internal/model/models.go` and `backend/cmd/api/main.go`**

Update `model.Role` constants:
```go
const (
	RoleStudent   Role = "STUDENT"
	RoleTeacher   Role = "TEACHER"
	RoleCounselor Role = "COUNSELOR"
	RoleGLC       Role = "GLC"
	RoleAdmin     Role = "ADMIN"
)
```
In `backend/cmd/api/main.go`, separate `/incidents` so it strictly requires `model.RoleCounselor`:
```go
// Exclusively Guidance Counselor Access for Incident Reports
counselorIncidents := protected.Group("/")
counselorIncidents.Use(middleware.RequireRole(model.RoleCounselor))
{
    counselorIncidents.GET("/incidents", handler.GetIncidents)
    counselorIncidents.PUT("/incidents/:id/status", handler.UpdateIncidentStatus)
}

// Shared Guidance Counselor & GLC Analytics Access
oversight := protected.Group("/")
oversight.Use(middleware.RequireRole(model.RoleCounselor, model.RoleGLC))
{
    oversight.GET("/dashboard/stats", handler.GetDashboardStats)
    oversight.GET("/dashboard/risk-matrix", handler.GetRiskMatrix)
    oversight.GET("/dashboard/student/:id", handler.GetStudentBehavioralProfile)
    oversight.GET("/reports/export-csv", handler.ExportCSV)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `go test ./backend/internal/handler -run TestRolePermissions -v`  
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/internal/model/models.go backend/cmd/api/main.go backend/internal/handler/handlers.go backend/internal/handler/role_permissions_test.go
git commit -m "feat(backend): enforce strict 5-role RBAC and restrict incident reports to counselor"
```

---

### Task 2: Backend Google OAuth + TOTP MFA with Redis

**Files:**
- Create: `backend/internal/database/redis.go`
- Create: `backend/internal/service/totp.go`
- Modify: `backend/internal/model/models.go:17-32`
- Modify: `backend/internal/handler/handlers.go:60-120`
- Modify: `backend/cmd/api/main.go:40-60`
- Test: `backend/internal/service/totp_test.go`
- Test: `backend/internal/handler/auth_mfa_test.go`

**Interfaces:**
- Consumes: `REDIS_ADDR` environment variable, Google Auth token
- Produces: `POST /api/auth/google`, `POST /api/auth/mfa-verify`, `GET /api/auth/config`, `POST /api/users/:id/reset-mfa`, `POST /api/users`

- [ ] **Step 1: Write failing tests for TOTP generation & validation**

Create `backend/internal/service/totp_test.go` verifying TOTP secret generation, QR URL generation, and rolling 6-digit code validation.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./backend/internal/service -run TestTOTP -v`  
Expected: FAIL

- [ ] **Step 3: Implement TOTP service and Redis client**

Add `pquerna/otp` to `backend/go.mod` (or clean RFC 6238 implementation) and `redis/go-redis/v9`.  
Implement `GenerateTOTPSecret(email string) (secret string, otpauthURL string, err error)` and `ValidateTOTP(code string, secret string) bool`.  
Implement Redis client in `backend/internal/database/redis.go` with functions to set temporary MFA tickets (`SetMFATicket(ticket string, data MFATicketData, ttl time.Duration)`) and retrieve them.

- [ ] **Step 4: Update Auth Handlers in `backend/internal/handler/handlers.go`**

1. Remove `Login` password handler.
2. Update `GoogleAuth`:
   - Checks if user exists by email and `is_active == true`. If not, return 403.
   - Generates a UUID `mfa_ticket` stored in Redis (TTL: 5 minutes).
   - If user has `totp_enabled == true`, returns `{ mfa_required: true, mfa_ticket: ticket, enrolled: true }`.
   - If user has `totp_enabled == false`, generates new secret, stores pending secret with `mfa_ticket` in Redis, and returns `{ mfa_required: true, mfa_ticket: ticket, enrolled: false, secret: secret, otpauth_url: url }`.
3. Implement `MFAVerify`:
   - Validates `mfa_ticket` in Redis.
   - Validates 6-digit code against user's secret.
   - If first time, sets `user.totp_secret = secret` and `user.totp_enabled = true` in MySQL.
   - Generates 24-hour JWT token and returns `{ token: token, user: user }`.
4. Implement `GetAuthConfig`: returns `{ google_client_id: os.Getenv("GOOGLE_CLIENT_ID") }`.
5. Implement `ResetUserMFA` (Admin only): sets `totp_enabled = false` and `totp_secret = ""`.
6. Implement `CreateUser` (Admin only): enrolls a new user with email, name, and role.

- [ ] **Step 5: Run tests to verify they pass**

Run: `go test ./backend/internal/service -v` and `go test ./backend/internal/handler -run TestAuthMFA -v`  
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/internal/database/redis.go backend/internal/service/totp.go backend/internal/model/models.go backend/internal/handler/handlers.go backend/cmd/api/main.go
git commit -m "feat(auth): implement Google OAuth + TOTP MFA workflow and Redis ticket store"
```

---

### Task 3: MySQL 8.0 Integration, Database Seeder & Docker Compose

**Files:**
- Modify: `backend/internal/database/db.go`
- Modify: `backend/internal/database/seeder.go`
- Create: `docker-compose.yml` (root)
- Test: `backend/internal/database/db_test.go`

**Interfaces:**
- Consumes: `MYSQL_DSN`, `REDIS_ADDR`
- Produces: MySQL 8.0 auto-migration, complete 5-role seeded academic dataset, container orchestration

- [ ] **Step 1: Write test for database initialization and seeder**

Create `backend/internal/database/db_test.go` verifying model schema auto-migration and 5-role user seeding.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./backend/internal/database -v`  
Expected: FAIL

- [ ] **Step 3: Update `seeder.go` and `db.go` for the 5 Clean Roles**

Update `SeedSyntheticData`:
- `admin@sentinel.edu` (Role: `RoleAdmin`)
- `counselor.santos@sentinel.edu` (Role: `RoleCounselor`)
- `glc.reyes@sentinel.edu` (Role: `RoleGLC`)
- `adviser.cruz@sentinel.edu` (Role: `RoleTeacher`)
- `student.juan@sentinel.edu`, `student.miguel@sentinel.edu`, `student.althea@sentinel.edu` (Role: `RoleStudent`)
Remove legacy passwords and populate initial academic records (attendance, observations, cases).

- [ ] **Step 4: Create root `docker-compose.yml`**

Include:
- `db`: `mysql:8.0` with volume `sentinel_db_data`, environment config, and healthcheck.
- `redis`: `redis:7-alpine` with volume `sentinel_redis_data` and healthcheck.
- `backend`: `sentinel_api` with `MYSQL_DSN` pointing to `sentinel_db:3306` and `REDIS_ADDR` to `sentinel_redis:6379`.
- `frontend`: `sentinel_web` with Traefik labels.
- External network `services_network`.

- [ ] **Step 5: Run database test to verify it passes**

Run: `go test ./backend/internal/database -v`  
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/internal/database/db.go backend/internal/database/seeder.go docker-compose.yml
git commit -m "feat(deploy): configure MySQL 8.0, Redis 7, 5-role seeder and Docker Compose"
```

---

### Task 4: Frontend Branding, Navbar & Mobile Zero-Overflow Fix

**Files:**
- Create: `frontend/src/components/CampusLogo.tsx`
- Modify: `frontend/src/components/Navbar.tsx`
- Modify: `frontend/src/index.css`
- Modify: `frontend/src/types.ts`
- Test: Build check (`npm run build`) in `frontend`

**Interfaces:**
- Consumes: User and Role types
- Produces: Responsive navigation bar without prototype clutter, new campus/student emblem, Admin "View As" toggle

- [ ] **Step 1: Create `CampusLogo.tsx`**

Build an aesthetic SVG emblem featuring a stylized academy building with classical pillars, open book base, and graduate caps with students motif in an indigo-to-purple gradient.

- [ ] **Step 2: Overhaul `Navbar.tsx`**

1. Remove the top `UPIS SYSTEM PROTOTYPE` compliance banner.
2. Remove the public `Switch Demo Persona` dropdown button.
3. Replace the old shield icon with `<CampusLogo className="w-9 h-9 sm:w-10 sm:h-10" />`.
4. Style the title `CAMPUS SENTINEL` with bold tracking and subtitle `Academic Behavioral Monitoring & Student Safety`.
5. For `ADMIN` users: Render an unobtrusive `Admin: View As [Role]` selector so the developer can switch preview perspective during demonstrations without separate accounts.
6. Responsive wrapping: ensure all elements flex-wrap or condense on screens $< 640$px with zero horizontal scroll.

- [ ] **Step 3: Update `frontend/src/index.css`**

Add `html, body { overflow-x: hidden; max-width: 100vw; }` to eliminate any possible horizontal scrollbar across all screen sizes.

- [ ] **Step 4: Run build to verify TypeScript & styling pass**

Run: `npm run build` in `frontend`  
Expected: PASS with 0 errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/CampusLogo.tsx frontend/src/components/Navbar.tsx frontend/src/index.css frontend/src/types.ts
git commit -m "feat(ui): add aesthetic campus emblem, remove prototype banner, fix mobile overflow"
```

---

### Task 5: Frontend Authentication Overhaul: Google OAuth + TOTP MFA Flow

**Files:**
- Modify: `frontend/src/pages/LoginPage.tsx`
- Modify: `frontend/src/services/api.ts`
- Modify: `frontend/src/App.tsx`
- Test: Build check (`npm run build`)

**Interfaces:**
- Consumes: Google Identity Services / API auth endpoints
- Produces: MFA verification interface with QR code display for Google Authenticator

- [ ] **Step 1: Update API client in `frontend/src/services/api.ts`**

1. Remove `login(credentials)` password call.
2. Add `getAuthConfig()`: fetches `{ google_client_id: string }`.
3. Update `googleAuth({ email, id_token, first_name, last_name, avatar_url })`.
4. Add `verifyMFA({ mfa_ticket, totp_code })`.
5. Add `createUser(userData)` and `resetUserMFA(userId)`.

- [ ] **Step 2: Redesign `LoginPage.tsx`**

1. Remove username and password input fields and submit button.
2. Remove 1-click demo persona cards.
3. Add prominent Google Sign-In button with official branding.
4. Add 2-step TOTP verification modal:
   - **Step 1 (First-time Enrollment):** Display the generated QR code (using an SVG or QR image generator) and secret key, with instructions: *"Open Google Authenticator on your phone, tap +, and scan this QR code"*.
   - **Step 2 (Code Entry):** 6-digit numeric input with auto-submit on length 6.
5. Emphasize the new Campus Sentinel logo and aesthetic branding on the login card.

- [ ] **Step 3: Run build to verify clean compilation**

Run: `npm run build` in `frontend`  
Expected: PASS with 0 errors.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/LoginPage.tsx frontend/src/services/api.ts frontend/src/App.tsx
git commit -m "feat(auth): complete frontend transition to Google OAuth + TOTP Google Authenticator"
```

---

### Task 6: Frontend Portals Scoping & Desktop Space Maximization

**Files:**
- Modify: `frontend/src/pages/CounselorPortal.tsx`
- Modify: `frontend/src/pages/AdminPortal.tsx`
- Modify: `frontend/src/pages/PublicConcernPage.tsx`
- Test: Build check (`npm run build`)

**Interfaces:**
- Consumes: Scoped roles (`COUNSELOR`, `GLC`, `ADMIN`)
- Produces: Strict portal view isolation, two-column public layout maximizing desktop space

- [ ] **Step 1: Restrict Concerned Reports in `CounselorPortal.tsx`**

1. Check `currentUser.role === 'COUNSELOR'`. If role is `'GLC'`, hide the `Incident Triage Queue (Concerned Reports)` tab and the unverified reports counter.
2. For GLC, display Grade Level Analytics, Risk Matrix, and Academic Attendance Trends.

- [ ] **Step 2: Update `AdminPortal.tsx`**

1. Add "Enroll User" modal button allowing Admin to pre-register any Google email with one of the 5 roles.
2. Add "Reset MFA" action button next to users in the directory table.
3. Ensure only Admin has access to account deactivation toggle.

- [ ] **Step 3: Redesign `PublicConcernPage.tsx` for Desktop Space Maximization**

1. Transform the layout into a balanced two-column desktop grid: `lg:grid lg:grid-cols-12 gap-8`.
2. **Left Column (8 cols):** Main incident reporting form and tracking lookup.
3. **Right Column (4 cols):** Aesthetic sidebar featuring:
   - Emergency assistance card with hotline phone buttons.
   - RA 10173 data privacy & anonymity guarantees.
   - Guidance Office support message and supportive quotes.
4. Collapses cleanly to single-column on mobile viewports with zero horizontal overflow.

- [ ] **Step 4: Run build to verify complete frontend passes**

Run: `npm run build` in `frontend`  
Expected: PASS with 0 errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/CounselorPortal.tsx frontend/src/pages/AdminPortal.tsx frontend/src/pages/PublicConcernPage.tsx
git commit -m "feat(ui): maximize desktop space with 2-column public layout, scope counselor reports, add admin enrollment"
```

---

### Task 7: Full System Verification & Walkthrough Verification

**Files:**
- Modify: `README.md`
- Test: Backend tests (`go test ./...`) and Frontend build (`npm run build`)

- [ ] **Step 1: Execute all backend tests**

Run: `cd backend && go test ./... -v`  
Expected: PASS for all packages.

- [ ] **Step 2: Execute frontend production build**

Run: `cd frontend && npm run build`  
Expected: Successful build without warnings or type errors.

- [ ] **Step 3: Update `README.md`**

Update documentation with:
1. Docker Compose setup instructions for Portainer.
2. Google OAuth credentials configuration in Google Cloud Console.
3. Google Authenticator MFA setup walkthrough for end users.
4. The 5 roles and permissions summary.

- [ ] **Step 4: Commit and finalize**

```bash
git add README.md
git commit -m "docs: update production deployment guide, Google OAuth and TOTP walkthrough"
```
