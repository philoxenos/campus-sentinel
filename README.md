# Campus Sentinel — Academic Behavioral Monitoring & Student Welfare Platform

Campus Sentinel is a decision-support ("Detect & Flag, Not Decide & Act") behavioral monitoring, wellness journaling, formal disciplinary workflow, and RA 10173 compliance platform engineered for **Grades 7–12** secondary schools (**UPIS**).

---

## Option A Role Architecture & Security Isolation

Campus Sentinel enforces **5 canonical roles** plus Teacher escalation flags with strict least-privilege separation at every API route and UI module:

1. **Student (`STUDENT`)**:
   - Protected by **RA 10173 Parental Consent & Student Assent Gate** (`PENDING` / `GIVEN` / `WITHDRAWN`) plus first-use privacy disclosures.
   - **Kudos Wall**: Anonymous peer encouragement feed with silent conversion of distress/harmful text directly to the Guidance Counselor Vent Inbox without shaming the student.
   - **Private Vent Space**: Confidential 1-on-1 journal with their assigned Grade-Pair Guidance Counselor (`ComfortPreference` defaults to `NONE`; opt-in `BIBLE_VERSE` WEB, `GENERAL_QUOTE`, or `MINDFULNESS` with `"Show Another"` cycling). Never used as grounds for disciplinary action.
   - **Named Peer Concern Reporting**: Trusted student directory lookup isolating reporter identity in `ConcernReportReporter`.
   - **Optional Daily Mood Check-In**: Toggleable by Admin (`enable_student_self_mood`).

2. **Teacher (`TEACHER`, with optional `is_glc` & `is_swc_member` flags)**:
   - **Advisory Roster & Absent-Only Logging**: Scoped strictly to `Class.AdviserID == teacher.ID`; auto-flags 3+ consecutive Mon–Fri unexcused absences.
   - **Ad-Hoc Quick Mood Flag** (`SAD`, `ANGRY`, `ANXIOUS`, `OKAY`, `HAPPY`) & **Behavioral Observations**.
   - **Escalated Advisory Concerns**: Shows Counselor directives while stripping reporter identity unless Counselor grants explicit consent (`DiscloseReporterIdentity`).
   - **Formal Incident Escalation (`PMP Sec. 5.10`)**:
     - `is_glc = true`: Unlocks **GLC Case Conference** tab (`MINOR -> SETTLED` or `MAJOR -> SWC_EVALUATION` with co-GLC self-review conflict-of-interest safeguard and 30 working-day SLA tracking).
     - `is_swc_member = true`: Unlocks **SWC Panel Review** tab (`SWC_EVALUATION -> PRINCIPAL_REVIEW`).
   - GLC & SWC flags grant **zero access** to Student Vent Space, Moods, or informal `ConcernReport`s.

3. **Guidance Counselor (`COUNSELOR`)**:
   - Scoped to assigned grade pairs (e.g., Grades 7–8, 9–10, 11–12).
   - **4-Tier Risk Matrix (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`)**: Configurable rolling evaluation (`30d` school-day absences, `14d` moods, `90d` observations, `30d` post-resolution formal incident decay, `POSITIVE_GROWTH = 0`) + **360° Student Profile** + **Resolve Flags**.
   - **Vent & Converted Kudos Inbox**, **Concerns Triage & External Intake**, **Counseling Cases & Encounters**, **6 Static Reports & UTF-8 BOM CSV Exports**, and **Clinical Audit Log**.

4. **Principal (`PRINCIPAL`)**:
   - Strictly **Aggregate-Only Oversight** across school-wide metrics and reports (zero student PII or clinical data).
   - **Major Sanctions Docket (`PRINCIPAL_REVIEW`)**: Receives subject student identification strictly for Major Formal Incidents forwarded by SWC to record final institutional decisions (`RESOLVED`).

5. **System Administrator (`ADMIN`)**:
   - **Strictly Zero Clinical Access**: Blocked (`403 Forbidden`) from Vent Space, Moods, Concerns, Formal Incidents, Counseling Cases, and Student Clinical Reports.
   - Manages **Users / Option A Teacher Flags / Counselor Grade Pairs / MFA Resets**, **RA 10173 Parent Consent Registry**, **Classes & Yearly CSV Merge Tool** (with diff preview, `CASE_HANDOFF` logging, new-enrollee `PENDING` consent gating, and bulk Grade 12 graduation), **Live Campus Customization & Risk Threshold Settings**, **Curated 96-Verse & 96-Quote Libraries**, **Retention & Disposal Console**, and **Technical Security Audit Log**.

6. **Universal Daily Inspiration Widget**:
   - Available for all 5 roles with deterministic rotation across 96 public-domain WEB Bible verses and 96 attributed quotes (`VERSE`, `WORD`, or `SKIP`).

---

## Authentication, Security & Legacy Migration

- **Server-Side Google Token Verification**: `/api/auth/google` verifies Google `id_token` or `access_token` directly with Google endpoints. Raw email sign-in is strictly blocked unless `DEMO_MODE=true`.
- **Mandatory TOTP 2FA**: Required for `ADMIN`, `COUNSELOR`, and `PRINCIPAL` accounts (or any user with `TOTPEnabled`), backed by Redis or in-memory MFA ticket storage.
- **Demo Sandbox Isolation**: `DEMO_MODE` defaults to `false`. Persona switching (`/api/auth/demo-switch`) requires both `DEMO_MODE=true`, an authenticated `ADMIN` session, and target `@sentinel.edu` synthetic accounts.
- **Idempotent Legacy Migration**: At startup, `MigrateLegacyData` preserves existing `sentinel_mysql_data` users (including `TOTPSecret` and edited profile names), converts legacy `GLC` accounts to `TEACHER` + `is_glc=true`, and backfills consent records, enrollment history, vent entries, kudos posts, and 4-tier risk scores.

---

## Production Deployment (Docker Hub & Oracle Ampere ARM64)

### Environment Variables

Configure these variables in Portainer or `.env`:

```env
GOOGLE_CLIENT_ID=<your-client-id>.apps.googleusercontent.com
JWT_SECRET=<strong-random-64-char-secret>
SUPER_ADMIN_EMAIL=gersanibalerwin@gmail.com
DEMO_MODE=false
CORS_ALLOWED_ORIGIN=https://sentinel.philoxenos.dev

# Optional Live SMTP Alerting (logged transparently as SIMULATED when unset)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=alerts@example.edu
SMTP_PASSWORD=<app-password>
SMTP_FROM=alerts@example.edu
```

### Multi-Arch Build & Push

```bash
# Backend API (linux/amd64 + linux/arm64 for Oracle Ampere)
docker buildx build --platform linux/amd64,linux/arm64 \
  -t philoxenos/campus-sentinel-api:latest \
  -f backend/Dockerfile backend --push

# Frontend Web (linux/amd64 + linux/arm64 for Oracle Ampere)
docker buildx build --platform linux/amd64,linux/arm64 \
  -t philoxenos/campus-sentinel-web:latest \
  -f frontend/Dockerfile frontend --push
```

---

## Local Verification & Testing

### Backend (Go 1.26)
```bash
cd backend
go test -count=1 ./...
```

### Frontend (React 19 + TypeScript + Vite + Tailwind CSS v4)
```bash
cd frontend
npm install
npm run lint
npm run build
```

---

Developed by **MSIT Group 10** for the **University of the Philippines Integrated School (UPIS)** Guidance Office.
