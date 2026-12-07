import type {
  AuthConfig,
  AbsenceLog,
  BehavioralObservation,
  ClassGroup,
  ClinicalAuditLog,
  ComfortItem,
  ComfortPreference,
  ConcernReport,
  ConsentRecord,
  CounselingCase,
  CounselorStudentSummary,
  DailyMood,
  DailyWidgetPayload,
  DirectoryStudent,
  FormalIncident,
  KudosWallPost,
  QuoteItem,
  RBACMatrixResponse,
  ReportsOverviewPayload,
  RiskEvaluation,
  Role,
  SecurityAuditLog,
  ServiceAlert,
  StudentProfile,
  SystemSettingsMap,
  TeacherMoodFlag,
  User,
  VentEntry,
  VentThread,
  VerseItem,
} from '../types';

const API_BASE = '/api';

let securityChallengeHandler: (() => void) | null = null;

export function setSecurityChallengeHandler(handler: (() => void) | null) {
  securityChallengeHandler = handler;
}

export function getAuthToken(): string | null {
  return localStorage.getItem('token');
}

export function setAuthToken(token: string) {
  localStorage.setItem('token', token);
}

export function removeAuthToken() {
  localStorage.removeItem('token');
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) || {}),
  };
  if (init.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    if (res.status === 403 && typeof data.error !== 'string') {
      securityChallengeHandler?.();
      throw new Error(
        'Security verification expired while inactive. Please extend or refresh your session.'
      );
    }
    const msg =
      typeof data.error === 'string'
        ? data.error
        : `Request failed (HTTP ${res.status} on ${path})`;
    throw new Error(msg);
  }
  return data as unknown as T;
}

export async function downloadAuthenticatedCSV(reportType: string) {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}/reports/export?type=${encodeURIComponent(reportType)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `CSV export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `campus-sentinel-${reportType}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  system: {
    getSettings: () => request<{ settings: SystemSettingsMap }>('/system/settings'),
  },

  auth: {
    getConfig: () => request<AuthConfig>('/auth/config'),
    googleLogin: (payload: { id_token?: string; access_token?: string; email?: string }) =>
      request<{
        status: 'OK' | 'MFA_REQUIRED' | 'MFA_SETUP_REQUIRED';
        token?: string;
        user?: User;
        mfa_ticket?: string;
        secret?: string;
        qr_code?: string;
        email?: string;
      }>('/auth/google', { method: 'POST', body: JSON.stringify(payload) }),
    verifyMFA: (mfa_ticket: string, totp_code: string) =>
      request<{ status: string; token: string; user: User }>('/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ mfa_ticket, totp_code }),
      }),
    demoSwitch: (email: string) =>
      request<{ token: string; user: User }>('/auth/demo-switch', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    getMe: () => request<{ user: User }>('/auth/me'),
    refreshSession: () => request<{ token: string; user: User }>('/auth/refresh', { method: 'POST' }),
    updateProfile: (payload: { first_name: string; last_name: string; avatar_url?: string; phone_number?: string; bio?: string }) =>
      request<{ user: User }>('/auth/profile', { method: 'PUT', body: JSON.stringify(payload) }),
    acceptDisclosure: (key: string) =>
      request<{ disclosures_accepted_json: string }>('/auth/disclosures/accept', {
        method: 'POST',
        body: JSON.stringify({ key }),
      }),
  },

  widget: {
    getDaily: () => request<DailyWidgetPayload>('/daily-widget'),
    respond: (choice: 'VERSE' | 'WORD' | 'SKIP', item_id?: number) =>
      request<{ response: unknown }>('/daily-widget/respond', {
        method: 'POST',
        body: JSON.stringify({ choice, item_id: item_id || 0 }),
      }),
  },

  directory: {
    lookupStudents: (q = '', grade = '') =>
      request<{ students: DirectoryStudent[] }>(
        `/students/directory-lookup?q=${encodeURIComponent(q)}&grade=${encodeURIComponent(grade)}`
      ),
  },

  publicPortal: {
    submitConcern: (payload: {
      subject_student_name: string;
      subject_grade_level?: number | null;
      reporter_name?: string;
      reporter_relationship?: string;
      reporter_contact?: string;
      category: string;
      location: string;
      observation_details: string;
    }) =>
      request<{ tracking_code: string; status: string }>('/public/concerns', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    trackConcern: (code: string) =>
      request<{ tracking_code: string; status: string; category: string; created_at: string; updated_at: string }>(
        `/public/concerns/track/${encodeURIComponent(code)}`
      ),
  },

  student: {
    getConsentStatus: () => request<{ consent_record: ConsentRecord }>('/student/consent-status'),
    recordAssent: () => request<{ consent_record: ConsentRecord }>('/student/assent', { method: 'POST' }),
    getKudos: () => request<{ posts: KudosWallPost[] }>('/kudos'),
    postKudos: (payload: { recipient_name: string; message: string; category: string }) =>
      request<{ posted: boolean; message: string }>('/kudos', { method: 'POST', body: JSON.stringify(payload) }),
    getVent: () => request<{ thread: VentThread; entries: VentEntry[]; comfort_item?: ComfortItem }>('/vent'),
    updateVentPreference: (comfort_preference: ComfortPreference) =>
      request<{ thread: VentThread; comfort_item?: ComfortItem }>('/vent/preference', {
        method: 'PATCH',
        body: JSON.stringify({ comfort_preference }),
      }),
    postVentEntry: (content: string) =>
      request<{ entry: VentEntry; comfort_item?: ComfortItem }>('/vent', {
        method: 'POST',
        body: JSON.stringify({ content }),
      }),
    getAnotherComfort: (preference: ComfortPreference, emotion: string, excludeId: number) =>
      request<{ comfort_item?: ComfortItem }>(
        `/vent/comfort/another?preference=${encodeURIComponent(preference)}&emotion=${encodeURIComponent(emotion)}&exclude_id=${excludeId}`
      ),
    getMoods: () => request<{ enabled: boolean; moods: DailyMood[] }>('/student/moods'),
    logMood: (payload: { score: number; note?: string; check_date?: string }) =>
      request<{ mood: DailyMood }>('/student/moods', { method: 'POST', body: JSON.stringify(payload) }),
  },

  concerns: {
    create: (payload: {
      subject_student_id?: number;
      subject_student_name?: string;
      category: string;
      location: string;
      observation_details: string;
    }) => request<ConcernReport>('/concerns', { method: 'POST', body: JSON.stringify(payload) }),
    getMine: () => request<{ concerns: ConcernReport[] }>('/concerns/mine'),
  },

  teacher: {
    getClasses: () =>
      request<{
        classes: ClassGroup[];
        roster: Array<{
          id: number;
          student_id_number: string;
          first_name: string;
          last_name: string;
          email: string;
          avatar_url: string;
          class_id: number;
          grade_level: number;
          section_name: string;
          consent_status: string;
          student_assent: boolean;
          absence_count_30d: number;
          has_unreviewed_flags: boolean;
        }>;
      }>('/teacher/classes'),
    getAbsences: () => request<{ absences: AbsenceLog[] }>('/teacher/absences'),
    logAbsence: (payload: { student_id: number; absence_date: string; reason: string; is_excused: boolean }) =>
      request<{ absence: AbsenceLog; risk_level: string }>('/teacher/absences', { method: 'POST', body: JSON.stringify(payload) }),
    deleteAbsence: (id: number) => request<{ deleted: boolean }>(`/teacher/absences/${id}`, { method: 'DELETE' }),
    getMoodFlags: () => request<{ mood_flags: TeacherMoodFlag[] }>('/teacher/mood-flags'),
    logMoodFlag: (payload: { student_id: number; check_date?: string; mood_selected: string; notes?: string }) =>
      request<{ mood_flag: TeacherMoodFlag; risk_level: string }>('/teacher/mood-flags', { method: 'POST', body: JSON.stringify(payload) }),
    getObservations: () => request<{ observations: BehavioralObservation[] }>('/teacher/observations'),
    createObservation: (payload: { student_id: number; category: string; severity: string; details: string; observation_date?: string }) =>
      request<{ observation: BehavioralObservation }>('/teacher/observations', { method: 'POST', body: JSON.stringify(payload) }),
    getEscalatedConcerns: () => request<{ concerns: ConcernReport[] }>('/teacher/concerns/escalated'),
  },

  incidents: {
    fileFormal: (payload: {
      student_id: number;
      title: string;
      incident_type: string;
      location: string;
      incident_date?: string;
      severity: string;
      description: string;
    }) => request<FormalIncident>('/incidents/formal', { method: 'POST', body: JSON.stringify(payload) }),
    getMine: () => request<{ incidents: FormalIncident[] }>('/incidents/formal/mine'),
    getGLCQueue: () => request<{ incidents: FormalIncident[] }>('/incidents/glc'),
    classifyByGLC: (id: number, payload: { classification: 'MINOR' | 'MAJOR'; glc_notes: string; settlement_details?: string; parent_contacted: boolean }) =>
      request<FormalIncident>(`/incidents/${id}/glc-classify`, { method: 'PATCH', body: JSON.stringify(payload) }),
    getSWCQueue: () => request<{ incidents: FormalIncident[] }>('/incidents/swc'),
    evaluateBySWC: (id: number, payload: { swc_recommendation: string; parent_contacted: boolean }) =>
      request<FormalIncident>(`/incidents/${id}/swc-evaluate`, { method: 'PATCH', body: JSON.stringify(payload) }),
  },

  counselor: {
    getDashboard: () =>
      request<{
        students: CounselorStudentSummary[];
        stats: { total_students: number; tier_counts: Record<string, number>; pending_vent_flags: number; open_concerns: number; open_incidents: number };
        alerts: ServiceAlert[];
      }>('/counselor/dashboard'),
    getStudentProfile: (id: number) =>
      request<{
        student: User;
        risk_evaluation: RiskEvaluation;
        absences: AbsenceLog[];
        teacher_moods: TeacherMoodFlag[];
        student_moods: DailyMood[];
        observations: BehavioralObservation[];
        vent_entries: VentEntry[];
        cases: CounselingCase[];
        formal_incidents: FormalIncident[];
      }>(`/counselor/students/${id}`),
    resolveFlags: (id: number) =>
      request<{ risk_evaluation: RiskEvaluation }>(`/counselor/students/${id}/resolve-flags`, { method: 'POST' }),
    getVentInbox: () => request<{ threads: VentThread[] }>('/counselor/vent-inbox'),
    reviewVentEntry: (id: number) => request<{ entry: VentEntry }>(`/counselor/vent/entries/${id}/review`, { method: 'POST' }),
    replyVentThread: (threadId: number, content: string) =>
      request<{ entry: VentEntry }>(`/counselor/vent/${threadId}/reply`, { method: 'POST', body: JSON.stringify({ content }) }),
    getKudos: () => request<{ posts: KudosWallPost[] }>('/counselor/kudos'),
    getConcerns: () => request<{ concerns: ConcernReport[]; teachers: User[] }>('/counselor/concerns'),
    createExternalConcern: (payload: {
      subject_student_id?: number;
      subject_student_name?: string;
      subject_grade_level?: number;
      external_reporter_name: string;
      external_reporter_relationship: string;
      external_contact?: string;
      category: string;
      location?: string;
      observation_details: string;
    }) => request<ConcernReport>('/counselor/concerns/external', { method: 'POST', body: JSON.stringify(payload) }),
    updateConcern: (
      id: number,
      payload: {
        status?: string;
        gc_notes?: string;
        escalated_to_teacher?: boolean;
        escalated_teacher_id?: number | null;
        disclose_reporter_identity?: boolean;
      }
    ) => request<ConcernReport>(`/counselor/concerns/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    getCases: () => request<{ cases: CounselingCase[] }>('/counselor/cases'),
    createCase: (payload: { student_id: number; case_title: string; stage: string; confidential_notes: string; parent_notified: boolean }) =>
      request<CounselingCase>('/counselor/cases', { method: 'POST', body: JSON.stringify(payload) }),
    updateCase: (
      id: number,
      payload: { case_title?: string; stage?: string; confidential_notes?: string; parent_notified?: boolean; ptc_date?: string; swc_recommendation?: string; principal_action?: string }
    ) => request<CounselingCase>(`/counselor/cases/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    addCaseEncounter: (caseId: number, payload: { mode: string; notes: string; follow_up_needed: boolean; encounter_date?: string }) =>
      request<unknown>(`/counselor/cases/${caseId}/encounters`, { method: 'POST', body: JSON.stringify(payload) }),
    getFormalIncidents: () => request<{ incidents: FormalIncident[] }>('/counselor/incidents/formal'),
    getAuditLogs: () => request<{ logs: ClinicalAuditLog[] }>('/counselor/audit-logs'),
  },

  principal: {
    getDashboard: () =>
      request<{
        summary: {
          active_students: number;
          consents_given: number;
          consents_pending: number;
          consents_withdrawn: number;
          absences_last_30_days: number;
          open_concerns: number;
          resolved_concerns: number;
          incidents_awaiting_decision: number;
          incidents_major_total: number;
          incidents_minor_total: number;
          incidents_sla_overdue: number;
        };
        risk_distribution: Array<{ risk_level: string; count: number }>;
        grade_breakdown: Array<{ grade_level: number; section_name: string; risk_level: string; count: number }>;
      }>('/principal/dashboard'),
    getIncidents: () => request<{ incidents: FormalIncident[] }>('/principal/incidents'),
    decideIncident: (id: number, payload: { principal_decision: string; parent_contacted: boolean }) =>
      request<FormalIncident>(`/principal/incidents/${id}/decide`, { method: 'PATCH', body: JSON.stringify(payload) }),
  },

  reports: {
    getOverview: () => request<ReportsOverviewPayload>('/reports/overview'),
  },

  admin: {
    getUsers: () => request<{ users: User[]; super_admin_email: string }>('/admin/users'),
    createUser: (payload: {
      email: string;
      first_name: string;
      last_name: string;
      role: Role;
      assigned_grade_start?: number | null;
      assigned_grade_end?: number | null;
      is_glc?: boolean;
      glc_grade_level?: number | null;
      is_swc_member?: boolean;
      swc_grade_level?: number | null;
      student_id_number?: string;
      class_id?: number | null;
    }) => request<{ user: User }>('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
    updateUserRoleFlags: (
      id: number,
      payload: {
        role?: Role;
        assigned_grade_start?: number | null;
        assigned_grade_end?: number | null;
        is_glc?: boolean;
        glc_grade_level?: number | null;
        is_swc_member?: boolean;
        swc_grade_level?: number | null;
      }
    ) => request<{ user: User }>(`/admin/users/${id}/role`, { method: 'PATCH', body: JSON.stringify(payload) }),
    updateUserStatus: (id: number, is_active: boolean) =>
      request<{ user: User }>(`/admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active }) }),
    resetUserMFA: (id: number) => request<{ user: User }>(`/admin/users/${id}/reset-mfa`, { method: 'POST' }),
    getConsents: () => request<{ students: StudentProfile[] }>('/admin/consents'),
    updateConsent: (
      studentId: number,
      payload: {
        status: string;
        given_by: string;
        relationship: string;
        notice_version?: string;
        class_id?: number | null;
        student_id_number?: string;
      }
    ) =>
      request<{ consent_record: ConsentRecord; student_active: boolean }>(`/admin/consents/${studentId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    getClasses: () => request<{ classes: ClassGroup[] }>('/admin/classes'),
    createClass: (payload: { grade_level: number; section_name: string; school_year?: string; adviser_id?: number | null }) =>
      request<{ class: ClassGroup }>('/admin/classes', { method: 'POST', body: JSON.stringify(payload) }),
    updateClass: (id: number, payload: { section_name?: string; school_year?: string; adviser_id?: number | null }) =>
      request<{ class: ClassGroup }>(`/admin/classes/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    previewCSVImport: (payload: { scope: 'WHOLE_SCHOOL' | 'SPECIFIC_GRADE'; target_grade?: number; csv_content: string }) =>
      request<{
        scope: string;
        target_grade: number;
        new_students: Array<Record<string, unknown>>;
        promoted_or_updated: Array<Record<string, unknown>>;
        unchanged: Array<Record<string, unknown>>;
        missing_from_csv: Array<{ student_id: number; student_id_number: string; name: string; grade_level: number; section_name: string }>;
        errors: string[];
      }>('/admin/students/import-preview', { method: 'POST', body: JSON.stringify(payload) }),
    commitCSVImport: (payload: { scope: 'WHOLE_SCHOOL' | 'SPECIFIC_GRADE'; target_grade?: number; academic_year: string; csv_content: string; archive_missing_ids: number[] }) =>
      request<{ created: number; updated: number; handoffs: number; archived: number }>('/admin/students/import-commit', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    graduateGrade12: () => request<{ graduated_count: number }>('/admin/students/graduate-grade12', { method: 'POST' }),
    getSettings: () => request<{ settings: Array<{ id: number; key: string; value: string; category: string }> }>('/admin/settings'),
    updateSettings: (updates: Record<string, string>) =>
      request<{ settings: Array<{ id: number; key: string; value: string; category: string }> }>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ updates }),
      }),
    getVerses: () => request<{ verses: VerseItem[] }>('/admin/libraries/verses'),
    createVerse: (v: Partial<VerseItem>) => request<{ verse: VerseItem }>('/admin/libraries/verses', { method: 'POST', body: JSON.stringify(v) }),
    updateVerse: (id: number, v: Partial<VerseItem>) => request<{ verse: VerseItem }>(`/admin/libraries/verses/${id}`, { method: 'PUT', body: JSON.stringify(v) }),
    deleteVerse: (id: number) => request<{ deleted: boolean }>(`/admin/libraries/verses/${id}`, { method: 'DELETE' }),
    getQuotes: () => request<{ quotes: QuoteItem[] }>('/admin/libraries/quotes'),
    createQuote: (q: Partial<QuoteItem>) => request<{ quote: QuoteItem }>('/admin/libraries/quotes', { method: 'POST', body: JSON.stringify(q) }),
    updateQuote: (id: number, q: Partial<QuoteItem>) => request<{ quote: QuoteItem }>(`/admin/libraries/quotes/${id}`, { method: 'PUT', body: JSON.stringify(q) }),
    deleteQuote: (id: number) => request<{ deleted: boolean }>(`/admin/libraries/quotes/${id}`, { method: 'DELETE' }),
    previewRetention: () =>
      request<{
        cutoffs: Record<string, string>;
        eligible_counts: { absences: number; moods: number; vents: number; closed_concerns: number; open_cases_protected: number };
      }>('/admin/retention/preview'),
    executeRetention: () =>
      request<{ status: string; purged_absences: number; purged_moods: number; purged_vents: number; scrubbed_concerns: number; protected_open_cases: number }>(
        '/admin/retention/execute',
        { method: 'POST', body: JSON.stringify({ confirm: true }) }
      ),
    getAuditLogs: () => request<{ logs: SecurityAuditLog[] }>('/admin/audit-logs'),
  },

  rbac: {
    getMatrix: () => request<RBACMatrixResponse>('/rbac/matrix'),
    updateUserPermissions: (
      id: number,
      payload: { permissions?: Record<string, boolean>; reset_to_default?: boolean }
    ) =>
      request<{ user: User }>(`/rbac/users/${id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
  },
};
