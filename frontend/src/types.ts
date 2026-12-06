export type Role = 'STUDENT' | 'TEACHER' | 'COUNSELOR' | 'PRINCIPAL' | 'ADMIN';

export type ModuleKey =
  | 'wellness_kudos'
  | 'wellness_vent'
  | 'wellness_concerns'
  | 'wellness_mood'
  | 'teacher_monitoring'
  | 'teacher_concerns'
  | 'incident_file'
  | 'incident_glc'
  | 'incident_swc'
  | 'counselor_dashboard'
  | 'counselor_vent'
  | 'counselor_concerns'
  | 'counselor_cases'
  | 'counselor_incidents'
  | 'counselor_audit'
  | 'principal_overview'
  | 'principal_incidents'
  | 'reports_analytics'
  | 'admin_users'
  | 'rbac_manage'
  | 'admin_consents'
  | 'admin_classes'
  | 'admin_settings'
  | 'admin_libraries'
  | 'admin_retention'
  | 'admin_audit';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type ConsentStatus = 'PENDING' | 'GIVEN' | 'WITHDRAWN';

export type ComfortPreference = 'NONE' | 'BIBLE_VERSE' | 'GENERAL_QUOTE' | 'MINDFULNESS';

export interface ClassGroup {
  id: number;
  grade_level: number;
  section_name: string;
  school_year: string;
  adviser_id?: number | null;
  adviser?: User;
}

export interface StudentProfile {
  id: number;
  user_id: number;
  student_id_number: string;
  class_id: number;
  class?: ClassGroup;
  parent_consent_given: boolean;
  lifecycle_status: 'ACTIVE' | 'INACTIVE_TRANSFERRED' | 'GRADUATED';
  lifecycle_changed_at?: string;
  assigned_counselor_id?: number | null;
  user?: User;
}

export interface ConsentRecord {
  id: number;
  student_id: number;
  status: ConsentStatus;
  given_by: string;
  relationship: string;
  notice_version: string;
  date_given?: string;
  date_withdrawn?: string;
  student_assent: boolean;
  assent_date?: string;
}

export interface User {
  id: number;
  google_id?: string;
  email: string;
  role: Role;
  first_name: string;
  last_name: string;
  avatar_url: string;
  is_active: boolean;
  totp_enabled: boolean;
  profile_completed: boolean;
  phone_number?: string;
  bio?: string;
  disclosures_accepted_json?: string;
  assigned_grade_start?: number | null;
  assigned_grade_end?: number | null;
  is_glc: boolean;
  glc_grade_level?: number | null;
  is_swc_member: boolean;
  swc_grade_level?: number | null;
  is_super_admin: boolean;
  hierarchy_rank: number;
  effective_permissions: Record<string, boolean>;
  custom_permissions?: Record<string, boolean>;
  student_profile?: StudentProfile;
  consent_record?: ConsentRecord;
}

export type RBACLockReason = '' | 'SELF' | 'EQUAL_OR_HIGHER_RANK' | 'FULL_ACCESS_ROLE';

export interface PermissionDefinition {
  key: ModuleKey;
  label: string;
  description: string;
  group: string;
}

export interface RBACMatrixUser extends User {
  can_edit_permissions: boolean;
  can_reset_to_default: boolean;
  lock_reason: RBACLockReason;
}

export interface RBACMatrixResponse {
  actor_id: number;
  actor_rank: number;
  super_admin_email?: string;
  permission_catalog: PermissionDefinition[];
  role_defaults: Record<string, Record<string, boolean>>;
  users: RBACMatrixUser[];
}

export interface DirectoryStudent {
  id: number;
  student_id_number: string;
  first_name: string;
  last_name: string;
  grade_level: number;
  section_name: string;
}

export interface AuthConfig {
  google_client_id: string;
  demo_mode: boolean;
}

export interface SystemSettingsMap {
  school_name?: string;
  school_short_name?: string;
  system_title?: string;
  system_tagline?: string;
  board_title?: string;
  academic_year?: string;
  academic_quarter?: string;
  emergency_campus_security?: string;
  emergency_national?: string;
  emergency_crisis_hotline?: string;
  guidance_office_location?: string;
  guidance_office_email?: string;
  absence_consecutive_threshold?: string;
  mood_negative_threshold?: string;
  weight_absence_flag?: string;
  weight_mood_flag?: string;
  threshold_low_max?: string;
  threshold_medium_max?: string;
  threshold_high_max?: string;
  enable_student_self_mood?: string;
  allow_public_submissions?: string;
  convert_flagged_kudos_to_vent?: string;
  smtp_alerts_enabled?: string;
  maintenance_banner?: string;
  retention_mood_absence_months?: string;
  retention_vent_kudos_months?: string;
  retention_concerns_years?: string;
  retention_incidents_years?: string;
  retention_audit_years?: string;
  notice_version?: string;
  [key: string]: string | undefined;
}

export interface VerseItem {
  id: number;
  emotion_category: string;
  verse_text: string;
  reference: string;
  is_daily_suitable: boolean;
  source_notes?: string;
}

export interface QuoteItem {
  id: number;
  emotion_category: string;
  quote_text: string;
  attribution: string;
  is_daily_suitable: boolean;
  source_notes?: string;
}

export interface DailyWidgetPayload {
  date: string;
  already_responded: boolean;
  response_choice?: string;
  verse?: VerseItem;
  quote?: QuoteItem;
}

export interface KudosWallPost {
  id: number;
  recipient_name: string;
  message: string;
  category: string;
  visibility: 'PUBLIC' | 'CONVERTED_TO_VENT';
  created_at: string;
}

export interface ComfortItem {
  id: number;
  type: ComfortPreference;
  title?: string;
  text: string;
  verse_text?: string;
  quote_text?: string;
  reference?: string;
  attribution?: string;
  emotion: string;
}

export interface VentEntry {
  id: number;
  thread_id: number;
  sender_id: number;
  sender?: User;
  student_id: number;
  content: string;
  flagged: boolean;
  mentions_conflict: boolean;
  matched_emotion: string;
  source: 'VENT_DIRECT' | 'KUDOS_CONVERTED';
  reviewed_at?: string;
  created_at: string;
}

export interface VentThread {
  id: number;
  student_id: number;
  student?: User;
  counselor_id: number;
  comfort_preference: ComfortPreference;
  status: string;
  entries?: VentEntry[];
  updated_at: string;
}

export interface AbsenceLog {
  id: number;
  student_id: number;
  student?: User;
  class_id: number;
  teacher_id: number;
  absence_date: string;
  reason: string;
  is_excused: boolean;
  flagged: boolean;
  reviewed_at?: string;
  created_at: string;
}

export interface TeacherMoodFlag {
  id: number;
  student_id: number;
  student?: User;
  teacher_id: number;
  check_date: string;
  mood_selected: 'HAPPY' | 'OKAY' | 'SAD' | 'ANGRY' | 'ANXIOUS';
  notes: string;
  flagged: boolean;
  reviewed_at?: string;
  created_at: string;
}

export interface DailyMood {
  id: number;
  student_id: number;
  check_date: string;
  score: number;
  note: string;
}

export interface BehavioralObservation {
  id: number;
  student_id: number;
  student?: User;
  observer_id: number;
  observer?: User;
  observation_date: string;
  category: string;
  details: string;
  severity: string;
  reviewed_at?: string;
  created_at: string;
}

export interface ConcernReporter {
  id: number;
  reporter_user_id?: number;
  reporter_user?: User;
  external_reporter_name?: string;
  external_reporter_relationship?: string;
  external_contact?: string;
}

export interface ConcernReport {
  id: number;
  tracking_code: string;
  subject_student_id?: number;
  subject_student?: User;
  subject_student_name: string;
  subject_grade_level?: number;
  reporter_type: 'PEER' | 'TEACHER' | 'EXTERNAL' | 'PUBLIC_GUEST';
  category: string;
  observation_details: string;
  location: string;
  status: 'SUBMITTED' | 'UNDER_REVIEW' | 'ESCALATED' | 'RESOLVED' | 'DISMISSED';
  assigned_counselor_id?: number;
  escalated_to_teacher: boolean;
  escalated_teacher_id?: number;
  escalated_teacher?: User;
  disclose_reporter_identity: boolean;
  reporter_disclosed?: boolean;
  reporter_name?: string;
  reporter_email?: string;
  reporter?: ConcernReporter;
  gc_notes: string;
  created_at: string;
  updated_at: string;
}

export interface FormalIncident {
  id: number;
  reference_code: string;
  student_id: number;
  student?: User;
  filed_by_id: number;
  filed_by?: User;
  grade_level: number;
  assigned_glc_id?: number;
  assigned_glc?: User;
  assigned_swc_id?: number;
  assigned_swc?: User;
  title: string;
  incident_type: string;
  location: string;
  incident_date: string;
  severity: string;
  description: string;
  classification: 'PENDING' | 'MINOR' | 'MAJOR';
  status: 'FILED' | 'GLC_REVIEW' | 'SETTLED' | 'SWC_EVALUATION' | 'PRINCIPAL_REVIEW' | 'RESOLVED';
  glc_notes: string;
  settlement_details: string;
  swc_recommendation: string;
  principal_decision: string;
  parent_contacted: boolean;
  parent_contact_date?: string;
  sla_due_date: string;
  working_days_remaining: number;
  is_overdue: boolean;
  date_filed: string;
  date_resolved?: string;
}

export interface CaseEncounter {
  id: number;
  case_id: number;
  counselor_id: number;
  encounter_date: string;
  mode: string;
  notes: string;
  follow_up_needed: boolean;
  created_at: string;
}

export interface CounselingCase {
  id: number;
  student_id: number;
  student?: User;
  counselor_id: number;
  case_title: string;
  stage: 'INTAKE' | 'ACTIVE_COUNSELING' | 'SWC_REFERRED' | 'MONITORING' | 'CLOSED';
  confidential_notes: string;
  parent_notified: boolean;
  ptc_date?: string;
  swc_recommendation?: string;
  principal_action?: string;
  encounters?: CaseEncounter[];
  created_at: string;
  updated_at: string;
}

export interface RiskEvaluation {
  id: number;
  student_id: number;
  risk_level: RiskLevel;
  total_score: number;
  breakdown_json: string;
  reviewed_by_counselor_id?: number;
  reviewed_at?: string;
  last_evaluated_at: string;
}

export interface CounselorStudentSummary {
  id: number;
  student_id_number: string;
  first_name: string;
  last_name: string;
  email: string;
  avatar_url: string;
  grade_level: number;
  section_name: string;
  risk_level: RiskLevel;
  total_score: number;
  breakdown_json: string;
  consent_status: ConsentStatus;
  unreviewed_absences: number;
  unreviewed_moods: number;
  flagged_vents: number;
  open_cases: number;
  last_evaluated_at: string;
}

export interface ServiceAlert {
  recipient_email: string;
  recipient_role: string;
  subject: string;
  student_name: string;
  student_id: string;
  risk_level: string;
  reason: string;
  timestamp: string;
  delivery_mode: string;
}

export interface ClinicalAuditLog {
  id: number;
  actor_email: string;
  actor_name: string;
  academic_year: string;
  action_type: string;
  student_id?: number;
  target_resource: string;
  metadata: string;
  created_at: string;
}

export interface SecurityAuditLog {
  id: number;
  actor_email: string;
  actor_role: string;
  action_type: string;
  target_resource: string;
  ip_address: string;
  metadata: string;
  created_at: string;
}

export interface ReportsOverviewPayload {
  role_scope: Role;
  pii_redacted: boolean;
  reports: {
    at_risk_summary: {
      tier_counts: Record<RiskLevel, number>;
      aggregate_rows: Array<{ grade_level: number; section_name: string; risk_level: RiskLevel; count: number }>;
      student_rows?: Array<{ student_id_number: string; name: string; grade_level: number; section_name: string; risk_level: RiskLevel; total_score: number }>;
    };
    attendance_patterns: {
      buckets: Array<{ grade_level: number; section_name: string; month: string; count: number }>;
    };
    mood_wellness_trends: {
      teacher_mood_flags: Array<{ mood_selected: string; count: number }>;
      self_mood_entries: number;
    };
    kudos_vent_engagement: {
      public_kudos: number;
      converted_to_vent: number;
      total_vent_entries: number;
      emotion_breakdown: Array<{ emotion: string; count: number }>;
    };
    incident_concern_volume: {
      concerns: Array<{ category: string; status: string; count: number }>;
      formal_total: number;
      formal_minor: number;
      formal_major: number;
      formal_resolved: number;
    };
    cohort_progress: {
      snapshots: Array<{ snapshot_month: string; risk_level: RiskLevel; count: number }>;
    };
  };
}
