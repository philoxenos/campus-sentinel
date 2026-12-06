import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  BriefcaseMedical,
  ClipboardList,
  Database,
  Eye,
  FileCheck2,
  FileClock,
  Flag,
  Gavel,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  MessageSquareHeart,
  Radar,
  Scale,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Sparkles,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ModuleKey, Role, User } from '../types';

export type DomainId =
  | 'wellness'
  | 'advisory'
  | 'counseling'
  | 'principal'
  | 'administration';

export type ModuleOwner =
  | 'STUDENT'
  | 'TEACHER'
  | 'COUNSELOR'
  | 'PRINCIPAL'
  | 'ADMIN'
  | 'REPORTS'
  | 'RBAC';

export interface WorkspaceModule {
  key: ModuleKey;
  label: string;
  description: string;
  domainId: DomainId;
  domainLabel: string;
  owner: ModuleOwner;
  icon: LucideIcon;
}

export interface WorkspaceDomain {
  id: DomainId;
  label: string;
  badgeText: string;
  accentDotClass: string;
  modules: WorkspaceModule[];
}

export const WORKSPACE_DOMAINS: WorkspaceDomain[] = [
  {
    id: 'wellness',
    label: 'My Wellness',
    badgeText: 'Wellness',
    accentDotClass: 'bg-[var(--up-green)]',
    modules: [
      {
        key: 'wellness_kudos',
        label: 'Kudos Wall',
        description: 'View and post uplifting shout-outs on the school Kudos Wall.',
        domainId: 'wellness',
        domainLabel: 'My Wellness',
        owner: 'STUDENT',
        icon: Sparkles,
      },
      {
        key: 'wellness_vent',
        label: 'Private Vent Box',
        description: 'Write private vent journal entries and view personal vent threads.',
        domainId: 'wellness',
        domainLabel: 'My Wellness',
        owner: 'STUDENT',
        icon: MessageSquareHeart,
      },
      {
        key: 'wellness_concerns',
        label: 'Concern Reports',
        description: 'Submit and track student or peer safety concern reports.',
        domainId: 'wellness',
        domainLabel: 'My Wellness',
        owner: 'STUDENT',
        icon: Flag,
      },
      {
        key: 'wellness_mood',
        label: 'Daily Mood Check',
        description: 'Record daily personal mood check-ins and reflection history.',
        domainId: 'wellness',
        domainLabel: 'My Wellness',
        owner: 'STUDENT',
        icon: Smile,
      },
    ],
  },
  {
    id: 'advisory',
    label: 'Advisory & Escalation',
    badgeText: 'Advisory',
    accentDotClass: 'bg-[var(--up-gold-lip)]',
    modules: [
      {
        key: 'teacher_monitoring',
        label: 'Class Monitoring',
        description: 'Access class rosters, attendance absences, quick mood flags, and behavioral observations.',
        domainId: 'advisory',
        domainLabel: 'Advisory & Escalation',
        owner: 'TEACHER',
        icon: Users,
      },
      {
        key: 'teacher_concerns',
        label: 'Escalated Concerns',
        description: 'Review and act on concerns escalated to teachers and advisers.',
        domainId: 'advisory',
        domainLabel: 'Advisory & Escalation',
        owner: 'TEACHER',
        icon: Eye,
      },
      {
        key: 'incident_file',
        label: 'File Formal Incident',
        description: 'Create and submit formal student incident reports.',
        domainId: 'advisory',
        domainLabel: 'Advisory & Escalation',
        owner: 'TEACHER',
        icon: AlertTriangle,
      },
      {
        key: 'incident_glc',
        label: 'GLC Review Queue',
        description: 'Review and manage formal incidents in the Grade Level Coordinator queue.',
        domainId: 'advisory',
        domainLabel: 'Advisory & Escalation',
        owner: 'TEACHER',
        icon: Scale,
      },
      {
        key: 'incident_swc',
        label: 'SWC Evaluation Queue',
        description: 'Evaluate and act on incidents escalated to the Student Welfare Committee.',
        domainId: 'advisory',
        domainLabel: 'Advisory & Escalation',
        owner: 'TEACHER',
        icon: Gavel,
      },
    ],
  },
  {
    id: 'counseling',
    label: 'Guidance & Clinical Services',
    badgeText: 'Guidance',
    accentDotClass: 'bg-[var(--up-maroon)]',
    modules: [
      {
        key: 'counselor_dashboard',
        label: 'Risk Radar & 360 Profiles',
        description: 'View student risk radar, clinical scores, and 360-degree student wellness profiles.',
        domainId: 'counseling',
        domainLabel: 'Guidance & Clinical Services',
        owner: 'COUNSELOR',
        icon: Radar,
      },
      {
        key: 'counselor_vent',
        label: 'Student Vent Inbox',
        description: 'Read and respond to student vent threads flagged for counselor follow-up.',
        domainId: 'counseling',
        domainLabel: 'Guidance & Clinical Services',
        owner: 'COUNSELOR',
        icon: MessageSquare,
      },
      {
        key: 'counselor_concerns',
        label: 'Concerns Triage',
        description: 'Triage incoming concern reports and external intake submissions.',
        domainId: 'counseling',
        domainLabel: 'Guidance & Clinical Services',
        owner: 'COUNSELOR',
        icon: ClipboardList,
      },
      {
        key: 'counselor_cases',
        label: 'Counseling Cases',
        description: 'Create, update, and document confidential counseling cases and encounters.',
        domainId: 'counseling',
        domainLabel: 'Guidance & Clinical Services',
        owner: 'COUNSELOR',
        icon: BriefcaseMedical,
      },
      {
        key: 'counselor_incidents',
        label: 'Formal Incidents Monitor',
        description: 'Monitor formal incident workflows from a guidance and clinical perspective.',
        domainId: 'counseling',
        domainLabel: 'Guidance & Clinical Services',
        owner: 'COUNSELOR',
        icon: ShieldAlert,
      },
      {
        key: 'counselor_audit',
        label: 'Clinical Access Audit',
        description: 'Inspect clinical data access audit logs for student privacy compliance.',
        domainId: 'counseling',
        domainLabel: 'Guidance & Clinical Services',
        owner: 'COUNSELOR',
        icon: FileClock,
      },
    ],
  },
  {
    id: 'principal',
    label: 'Principal & Analytics',
    badgeText: 'Principal',
    accentDotClass: 'bg-amber-600',
    modules: [
      {
        key: 'principal_overview',
        label: 'School Overview & Trends',
        description: 'View school-wide behavioral trends, incident summaries, and grade-level indicators.',
        domainId: 'principal',
        domainLabel: 'Principal & Analytics',
        owner: 'PRINCIPAL',
        icon: LayoutDashboard,
      },
      {
        key: 'principal_incidents',
        label: 'Major Sanction Approvals',
        description: 'Review and approve or return major disciplinary sanction recommendations.',
        domainId: 'principal',
        domainLabel: 'Principal & Analytics',
        owner: 'PRINCIPAL',
        icon: ShieldCheck,
      },
      {
        key: 'reports_analytics',
        label: 'Analytics & CSV Export',
        description: 'View institutional analytics dashboards and export summary or clinical CSV reports.',
        domainId: 'principal',
        domainLabel: 'Principal & Analytics',
        owner: 'REPORTS',
        icon: BarChart3,
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration & Governance',
    badgeText: 'Admin',
    accentDotClass: 'bg-stone-700',
    modules: [
      {
        key: 'admin_users',
        label: 'Directory & Role Management',
        description: 'Create, update, activate/deactivate, and manage staff and student user accounts.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'ADMIN',
        icon: UserCog,
      },
      {
        key: 'rbac_manage',
        label: 'User Permission Matrix',
        description: 'Inspect and customize module permissions for accounts strictly below your hierarchy rank.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'RBAC',
        icon: KeyRound,
      },
      {
        key: 'admin_consents',
        label: 'Consent Registry',
        description: 'Manage parent consent and student assent records for data privacy compliance.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'ADMIN',
        icon: FileCheck2,
      },
      {
        key: 'admin_classes',
        label: 'Classes & CSV Import',
        description: 'Manage academic classes, advisers, and bulk student roster CSV imports.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'ADMIN',
        icon: GraduationCap,
      },
      {
        key: 'admin_settings',
        label: 'System Settings & Risk Rules',
        description: 'Configure institutional branding, hotlines, academic term, and risk scoring thresholds.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'ADMIN',
        icon: SlidersHorizontal,
      },
      {
        key: 'admin_libraries',
        label: 'Verse & Quote Library',
        description: 'Curate daily reflection verses and motivational quotes displayed across portals.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'ADMIN',
        icon: BookOpen,
      },
      {
        key: 'admin_retention',
        label: 'Retention Disposal',
        description: 'Execute scheduled data retention policies and review disposal logs.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'ADMIN',
        icon: Database,
      },
      {
        key: 'admin_audit',
        label: 'Security Audit',
        description: 'Inspect system-wide security, authentication, and RBAC mutation audit trails.',
        domainId: 'administration',
        domainLabel: 'Administration & Governance',
        owner: 'ADMIN',
        icon: Shield,
      },
    ],
  },
];

export const ALL_MODULES: WorkspaceModule[] = WORKSPACE_DOMAINS.flatMap(
  (domain) => domain.modules
);

export const MODULE_BY_KEY: Record<ModuleKey, WorkspaceModule> = ALL_MODULES.reduce(
  (acc, mod) => {
    acc[mod.key] = mod;
    return acc;
  },
  {} as Record<ModuleKey, WorkspaceModule>
);

const NATURAL_HOME_PRIORITY: Record<Role, ModuleKey[]> = {
  STUDENT: ['wellness_kudos', 'wellness_mood', 'wellness_vent', 'wellness_concerns'],
  TEACHER: [
    'teacher_monitoring',
    'teacher_concerns',
    'incident_file',
    'incident_glc',
    'incident_swc',
    'wellness_kudos',
  ],
  COUNSELOR: [
    'counselor_dashboard',
    'counselor_concerns',
    'counselor_cases',
    'counselor_vent',
    'counselor_incidents',
    'counselor_audit',
    'reports_analytics',
  ],
  PRINCIPAL: ['principal_overview', 'principal_incidents', 'reports_analytics'],
  ADMIN: [
    'admin_users',
    'rbac_manage',
    'admin_settings',
    'admin_classes',
    'admin_consents',
    'admin_libraries',
    'admin_retention',
    'admin_audit',
  ],
};

export function hasModuleAccess(
  user: User | null | undefined,
  key: ModuleKey
): boolean {
  if (!user) return false;
  return user.effective_permissions?.[key] === true;
}

export function getPermittedDomainsForUser(user: User): WorkspaceDomain[] {
  return WORKSPACE_DOMAINS.map((domain) => ({
    ...domain,
    modules: domain.modules.filter((mod) => hasModuleAccess(user, mod.key)),
  })).filter((domain) => domain.modules.length > 0);
}

export function getDefaultModuleForUser(user: User): ModuleKey {
  const preferred = NATURAL_HOME_PRIORITY[user.role] || [];
  for (const key of preferred) {
    if (hasModuleAccess(user, key)) {
      return key;
    }
  }
  for (const mod of ALL_MODULES) {
    if (hasModuleAccess(user, mod.key)) {
      return mod.key;
    }
  }
  return preferred[0] || 'wellness_kudos';
}
