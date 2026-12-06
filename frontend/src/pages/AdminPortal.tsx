import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Crown,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Table2,
  Trash2,
  Upload,
  UserCog,
} from 'lucide-react';
import type {
  ClassGroup,
  ConsentRecord,
  ModuleKey,
  QuoteItem,
  Role,
  SecurityAuditLog,
  StudentProfile,
  User,
  VerseItem,
} from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';
import { hasModuleAccess } from '../config/modules';

interface AdminPortalProps {
  user: User;
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type AdminSection =
  | 'USERS'
  | 'CONSENTS'
  | 'CLASSES_CSV'
  | 'SETTINGS'
  | 'LIBRARIES'
  | 'RETENTION'
  | 'AUDIT';

interface BuilderRow {
  student_id_number: string;
  email: string;
  first_name: string;
  last_name: string;
  grade_level: number;
  section_name: string;
  adviser_email: string;
}

const RANK_MAP: Record<Role, number> = {
  STUDENT: 0,
  TEACHER: 1,
  COUNSELOR: 2,
  PRINCIPAL: 3,
  ADMIN: 4,
};

const ALL_ROLES: Role[] = ['STUDENT', 'TEACHER', 'COUNSELOR', 'PRINCIPAL', 'ADMIN'];

const ROLE_DESCRIPTIONS: Record<Role, string> = {
  STUDENT: 'STUDENT (Enrolled Learner)',
  TEACHER: 'TEACHER (Class Adviser / Faculty)',
  COUNSELOR: 'COUNSELOR (Guidance Counselor)',
  PRINCIPAL: 'PRINCIPAL (Aggregate Oversight)',
  ADMIN: 'ADMIN (System Registrar)',
};

const ROLE_BADGE_CLASS: Record<string, string> = {
  ADMIN: 'bg-[var(--up-maroon)] text-white border-[var(--up-maroon-lip)]',
  PRINCIPAL: 'bg-amber-50 text-amber-900 border-amber-300',
  COUNSELOR: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
  TEACHER: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  STUDENT: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
  PUBLIC: 'bg-stone-100 text-stone-700 border-stone-300',
};

const MODULE_SECTION_MAP: Partial<Record<ModuleKey, AdminSection>> = {
  admin_users: 'USERS',
  admin_consents: 'CONSENTS',
  admin_classes: 'CLASSES_CSV',
  admin_settings: 'SETTINGS',
  admin_libraries: 'LIBRARIES',
  admin_retention: 'RETENTION',
  admin_audit: 'AUDIT',
};

const SECTION_HEADER_META: Record<
  AdminSection,
  { title: string; subtitle: string; Icon: typeof UserCog }
> = {
  USERS: {
    title: 'Directory & Role Management',
    subtitle:
      'Provision institutional accounts and manage role flags strictly below your own hierarchy rank.',
    Icon: UserCog,
  },
  CONSENTS: {
    title: 'RA 10173 Parent & Student Consent Registry',
    subtitle:
      'Track signed family consent and student assent records. Setting consent to GIVEN activates student access immediately.',
    Icon: FileCheck2,
  },
  CLASSES_CSV: {
    title: 'Classes & Yearly Roster CSV Import',
    subtitle:
      'Create advisory sections, manage Grade 12 graduation rollover, and merge yearly class rosters safely.',
    Icon: FileSpreadsheet,
  },
  SETTINGS: {
    title: 'System Settings & Risk Rules',
    subtitle:
      'Configure live school branding, crisis hotlines, academic term labels, feature flags, and early-warning scoring thresholds.',
    Icon: SlidersHorizontal,
  },
  LIBRARIES: {
    title: 'Curated Verse & Quote Library',
    subtitle:
      'Manage daily encouragement verses and reflection quotes matched to student emotions.',
    Icon: BookOpen,
  },
  RETENTION: {
    title: 'Data Retention & Disposal Console',
    subtitle:
      'Enforce RA 10173 retention schedules for expired logs while strictly protecting open counseling cohorts.',
    Icon: Database,
  },
  AUDIT: {
    title: 'Technical Security & Provisioning Audit Trail',
    subtitle:
      'Inspect authentication events, MFA resets, RBAC permission edits, consent updates, CSV imports, and retention disposals.',
    Icon: Shield,
  },
};

function createInitialBuilderRows(idPrefix: string, yearPrefix: string): BuilderRow[] {
  return [
    {
      student_id_number: `${idPrefix}-${yearPrefix}-001`,
      email: 'student@school.edu',
      first_name: 'First',
      last_name: 'Last',
      grade_level: 7,
      section_name: 'Sapphire',
      adviser_email: 'adviser@school.edu',
    },
  ];
}

function rowsToCSV(rows: BuilderRow[]): string {
  const header = 'student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email';
  const lines = rows.map((r) =>
    [
      r.student_id_number.trim(),
      r.email.trim(),
      r.first_name.trim(),
      r.last_name.trim(),
      String(r.grade_level),
      r.section_name.trim(),
      r.adviser_email.trim(),
    ]
      .map((cell) => (cell.includes(',') ? `"${cell.replace(/"/g, '""')}"` : cell))
      .join(',')
  );
  return [header, ...lines].join('\n');
}

function parseRawCSVToBuilder(csvText: string, fallbackRows: BuilderRow[]): BuilderRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parsed: BuilderRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && cols[0]?.toLowerCase().includes('student_id')) continue;
    if (cols.length < 6) continue;
    const g = Number(cols[4]);
    parsed.push({
      student_id_number: cols[0] || '',
      email: cols[1] || '',
      first_name: cols[2] || '',
      last_name: cols[3] || '',
      grade_level: Number.isFinite(g) && g >= 7 && g <= 12 ? g : 7,
      section_name: cols[5] || '',
      adviser_email: cols[6] || '',
    });
  }
  return parsed.length > 0 ? parsed : fallbackRows;
}

export function AdminPortal({
  user,
  activeModule = 'admin_users',
  onSuccess,
  onError,
}: AdminPortalProps) {
  const { settings, refreshSettings } = useSettings();
  const schoolName = settings.school_name || 'Institution';
  const schoolShort = settings.school_short_name || 'Campus';
  const idPrefix = settings.school_short_name || 'STU';
  const academicYear = settings.academic_year || '2026-2027';
  const yearPrefix = academicYear.split('-')[1] || academicYear.slice(0, 4) || '2027';

  const section: AdminSection = MODULE_SECTION_MAP[activeModule] || 'USERS';

  // Users & Role Flags
  const [users, setUsers] = useState<User[]>([]);
  const [superAdminEmail, setSuperAdminEmail] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newFirst, setNewFirst] = useState('');
  const [newLast, setNewLast] = useState('');
  const [newRole, setNewRole] = useState<Role>('TEACHER');
  const [newClassId, setNewClassId] = useState<string>('');
  const [newStudentIdNum, setNewStudentIdNum] = useState('');
  const [newGLC, setNewGLC] = useState(false);
  const [newGLCGrade, setNewGLCGrade] = useState<string>('9');
  const [newSWC, setNewSWC] = useState(false);
  const [newSWCGrade, setNewSWCGrade] = useState<string>('9');
  const [newGStart, setNewGStart] = useState('7');
  const [newGEnd, setNewGEnd] = useState('8');

  // Consents
  const [consents, setConsents] = useState<StudentProfile[]>([]);
  const [consentDrafts, setConsentDrafts] = useState<
    Record<number, { status: string; given_by: string; relationship: string; class_id: string }>
  >({});
  const [consentSearch, setConsentSearch] = useState('');
  const [consentStatusFilter, setConsentStatusFilter] = useState<
    'ALL' | 'PENDING' | 'GIVEN' | 'WITHDRAWN'
  >('ALL');

  // Classes & CSV Import
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [newClassGrade, setNewClassGrade] = useState(7);
  const [newClassSec, setNewClassSec] = useState('');
  const [newClassAdviserId, setNewClassAdviserId] = useState('');

  const [csvMode, setCsvMode] = useState<'BUILDER' | 'RAW'>('BUILDER');
  const [builderRows, setBuilderRows] = useState<BuilderRow[]>(() =>
    createInitialBuilderRows(idPrefix, yearPrefix)
  );
  const [showFormatGuide, setShowFormatGuide] = useState(true);
  const [csvScope, setCsvScope] = useState<'WHOLE_SCHOOL' | 'SPECIFIC_GRADE'>('WHOLE_SCHOOL');
  const [csvTargetGrade, setCsvTargetGrade] = useState(7);
  const [csvYearOverride, setCsvYearOverride] = useState<string | null>(null);
  const [csvText, setCsvText] = useState(() =>
    rowsToCSV(createInitialBuilderRows(idPrefix, yearPrefix))
  );
  const [csvPreview, setCsvPreview] = useState<{
    scope: string;
    target_grade: number;
    new_students: Array<Record<string, unknown>>;
    promoted_or_updated: Array<Record<string, unknown>>;
    unchanged: Array<Record<string, unknown>>;
    missing_from_csv: Array<{
      student_id: number;
      student_id_number: string;
      name: string;
      grade_level: number;
      section_name: string;
    }>;
    errors: string[];
  } | null>(null);
  const [archiveIds, setArchiveIds] = useState<number[]>([]);

  // Settings
  const [settingsRows, setSettingsRows] = useState<
    Array<{ id: number; key: string; value: string; category: string }>
  >([]);
  const [settingsEdits, setSettingsEdits] = useState<Record<string, string>>({});

  // Curated Libraries
  const [verses, setVerses] = useState<VerseItem[]>([]);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [vCat, setVCat] = useState('ANXIETY');
  const [vRef, setVRef] = useState('');
  const [vText, setVText] = useState('');
  const [qCat, setQCat] = useState('GENERAL');
  const [qAttr, setQAttr] = useState('');
  const [qText, setQText] = useState('');

  // Retention & Audit
  const [retPreview, setRetPreview] = useState<{
    cutoffs: Record<string, string>;
    eligible_counts: {
      absences: number;
      moods: number;
      vents: number;
      closed_concerns: number;
      open_cases_protected: number;
    };
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [graduating, setGraduating] = useState(false);
  const [executingRetention, setExecutingRetention] = useState(false);

  const canViewClasses = hasModuleAccess(user, 'admin_classes');
  const canViewUsers = hasModuleAccess(user, 'admin_users');

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const csvYear = csvYearOverride ?? academicYear;

  const assignableRoles = useMemo(
    () => ALL_ROLES.filter((r) => RANK_MAP[r] < user.hierarchy_rank),
    [user.hierarchy_rank]
  );

  const effectiveNewRole: Role = assignableRoles.includes(newRole)
    ? newRole
    : assignableRoles[0] || 'STUDENT';

  const loadSection = useCallback(
    async (active: AdminSection, quiet = false) => {
      if (quiet) setRefreshing(true);
      try {
        if (active === 'USERS') {
          const [uRes, cRes] = await Promise.all([
            api.admin.getUsers(),
            canViewClasses ? api.admin.getClasses() : Promise.resolve({ classes: [] }),
          ]);
          setUsers(uRes.users || []);
          setSuperAdminEmail(uRes.super_admin_email || '');
          setClasses(cRes.classes || []);
        } else if (active === 'CONSENTS') {
          const [res, cRes] = await Promise.all([
            api.admin.getConsents(),
            canViewClasses ? api.admin.getClasses() : Promise.resolve({ classes: [] }),
          ]);
          const list = res.students || [];
          setConsents(list);
          setClasses(cRes.classes || []);
          const init: Record<
            number,
            { status: string; given_by: string; relationship: string; class_id: string }
          > = {};
          for (const s of list) {
            const rec: ConsentRecord | undefined = s.user?.consent_record;
            init[s.user_id] = {
              status: rec?.status || 'PENDING',
              given_by: rec?.given_by || '',
              relationship: rec?.relationship || 'Parent/Guardian',
              class_id: s.class_id ? String(s.class_id) : '',
            };
          }
          setConsentDrafts(init);
        } else if (active === 'CLASSES_CSV') {
          const [cRes, uRes] = await Promise.all([
            api.admin.getClasses(),
            canViewUsers
              ? api.admin.getUsers()
              : Promise.resolve({ users: [], super_admin_email: '' }),
          ]);
          setClasses(cRes.classes || []);
          setUsers(uRes.users || []);
        } else if (active === 'SETTINGS') {
          const res = await api.admin.getSettings();
          setSettingsRows(res.settings || []);
          const map: Record<string, string> = {};
          for (const s of res.settings || []) map[s.key] = s.value;
          setSettingsEdits(map);
        } else if (active === 'LIBRARIES') {
          const [vRes, qRes] = await Promise.all([api.admin.getVerses(), api.admin.getQuotes()]);
          setVerses(vRes.verses || []);
          setQuotes(qRes.quotes || []);
        } else if (active === 'RETENTION') {
          const res = await api.admin.previewRetention();
          setRetPreview(res);
        } else if (active === 'AUDIT') {
          const res = await api.admin.getAuditLogs();
          setAuditLogs(res.logs || []);
        }
      } catch (err) {
        onErrorRef.current(err instanceof Error ? err.message : 'Failed loading Admin view.');
      } finally {
        setRefreshing(false);
      }
    },
    [canViewClasses, canViewUsers]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSection(section, false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [section, loadSection]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assignableRoles.length === 0) return;
    try {
      await api.admin.createUser({
        email: newEmail.trim(),
        first_name: newFirst.trim(),
        last_name: newLast.trim(),
        role: effectiveNewRole,
        assigned_grade_start: effectiveNewRole === 'COUNSELOR' ? Number(newGStart) : null,
        assigned_grade_end: effectiveNewRole === 'COUNSELOR' ? Number(newGEnd) : null,
        is_glc: effectiveNewRole === 'TEACHER' && newGLC,
        glc_grade_level: effectiveNewRole === 'TEACHER' && newGLC ? Number(newGLCGrade) : null,
        is_swc_member: effectiveNewRole === 'TEACHER' && newSWC,
        swc_grade_level: effectiveNewRole === 'TEACHER' && newSWC ? Number(newSWCGrade) : null,
        student_id_number: effectiveNewRole === 'STUDENT' ? newStudentIdNum.trim() : undefined,
        class_id: effectiveNewRole === 'STUDENT' && newClassId ? Number(newClassId) : null,
      });
      setNewEmail('');
      setNewFirst('');
      setNewLast('');
      setNewStudentIdNum('');
      onSuccess('Institutional account provisioned cleanly.');
      await loadSection('USERS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed creating user.');
    }
  };

  const handleChangeUserRole = async (u: User, role: Role) => {
    try {
      await api.admin.updateUserRoleFlags(u.id, {
        role,
        assigned_grade_start: role === 'COUNSELOR' ? (u.assigned_grade_start ?? 7) : null,
        assigned_grade_end: role === 'COUNSELOR' ? (u.assigned_grade_end ?? 8) : null,
        is_glc: role === 'TEACHER' ? u.is_glc : false,
        glc_grade_level: role === 'TEACHER' ? u.glc_grade_level : null,
        is_swc_member: role === 'TEACHER' ? u.is_swc_member : false,
        swc_grade_level: role === 'TEACHER' ? u.swc_grade_level : null,
      });
      onSuccess(`Updated ${u.first_name} ${u.last_name} role to ${role}.`);
      await loadSection('USERS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed changing user role.');
    }
  };

  const handleToggleUserStatus = async (u: User) => {
    try {
      await api.admin.updateUserStatus(u.id, !u.is_active);
      onSuccess(`${u.email} marked ${!u.is_active ? 'Active' : 'Deactivated'}.`);
      await loadSection('USERS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed changing user status.');
    }
  };

  const handleToggleTeacherFlag = async (u: User, flag: 'GLC' | 'SWC') => {
    try {
      await api.admin.updateUserRoleFlags(u.id, {
        role: u.role,
        is_glc: flag === 'GLC' ? !u.is_glc : u.is_glc,
        glc_grade_level: u.glc_grade_level ?? 9,
        is_swc_member: flag === 'SWC' ? !u.is_swc_member : u.is_swc_member,
        swc_grade_level: u.swc_grade_level ?? 9,
      });
      onSuccess(`Updated ${flag} flag for ${u.first_name} ${u.last_name}.`);
      await loadSection('USERS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed updating role flags.');
    }
  };

  const handleResetMFA = async (u: User) => {
    try {
      await api.admin.resetUserMFA(u.id);
      onSuccess(`Reset TOTP MFA enrollment for ${u.email}.`);
      await loadSection('USERS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed resetting MFA.');
    }
  };

  const handleSaveConsent = async (studentId: number) => {
    const draft = consentDrafts[studentId];
    if (!draft) return;
    try {
      const res = await api.admin.updateConsent(studentId, {
        status: draft.status,
        given_by: draft.given_by,
        relationship: draft.relationship,
        class_id: draft.class_id ? Number(draft.class_id) : null,
      });
      onSuccess(
        `Consent saved (${res.consent_record.status} · Account ${
          res.student_active ? 'Active' : 'Inactive'
        }).`
      );
      await loadSection('CONSENTS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving consent.');
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassSec.trim()) return;
    try {
      await api.admin.createClass({
        grade_level: newClassGrade,
        section_name: newClassSec.trim(),
        school_year: academicYear,
        adviser_id: newClassAdviserId ? Number(newClassAdviserId) : null,
      });
      setNewClassSec('');
      onSuccess('Class section created.');
      await loadSection('CLASSES_CSV', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed creating class.');
    }
  };

  const updateBuilderRows = (next: BuilderRow[]) => {
    setBuilderRows(next);
    setCsvText(rowsToCSV(next));
    setCsvPreview(null);
  };

  const handleAddBuilderRow = () => {
    const teacherEmail = users.find((u) => u.role === 'TEACHER')?.email || '';
    updateBuilderRows([
      ...builderRows,
      {
        student_id_number: '',
        email: '',
        first_name: '',
        last_name: '',
        grade_level: csvScope === 'SPECIFIC_GRADE' ? csvTargetGrade : 7,
        section_name: classes[0]?.section_name || 'Sapphire',
        adviser_email: teacherEmail,
      },
    ]);
  };

  const handleDownloadSampleCSV = () => {
    const sample =
      'student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email\n' +
      `${idPrefix}-${yearPrefix}-001,student1@school.edu,First,Last,7,Sapphire,adviser1@school.edu\n` +
      `${idPrefix}-${yearPrefix}-002,student2@school.edu,Learner,Sample,10,Ruby,adviser2@school.edu\n`;
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campus-sentinel-classlist-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePreviewCSV = async () => {
    const payloadCSV = csvMode === 'BUILDER' ? rowsToCSV(builderRows) : csvText;
    if (!payloadCSV.trim()) {
      onError('Add at least one student row or upload a CSV file before previewing.');
      return;
    }
    try {
      const res = await api.admin.previewCSVImport({
        scope: csvScope,
        target_grade: csvScope === 'SPECIFIC_GRADE' ? csvTargetGrade : 0,
        csv_content: payloadCSV,
      });
      setCsvPreview({
        scope: res.scope,
        target_grade: res.target_grade,
        new_students: res.new_students || [],
        promoted_or_updated: res.promoted_or_updated || [],
        unchanged: res.unchanged || [],
        missing_from_csv: res.missing_from_csv || [],
        errors: res.errors || [],
      });
      setArchiveIds([]);
      onSuccess('Merge diff calculated cleanly.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed parsing CSV.');
    }
  };

  const handleCommitCSV = async () => {
    const payloadCSV = csvMode === 'BUILDER' ? rowsToCSV(builderRows) : csvText;
    try {
      const res = await api.admin.commitCSVImport({
        scope: csvScope,
        target_grade: csvScope === 'SPECIFIC_GRADE' ? csvTargetGrade : 0,
        academic_year: csvYear,
        csv_content: payloadCSV,
        archive_missing_ids: archiveIds,
      });
      setCsvPreview(null);
      onSuccess(
        `CSV Merged! Created: ${res.created}, Promoted/Updated: ${res.updated}, Case Handoffs Logged: ${res.handoffs}, Archived: ${res.archived}.`
      );
      await loadSection('CLASSES_CSV', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'CSV commit failed.');
    }
  };

  const handleGraduateG12 = async () => {
    if (graduating) return;
    setGraduating(true);
    try {
      const res = await api.admin.graduateGrade12();
      onSuccess(`Graduated ${res.graduated_count} Grade 12 student accounts cleanly.`);
      await loadSection('CLASSES_CSV', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed graduating Grade 12.');
    } finally {
      setGraduating(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.updateSettings(settingsEdits);
      await refreshSettings();
      onSuccess('System configuration saved & applied live!');
      await loadSection('SETTINGS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving settings.');
    }
  };

  const handleAddVerse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createVerse({
        emotion_category: vCat,
        reference: vRef,
        verse_text: vText,
        is_daily_suitable: true,
      });
      setVRef('');
      setVText('');
      onSuccess('Added scripture verse.');
      await loadSection('LIBRARIES', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed adding verse.');
    }
  };

  const handleDeleteVerse = async (id: number) => {
    try {
      await api.admin.deleteVerse(id);
      onSuccess('Removed verse from library.');
      await loadSection('LIBRARIES', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed removing verse.');
    }
  };

  const handleAddQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createQuote({
        emotion_category: qCat,
        attribution: qAttr,
        quote_text: qText,
        is_daily_suitable: true,
      });
      setQAttr('');
      setQText('');
      onSuccess('Added reflection quote.');
      await loadSection('LIBRARIES', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed adding quote.');
    }
  };

  const handleDeleteQuote = async (id: number) => {
    try {
      await api.admin.deleteQuote(id);
      onSuccess('Removed quote from library.');
      await loadSection('LIBRARIES', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed removing quote.');
    }
  };

  const handleExecuteRetention = async () => {
    if (executingRetention) return;
    setExecutingRetention(true);
    try {
      const res = await api.admin.executeRetention();
      onSuccess(
        `Retention Disposal complete: ${res.purged_absences} absences, ${res.purged_moods} moods, ${res.purged_vents} vents, ${res.scrubbed_concerns} concerns scrubbed. Protected ${res.protected_open_cases} open case cohorts.`
      );
      await loadSection('RETENTION', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Retention execution failed.');
    } finally {
      setExecutingRetention(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') {
        const text = ev.target.result;
        setCsvText(text);
        setBuilderRows(parseRawCSVToBuilder(text, createInitialBuilderRows(idPrefix, yearPrefix)));
        setCsvPreview(null);
        onSuccess(`Loaded "${file.name}" into importer.`);
      }
    };
    reader.readAsText(file);
  };

  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return users;
    const q = userSearch.toLowerCase();
    return users.filter(
      (u) =>
        `${u.first_name} ${u.last_name}`.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.is_super_admin && 'super_admin'.includes(q))
    );
  }, [users, userSearch]);

  const filteredConsents = useMemo(() => {
    return consents.filter((sp) => {
      const recStatus = sp.user?.consent_record?.status || 'PENDING';
      if (consentStatusFilter !== 'ALL' && recStatus !== consentStatusFilter) return false;
      if (!consentSearch.trim()) return true;
      const q = consentSearch.toLowerCase();
      const fullName = `${sp.user?.first_name || ''} ${sp.user?.last_name || ''}`.toLowerCase();
      return (
        fullName.includes(q) ||
        (sp.user?.email || '').toLowerCase().includes(q) ||
        (sp.student_id_number || '').toLowerCase().includes(q)
      );
    });
  }, [consents, consentSearch, consentStatusFilter]);

  const pendingConsentsCount = useMemo(
    () => consents.filter((sp) => (sp.user?.consent_record?.status || 'PENDING') === 'PENDING').length,
    [consents]
  );

  const uniqueAuditActions = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.action_type))).sort(),
    [auditLogs]
  );

  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter((l) => {
      if (auditActionFilter !== 'ALL' && l.action_type !== auditActionFilter) return false;
      if (!auditSearch.trim()) return true;
      const q = auditSearch.toLowerCase();
      return (
        l.actor_email.toLowerCase().includes(q) ||
        l.action_type.toLowerCase().includes(q) ||
        l.target_resource.toLowerCase().includes(q) ||
        (l.metadata || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditActionFilter]);

  const settingsByCategory = useMemo(() => {
    const groups = new Map<string, Array<{ id: number; key: string; value: string; category: string }>>();
    for (const s of settingsRows) {
      const cat = s.category || 'GENERAL';
      const arr = groups.get(cat) || [];
      arr.push(s);
      groups.set(cat, arr);
    }
    return Array.from(groups.entries());
  }, [settingsRows]);

  const teachersList = useMemo(() => users.filter((u) => u.role === 'TEACHER'), [users]);

  const headerMeta = SECTION_HEADER_META[section];
  const HeaderIcon = headerMeta.Icon;

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Module Header */}
      <div className="duo-card overflow-hidden">
        <div className="bg-gradient-to-r from-[var(--up-maroon-soft)] via-white to-[var(--up-gold-soft)] p-6 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--up-maroon)] border-2 border-[var(--up-maroon-lip)] flex items-center justify-center text-white shrink-0 shadow-xs">
              <HeaderIcon className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-extrabold text-[var(--ink)] tracking-tight">
                  {headerMeta.title}
                </h1>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-2 border-[var(--up-maroon-border)]">
                  <Shield className="w-4 h-4" />
                  {user.is_super_admin || user.role === 'ADMIN'
                    ? 'Full System Access · Hierarchical Governance'
                    : 'System Governance & Controls'}
                </span>
                {section === 'CONSENTS' && pendingConsentsCount > 0 && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold)] text-[var(--up-gold-ink)] border-2 border-[var(--up-gold-lip)]">
                    {pendingConsentsCount} Pending Consent{pendingConsentsCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              <p className="text-base text-[var(--ink-muted)] leading-relaxed max-w-4xl">
                {schoolName} ({schoolShort} · {academicYear}) — {headerMeta.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadSection(section, true)}
            disabled={refreshing}
            className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2.5 text-base shrink-0"
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* USERS & ROLE FLAGS */}
      {section === 'USERS' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateUser} className="duo-card p-6 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-[var(--border)] pb-4">
              <div>
                <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2">
                  <Plus className="w-5 h-5 text-[var(--up-maroon)]" />
                  Provision Institutional Account
                </h2>
                <p className="text-base text-[var(--ink-muted)] mt-0.5">
                  Assignable roles are restricted strictly below your hierarchy rank (Rank {user.hierarchy_rank}).
                </p>
              </div>
              <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-green-soft)] text-[var(--up-green)] border border-[var(--up-green-border)]">
                {user.is_super_admin ? 'SUPER_ADMIN · Rank 5' : `${user.role} · Rank ${user.hierarchy_rank}`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-email"
                  className="block text-base font-extrabold text-[var(--ink)]"
                >
                  Google Email Address *
                </label>
                <input
                  id="admin-create-email"
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="name@school.edu"
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-first"
                  className="block text-base font-extrabold text-[var(--ink)]"
                >
                  First Name *
                </label>
                <input
                  id="admin-create-first"
                  type="text"
                  required
                  value={newFirst}
                  onChange={(e) => setNewFirst(e.target.value)}
                  placeholder="First Name"
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-last"
                  className="block text-base font-extrabold text-[var(--ink)]"
                >
                  Last Name *
                </label>
                <input
                  id="admin-create-last"
                  type="text"
                  required
                  value={newLast}
                  onChange={(e) => setNewLast(e.target.value)}
                  placeholder="Last Name"
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-role"
                  className="block text-base font-extrabold text-[var(--ink)]"
                >
                  Assigned Role *
                </label>
                <select
                  id="admin-create-role"
                  value={effectiveNewRole}
                  disabled={assignableRoles.length === 0}
                  onChange={(e) => setNewRole(e.target.value as Role)}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base font-bold"
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_DESCRIPTIONS[r]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {effectiveNewRole === 'STUDENT' && (
              <div className="rounded-2xl bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-create-student-id"
                    className="block text-base font-extrabold text-[var(--up-green)]"
                  >
                    Student ID # (Optional)
                  </label>
                  <input
                    id="admin-create-student-id"
                    type="text"
                    value={newStudentIdNum}
                    onChange={(e) => setNewStudentIdNum(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--up-green-border)] bg-white text-base"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-create-student-class"
                    className="block text-base font-extrabold text-[var(--up-green)]"
                  >
                    Section / Class (Optional)
                  </label>
                  <select
                    id="admin-create-student-class"
                    value={newClassId}
                    disabled={!canViewClasses}
                    onChange={(e) => setNewClassId(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--up-green-border)] bg-white text-base disabled:opacity-60"
                  >
                    <option value="">
                      {canViewClasses
                        ? 'Assign later in Consent Registry...'
                        : 'Section assignment requires Classes access (assign later)'}
                    </option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Grade {c.grade_level} · {c.section_name} ({c.school_year})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {effectiveNewRole === 'COUNSELOR' && (
              <div className="rounded-2xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-create-grade-start"
                    className="block text-base font-extrabold text-[var(--up-maroon)]"
                  >
                    Assigned Grade Start
                  </label>
                  <input
                    id="admin-create-grade-start"
                    type="number"
                    min={7}
                    max={12}
                    value={newGStart}
                    onChange={(e) => setNewGStart(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--up-maroon-border)] bg-white text-base"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-create-grade-end"
                    className="block text-base font-extrabold text-[var(--up-maroon)]"
                  >
                    Assigned Grade End
                  </label>
                  <input
                    id="admin-create-grade-end"
                    type="number"
                    min={7}
                    max={12}
                    value={newGEnd}
                    onChange={(e) => setNewGEnd(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--up-maroon-border)] bg-white text-base"
                  />
                </div>
              </div>
            )}

            {effectiveNewRole === 'TEACHER' && (
              <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex items-center justify-between gap-3 min-h-[48px] px-2 text-base font-bold text-[var(--up-gold-ink)] cursor-pointer">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={newGLC}
                      onChange={(e) => setNewGLC(e.target.checked)}
                      className="w-5 h-5 accent-[var(--up-maroon)]"
                    />
                    Grade Level Coordinator (GLC)
                  </span>
                  {newGLC && (
                    <input
                      type="number"
                      min={7}
                      max={12}
                      value={newGLCGrade}
                      onChange={(e) => setNewGLCGrade(e.target.value)}
                      aria-label="GLC grade level"
                      className="w-24 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--up-gold-lip)] bg-white text-base font-bold"
                    />
                  )}
                </label>

                <label className="flex items-center justify-between gap-3 min-h-[48px] px-2 text-base font-bold text-[var(--up-gold-ink)] cursor-pointer">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={newSWC}
                      onChange={(e) => setNewSWC(e.target.checked)}
                      className="w-5 h-5 accent-[var(--up-maroon)]"
                    />
                    Student Welfare Committee (SWC)
                  </span>
                  {newSWC && (
                    <input
                      type="number"
                      min={7}
                      max={12}
                      value={newSWCGrade}
                      onChange={(e) => setNewSWCGrade(e.target.value)}
                      aria-label="SWC grade level"
                      className="w-24 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--up-gold-lip)] bg-white text-base font-bold"
                    />
                  )}
                </label>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={assignableRoles.length === 0}
                className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-2.5 text-base"
              >
                <Plus className="w-5 h-5" />
                <span>Provision Account</span>
              </button>
            </div>
          </form>

          {/* Registered Directory */}
          <div className="duo-card p-6 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-[var(--ink)]">
                  Registered Directory ({filteredUsers.length})
                </h2>
                <p className="text-base text-[var(--ink-muted)]">
                  Controls are locked for your own account and accounts at equal or higher hierarchy rank.
                </p>
              </div>
              <div className="relative w-full sm:w-80">
                <Search className="w-5 h-5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="admin-user-search" className="sr-only">
                  Search directory by name, email, or role
                </label>
                <input
                  id="admin-user-search"
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user, email, role..."
                  className="w-full min-h-[48px] pl-11 pr-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border-2 border-[var(--border)]">
              <table className="w-full text-base">
                <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)]">
                  <tr>
                    <th className="py-4 px-4 text-left">User</th>
                    <th className="py-4 px-4 text-left">Role / Scope</th>
                    <th className="py-4 px-4 text-left">Teacher Escalation Flags</th>
                    <th className="py-4 px-4 text-left">Status / MFA</th>
                    <th className="py-4 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredUsers.map((u) => {
                    const isSuper =
                      u.is_super_admin ||
                      (superAdminEmail !== '' &&
                        u.email.toLowerCase() === superAdminEmail.toLowerCase());
                    const targetRank = u.hierarchy_rank ?? (isSuper ? 5 : RANK_MAP[u.role]);
                    const isSelf = u.id === user.id;
                    const isLockedRow = isSuper || isSelf || targetRank >= user.hierarchy_rank;
                    const rowRoleOptions = assignableRoles.includes(u.role)
                      ? assignableRoles
                      : [...assignableRoles, u.role];

                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          isLockedRow ? 'bg-stone-50/70' : 'hover:bg-[var(--canvas)]/60'
                        }`}
                      >
                        <td className="py-4 px-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-[var(--ink)]">
                              {u.first_name} {u.last_name}
                            </span>
                            {isSuper && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[13px] font-extrabold bg-[var(--up-gold)] text-[var(--up-gold-ink)] border border-[var(--up-gold-lip)]">
                                <Crown className="w-3.5 h-3.5" />
                                SUPER_ADMIN
                              </span>
                            )}
                            {isSelf ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border border-[var(--up-gold)]">
                                <Lock className="w-3.5 h-3.5" />
                                Your Account
                              </span>
                            ) : isLockedRow ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[13px] font-extrabold bg-stone-200 text-stone-700 border border-stone-300">
                                <Lock className="w-3.5 h-3.5" />
                                Protected Rank
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[14px] text-[var(--ink-muted)] mt-0.5">{u.email}</div>
                        </td>

                        <td className="py-4 px-4">
                          <select
                            disabled={isLockedRow}
                            value={u.role}
                            aria-label={`Role for ${u.first_name} ${u.last_name}`}
                            onChange={(e) => void handleChangeUserRole(u, e.target.value as Role)}
                            className="min-h-[48px] px-3.5 py-2 rounded-2xl border-2 border-[var(--border)] bg-white text-base font-extrabold text-[var(--ink)] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {rowRoleOptions.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                          {u.role === 'COUNSELOR' && u.assigned_grade_start && (
                            <div className="text-[13px] font-bold text-[var(--up-maroon)] mt-1">
                              Grades {u.assigned_grade_start}–{u.assigned_grade_end}
                            </div>
                          )}
                        </td>

                        <td className="py-4 px-4">
                          {u.role === 'TEACHER' ? (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={isLockedRow}
                                onClick={() => void handleToggleTeacherFlag(u, 'GLC')}
                                className={`duo-btn min-h-[48px] px-3.5 py-2 text-base ${
                                  u.is_glc ? 'duo-btn-green' : 'duo-btn-outline'
                                }`}
                              >
                                GLC {u.is_glc ? `G${u.glc_grade_level || ''}` : 'Off'}
                              </button>
                              <button
                                type="button"
                                disabled={isLockedRow}
                                onClick={() => void handleToggleTeacherFlag(u, 'SWC')}
                                className={`duo-btn min-h-[48px] px-3.5 py-2 text-base ${
                                  u.is_swc_member ? 'duo-btn-maroon' : 'duo-btn-outline'
                                }`}
                              >
                                SWC {u.is_swc_member ? `G${u.swc_grade_level || ''}` : 'Off'}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[var(--ink-muted)]">—</span>
                          )}
                        </td>

                        <td className="py-4 px-4 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                                u.is_active
                                  ? 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]'
                                  : 'bg-stone-100 text-stone-600 border-stone-300'
                              }`}
                            >
                              {u.is_active ? 'Active' : 'Inactive'}
                            </span>
                            <span
                              className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                                u.totp_enabled
                                  ? 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]'
                                  : 'bg-stone-100 text-stone-600 border-stone-300'
                              }`}
                            >
                              {u.totp_enabled ? '2FA Enrolled' : '2FA Off'}
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={!u.totp_enabled || isLockedRow}
                              onClick={() => void handleResetMFA(u)}
                              title={
                                isLockedRow
                                  ? 'Locked: protected account'
                                  : !u.totp_enabled
                                  ? 'TOTP MFA is not currently enrolled'
                                  : 'Reset TOTP MFA enrollment'
                              }
                              className="duo-btn duo-btn-outline min-h-[48px] px-3.5 py-2 text-base"
                            >
                              <KeyRound className="w-4 h-4" />
                              <span>Reset MFA</span>
                            </button>

                            <button
                              type="button"
                              disabled={isLockedRow}
                              onClick={() => void handleToggleUserStatus(u)}
                              title={
                                isLockedRow
                                  ? 'Locked: protected account'
                                  : u.is_active
                                  ? 'Deactivate account'
                                  : 'Activate account'
                              }
                              className={`duo-btn min-h-[48px] px-4 py-2 text-base ${
                                u.is_active ? 'duo-btn-outline' : 'duo-btn-green'
                              }`}
                            >
                              {u.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* RA 10173 PARENTAL CONSENT REGISTRY */}
      {section === 'CONSENTS' && (
        <div className="duo-card p-6 sm:p-7 space-y-5 animate-fade-slide">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Student Privacy &amp; Family Consent Records ({filteredConsents.length})
              </h2>
              <p className="text-base text-[var(--ink-muted)] mt-0.5">
                Includes all student accounts, including learners awaiting section assignment. Setting status to <strong>GIVEN</strong> activates the account immediately.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-5 h-5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="admin-consent-search" className="sr-only">
                  Search student consent records
                </label>
                <input
                  id="admin-consent-search"
                  type="text"
                  value={consentSearch}
                  onChange={(e) => setConsentSearch(e.target.value)}
                  placeholder="Search student or email..."
                  className="min-h-[48px] pl-11 pr-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base w-64"
                />
              </div>
              {(['ALL', 'PENDING', 'GIVEN', 'WITHDRAWN'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setConsentStatusFilter(st)}
                  className={`duo-btn min-h-[48px] px-4 py-2 text-base ${
                    consentStatusFilter === st ? 'duo-btn-maroon' : 'duo-btn-outline'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border-2 border-[var(--border)]">
            <table className="w-full text-base">
              <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)]">
                <tr>
                  <th className="py-4 px-4 text-left">Student</th>
                  <th className="py-4 px-4 text-left">Class / Section</th>
                  <th className="py-4 px-4 text-left">Consent Status</th>
                  <th className="py-4 px-4 text-left">Signatory Guardian Name</th>
                  <th className="py-4 px-4 text-left">Relationship</th>
                  <th className="py-4 px-4 text-center">Assent</th>
                  <th className="py-4 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredConsents.map((sp) => {
                  const d = consentDrafts[sp.user_id] || {
                    status: 'PENDING',
                    given_by: '',
                    relationship: 'Parent/Guardian',
                    class_id: sp.class_id ? String(sp.class_id) : '',
                  };
                  const unassigned = !sp.class_id || sp.student_id_number === 'UNASSIGNED';
                  return (
                    <tr key={sp.user_id} className="hover:bg-[var(--canvas)]/60 transition-colors">
                      <td className="py-4 px-4">
                        <div className="font-extrabold text-[var(--ink)]">
                          {sp.user?.first_name} {sp.user?.last_name}
                        </div>
                        <div className="text-[14px] text-[var(--ink-muted)]">{sp.user?.email}</div>
                        <div className="font-mono text-[13px] mt-1">
                          {unassigned ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border border-[var(--up-gold)] font-bold font-sans">
                              No Student ID / Class Linked
                            </span>
                          ) : (
                            <span className="text-[var(--ink-muted)]">{sp.student_id_number}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        {canViewClasses ? (
                          <select
                            value={d.class_id}
                            aria-label={`Class for ${sp.user?.first_name} ${sp.user?.last_name}`}
                            onChange={(e) =>
                              setConsentDrafts((p) => ({
                                ...p,
                                [sp.user_id]: { ...d, class_id: e.target.value },
                              }))
                            }
                            className="min-h-[48px] px-3 py-2 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                          >
                            <option value="">Unassigned Class...</option>
                            {classes.map((c) => (
                              <option key={c.id} value={c.id}>
                                Grade {c.grade_level} · {c.section_name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="inline-flex items-center px-3 py-1.5 rounded-2xl border border-[var(--border)] bg-[var(--canvas)] text-base font-semibold text-[var(--ink-muted)]">
                            {sp.class
                              ? `Grade ${sp.class.grade_level} · ${sp.class.section_name}`
                              : 'Unassigned'}
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        <select
                          value={d.status}
                          aria-label={`Consent status for ${sp.user?.first_name} ${sp.user?.last_name}`}
                          onChange={(e) =>
                            setConsentDrafts((p) => ({
                              ...p,
                              [sp.user_id]: { ...d, status: e.target.value },
                            }))
                          }
                          className={`min-h-[48px] px-3.5 py-2 rounded-2xl border-2 text-base font-extrabold ${
                            d.status === 'GIVEN'
                              ? 'bg-[var(--up-green-soft)] border-[var(--up-green-border)] text-[var(--up-green)]'
                              : d.status === 'WITHDRAWN'
                              ? 'bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)] text-[var(--up-maroon)]'
                              : 'bg-[var(--up-gold-soft)] border-[var(--up-gold)] text-[var(--up-gold-ink)]'
                          }`}
                        >
                          <option value="PENDING">PENDING</option>
                          <option value="GIVEN">GIVEN</option>
                          <option value="WITHDRAWN">WITHDRAWN</option>
                        </select>
                      </td>

                      <td className="py-4 px-4">
                        <input
                          type="text"
                          value={d.given_by}
                          aria-label={`Guardian name for ${sp.user?.first_name} ${sp.user?.last_name}`}
                          onChange={(e) =>
                            setConsentDrafts((p) => ({
                              ...p,
                              [sp.user_id]: { ...d, given_by: e.target.value },
                            }))
                          }
                          placeholder="Parent/Guardian Name"
                          className="min-h-[48px] px-3.5 py-2 rounded-2xl border-2 border-[var(--border)] bg-white text-base w-56"
                        />
                      </td>

                      <td className="py-4 px-4">
                        <input
                          type="text"
                          value={d.relationship}
                          aria-label={`Guardian relationship for ${sp.user?.first_name} ${sp.user?.last_name}`}
                          onChange={(e) =>
                            setConsentDrafts((p) => ({
                              ...p,
                              [sp.user_id]: { ...d, relationship: e.target.value },
                            }))
                          }
                          className="min-h-[48px] px-3.5 py-2 rounded-2xl border-2 border-[var(--border)] bg-white text-base w-44"
                        />
                      </td>

                      <td className="py-4 px-4 text-center">
                        {sp.user?.consent_record?.student_assent ? (
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-green-soft)] text-[var(--up-green)] border border-[var(--up-green-border)]">
                            ✓ Assented
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-bold bg-stone-100 text-stone-600 border border-stone-300">
                            Pending
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleSaveConsent(sp.user_id)}
                          className="duo-btn duo-btn-green min-h-[48px] px-5 py-2 text-base"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CLASSES & YEARLY CSV IMPORT */}
      {section === 'CLASSES_CSV' && (
        <div className="space-y-6 animate-fade-slide">
          <div className="grid grid-cols-1 2xl:grid-cols-12 gap-6">
            {/* Sections & Advisers */}
            <div className="2xl:col-span-4 duo-card p-6 space-y-5 h-fit">
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Sections &amp; Advisory Assignments
              </h2>

              <form
                onSubmit={handleCreateClass}
                className="space-y-3 border-b-2 border-[var(--border)] pb-5"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="admin-class-grade" className="sr-only">
                      Section Grade Level
                    </label>
                    <select
                      id="admin-class-grade"
                      value={newClassGrade}
                      onChange={(e) => setNewClassGrade(Number(e.target.value))}
                      className="w-full min-h-[48px] px-3.5 py-2 rounded-2xl border-2 border-[var(--border)] bg-white text-base font-bold"
                    >
                      {[7, 8, 9, 10, 11, 12].map((g) => (
                        <option key={g} value={g}>
                          Grade {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="admin-class-section" className="sr-only">
                      Section Name
                    </label>
                    <input
                      id="admin-class-section"
                      type="text"
                      required
                      value={newClassSec}
                      onChange={(e) => setNewClassSec(e.target.value)}
                      placeholder="Section Name"
                      className="w-full min-h-[48px] px-3.5 py-2 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="admin-class-adviser" className="sr-only">
                    Assign Class Adviser
                  </label>
                  <select
                    id="admin-class-adviser"
                    value={newClassAdviserId}
                    onChange={(e) => setNewClassAdviserId(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                  >
                    <option value="">
                      {canViewUsers
                        ? 'Assign Class Adviser (Teacher)...'
                        : 'Assign Class Adviser (Directory access needed)...'}
                    </option>
                    {teachersList.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.first_name} {t.last_name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="duo-btn duo-btn-maroon w-full min-h-[48px] px-4 py-2.5 text-base"
                >
                  <Plus className="w-5 h-5" />
                  <span>Add Section</span>
                </button>
              </form>

              <div className="space-y-2 max-h-80 overflow-y-auto">
                {classes.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] px-4 py-3 flex justify-between items-center gap-3 text-base"
                  >
                    <span className="font-extrabold text-[var(--ink)]">
                      Grade {c.grade_level} · {c.section_name}
                    </span>
                    <span className="text-[14px] font-semibold text-[var(--ink-muted)]">
                      {c.adviser ? `${c.adviser.first_name} ${c.adviser.last_name}` : 'Unassigned'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t-2 border-[var(--border)]">
                <button
                  type="button"
                  disabled={graduating}
                  onClick={() => void handleGraduateG12()}
                  className="duo-btn duo-btn-gold w-full min-h-[48px] px-4 py-2.5 text-base"
                >
                  <GraduationCap className="w-5 h-5" />
                  <span>
                    {graduating ? 'Graduating Grade 12...' : 'Graduate Active Grade 12 Cohort'}
                  </span>
                </button>
              </div>
            </div>

            {/* Yearly Class List Importer */}
            <div className="2xl:col-span-8 duo-card p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-[var(--ink)]">
                    Yearly Class List Importer &amp; Roster Merge
                  </h2>
                  <p className="text-base text-[var(--ink-muted)] mt-1">
                    Matches existing students by{' '}
                    <code className="font-mono bg-[var(--canvas)] px-1.5 py-0.5 rounded border border-[var(--border)]">
                      student_id_number
                    </code>
                    , promotes sections with{' '}
                    <code className="font-mono bg-[var(--canvas)] px-1.5 py-0.5 rounded border border-[var(--border)]">
                      CASE_HANDOFF
                    </code>{' '}
                    audit logs, and gates new enrollees with PENDING RA 10173 consent.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowFormatGuide((s) => !s)}
                    className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base"
                  >
                    <HelpCircle className="w-5 h-5 text-[var(--up-maroon)]" />
                    <span>{showFormatGuide ? 'Hide Format Guide' : 'CSV Format Guide'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSampleCSV}
                    className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base"
                  >
                    <Download className="w-5 h-5 text-[var(--up-green)]" />
                    <span>Sample Template</span>
                  </button>
                  <label className="duo-btn duo-btn-green min-h-[48px] px-4 py-2 text-base">
                    <Upload className="w-5 h-5" />
                    <span>Upload .CSV</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {showFormatGuide && (
                <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-5 space-y-3 text-base">
                  <div className="font-extrabold text-[var(--up-gold-ink)]">
                    Expected CSV Structure (7 Columns · Header Row Required):
                  </div>
                  <div className="font-mono text-[14px] bg-white border-2 border-[var(--up-gold)] rounded-xl px-4 py-3 text-[var(--ink)] overflow-x-auto">
                    student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[14px] text-[var(--ink)]">
                    <div>
                      <strong>1. student_id_number:</strong> Permanent ID (e.g., {idPrefix}-
                      {yearPrefix}-001)
                    </div>
                    <div>
                      <strong>2. email:</strong> Google Workspace email
                    </div>
                    <div>
                      <strong>3–4. first_name, last_name:</strong> Student display name
                    </div>
                    <div>
                      <strong>5–7. grade / section / adviser:</strong> Grade 7–12 only; adviser
                      email optional
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-csv-scope"
                    className="block text-base font-extrabold text-[var(--ink)]"
                  >
                    Import Scope
                  </label>
                  <select
                    id="admin-csv-scope"
                    value={csvScope}
                    onChange={(e) =>
                      setCsvScope(e.target.value as 'WHOLE_SCHOOL' | 'SPECIFIC_GRADE')
                    }
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                  >
                    <option value="WHOLE_SCHOOL">Whole School (Grades 7–12)</option>
                    <option value="SPECIFIC_GRADE">Single Grade Level Only</option>
                  </select>
                </div>
                {csvScope === 'SPECIFIC_GRADE' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-csv-target-grade"
                      className="block text-base font-extrabold text-[var(--ink)]"
                    >
                      Target Grade Level
                    </label>
                    <select
                      id="admin-csv-target-grade"
                      value={csvTargetGrade}
                      onChange={(e) => setCsvTargetGrade(Number(e.target.value))}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                    >
                      {[7, 8, 9, 10, 11, 12].map((g) => (
                        <option key={g} value={g}>
                          Grade {g}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-csv-school-year"
                    className="block text-base font-extrabold text-[var(--ink)]"
                  >
                    Target School Year
                  </label>
                  <input
                    id="admin-csv-school-year"
                    type="text"
                    value={csvYear}
                    onChange={(e) => setCsvYearOverride(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                  />
                </div>
              </div>

              {/* Input Mode Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--border)] pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCsvMode('BUILDER')}
                    className={`duo-btn min-h-[48px] px-4 py-2 text-base ${
                      csvMode === 'BUILDER' ? 'duo-btn-maroon' : 'duo-btn-outline'
                    }`}
                  >
                    <Table2 className="w-5 h-5" />
                    <span>Interactive Student Table</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCsvText(rowsToCSV(builderRows));
                      setCsvMode('RAW');
                    }}
                    className={`duo-btn min-h-[48px] px-4 py-2 text-base ${
                      csvMode === 'RAW' ? 'duo-btn-maroon' : 'duo-btn-outline'
                    }`}
                  >
                    <FileSpreadsheet className="w-5 h-5" />
                    <span>Raw CSV / Paste Text</span>
                  </button>
                </div>
                {csvMode === 'BUILDER' && (
                  <button
                    type="button"
                    onClick={handleAddBuilderRow}
                    className="duo-btn duo-btn-green min-h-[48px] px-4 py-2 text-base"
                  >
                    <Plus className="w-5 h-5" />
                    <span>Add Student Row</span>
                  </button>
                )}
              </div>

              {csvMode === 'BUILDER' ? (
                <div className="overflow-x-auto rounded-2xl border-2 border-[var(--border)]">
                  <table className="w-full text-base">
                    <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)]">
                      <tr>
                        <th className="py-4 px-4 text-left">Student ID #</th>
                        <th className="py-4 px-4 text-left">Google Email</th>
                        <th className="py-4 px-4 text-left">First Name</th>
                        <th className="py-4 px-4 text-left">Last Name</th>
                        <th className="py-4 px-4 text-left">Grade</th>
                        <th className="py-4 px-4 text-left">Section</th>
                        <th className="py-4 px-4 text-left">Adviser Email</th>
                        <th className="py-4 px-4 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {builderRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-[var(--canvas)]/50">
                          <td className="py-4 px-4">
                            <input
                              type="text"
                              value={row.student_id_number}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, student_id_number: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder={`${idPrefix}-${yearPrefix}-001`}
                              className="w-40 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--border)] bg-white font-mono text-base"
                            />
                          </td>
                          <td className="py-4 px-4">
                            <input
                              type="email"
                              value={row.email}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, email: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="student@school.edu"
                              className="w-56 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--border)] bg-white text-base"
                            />
                          </td>
                          <td className="py-4 px-4">
                            <input
                              type="text"
                              value={row.first_name}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, first_name: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="First"
                              className="w-32 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--border)] bg-white text-base"
                            />
                          </td>
                          <td className="py-4 px-4">
                            <input
                              type="text"
                              value={row.last_name}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, last_name: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="Last"
                              className="w-32 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--border)] bg-white text-base"
                            />
                          </td>
                          <td className="py-4 px-4">
                            <select
                              value={row.grade_level}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, grade_level: Number(e.target.value) };
                                updateBuilderRows(next);
                              }}
                              className="min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--border)] bg-white text-base font-bold"
                            >
                              {[7, 8, 9, 10, 11, 12].map((g) => (
                                <option key={g} value={g}>
                                  G{g}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-4 px-4">
                            <input
                              type="text"
                              value={row.section_name}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, section_name: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="Sapphire"
                              className="w-32 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--border)] bg-white text-base"
                            />
                          </td>
                          <td className="py-4 px-4">
                            <select
                              value={row.adviser_email}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, adviser_email: e.target.value };
                                updateBuilderRows(next);
                              }}
                              className="w-52 min-h-[48px] px-3 py-2 rounded-xl border-2 border-[var(--border)] bg-white text-base"
                            >
                              <option value="">(Keep Existing / None)</option>
                              {teachersList.map((t) => (
                                <option key={t.id} value={t.email}>
                                  {t.first_name} {t.last_name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-4 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                updateBuilderRows(builderRows.filter((_, i) => i !== idx))
                              }
                              disabled={builderRows.length === 1}
                              className="duo-btn duo-btn-outline min-h-[48px] min-w-[48px] px-3 py-2"
                              title="Remove row"
                            >
                              <Trash2 className="w-4 h-4 text-[var(--up-maroon)]" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-3">
                  <textarea
                    rows={8}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="w-full font-mono text-base px-4 py-3 rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setBuilderRows(
                        parseRawCSVToBuilder(
                          csvText,
                          createInitialBuilderRows(schoolShort, yearPrefix)
                        )
                      );
                      setCsvMode('BUILDER');
                    }}
                    className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base"
                  >
                    &larr; Load raw CSV lines back into Interactive Student Table
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void handlePreviewCSV()}
                  className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-2.5 text-base"
                >
                  Preview CSV Merge Diff
                </button>
                {csvPreview && (csvPreview.errors || []).length === 0 && (
                  <button
                    type="button"
                    onClick={() => void handleCommitCSV()}
                    className="duo-btn duo-btn-green min-h-[48px] px-6 py-2.5 text-base"
                  >
                    Confirm &amp; Commit Import
                  </button>
                )}
              </div>

              {csvPreview && (
                <div className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)] p-5 space-y-4 text-base animate-fade-slide">
                  {(csvPreview.errors || []).length > 0 && (
                    <div className="bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] text-[var(--up-maroon)] p-4 rounded-2xl space-y-1.5">
                      <div className="font-extrabold">Validation Issues Found:</div>
                      {(csvPreview.errors || []).map((errMsg, i) => (
                        <div key={i}>• {errMsg}</div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] text-[var(--up-green)] p-4 rounded-2xl font-bold">
                      New (Pending Consent):{' '}
                      <strong className="tabular-nums font-black">
                        {(csvPreview.new_students || []).length}
                      </strong>
                    </div>
                    <div className="bg-white border-2 border-[var(--border)] text-[var(--ink)] p-4 rounded-2xl font-bold">
                      Promoted / Updated:{' '}
                      <strong className="tabular-nums font-black">
                        {(csvPreview.promoted_or_updated || []).length}
                      </strong>
                    </div>
                    <div className="bg-white border-2 border-[var(--border)] text-[var(--ink-muted)] p-4 rounded-2xl font-bold">
                      Unchanged:{' '}
                      <strong className="tabular-nums font-black">
                        {(csvPreview.unchanged || []).length}
                      </strong>
                    </div>
                    <div className="bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] text-[var(--up-gold-ink)] p-4 rounded-2xl font-bold">
                      Missing in Scope:{' '}
                      <strong className="tabular-nums font-black">
                        {(csvPreview.missing_from_csv || []).length}
                      </strong>
                    </div>
                  </div>
                  {(csvPreview.missing_from_csv || []).length > 0 && (
                    <div className="space-y-2">
                      <div className="font-extrabold text-[var(--ink)]">
                        Select Missing Students in Scope to Archive (Transferred):
                      </div>
                      {(csvPreview.missing_from_csv || []).map((m) => (
                        <label
                          key={m.student_id}
                          className="flex items-center gap-3 bg-white px-4 py-3 rounded-2xl border-2 border-[var(--border)] cursor-pointer min-h-[48px]"
                        >
                          <input
                            type="checkbox"
                            checked={archiveIds.includes(m.student_id)}
                            onChange={(e) =>
                              setArchiveIds((p) =>
                                e.target.checked
                                  ? [...p, m.student_id]
                                  : p.filter((x) => x !== m.student_id)
                              )
                            }
                            className="w-5 h-5 accent-[var(--up-maroon)]"
                          />
                          <span className="font-semibold">
                            {m.name} ({m.student_id_number} · G{m.grade_level} {m.section_name})
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS & RISK RULES */}
      {section === 'SETTINGS' && (
        <form onSubmit={handleSaveSettings} className="duo-card p-6 sm:p-7 space-y-6 animate-fade-slide">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[var(--border)] pb-4">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2">
                <Settings className="w-5 h-5 text-[var(--up-maroon)]" />
                Live Campus Branding, Risk Thresholds, Feature Flags &amp; Retention Rules
              </h2>
              <p className="text-base text-[var(--ink-muted)] mt-1">
                All updates apply dynamically across portals immediately upon saving.
              </p>
            </div>
            <button
              type="submit"
              className="duo-btn duo-btn-green min-h-[48px] px-6 py-2.5 text-base shrink-0"
            >
              Save All Settings
            </button>
          </div>

          <div className="space-y-6">
            {settingsByCategory.map(([category, rows]) => (
              <div key={category} className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold uppercase tracking-wider bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border border-[var(--up-gold)]">
                    {category.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {rows.map((s) => (
                    <div
                      key={s.key}
                      className="rounded-2xl border-2 border-[var(--border)] p-4 space-y-2 bg-[var(--canvas)]/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`setting-${s.key}`}
                          className="text-base font-extrabold text-[var(--ink)] font-mono break-all"
                        >
                          {s.key}
                        </label>
                      </div>
                      <input
                        id={`setting-${s.key}`}
                        type="text"
                        value={settingsEdits[s.key] ?? ''}
                        onChange={(e) =>
                          setSettingsEdits((p) => ({ ...p, [s.key]: e.target.value }))
                        }
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </form>
      )}

      {/* CURATED LIBRARIES */}
      {section === 'LIBRARIES' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fade-slide">
          <div className="duo-card p-6 space-y-5">
            <h2 className="text-xl font-extrabold text-[var(--ink)]">
              Bible Verse Library ({verses.length} Items)
            </h2>
            <form
              onSubmit={handleAddVerse}
              className="space-y-3 border-b-2 border-[var(--border)] pb-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="admin-verse-category" className="sr-only">
                    Verse Emotion Category
                  </label>
                  <select
                    id="admin-verse-category"
                    value={vCat}
                    onChange={(e) => setVCat(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base font-bold"
                  >
                    {['ANXIETY', 'SADNESS', 'ANGER', 'LONELINESS', 'HOPELESSNESS', 'GENERAL'].map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label htmlFor="admin-verse-ref" className="sr-only">
                    Scripture Reference
                  </label>
                  <input
                    id="admin-verse-ref"
                    type="text"
                    required
                    value={vRef}
                    onChange={(e) => setVRef(e.target.value)}
                    placeholder="Reference (e.g., Psalm 46:1)"
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="admin-verse-text" className="sr-only">
                  Scripture Verse Text
                </label>
                <textarea
                  id="admin-verse-text"
                  required
                  rows={3}
                  value={vText}
                  onChange={(e) => setVText(e.target.value)}
                  placeholder="Public-domain WEB Scripture text..."
                  className="w-full min-h-[88px] px-4 py-3 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                />
              </div>
              <button type="submit" className="duo-btn duo-btn-maroon min-h-[48px] px-5 py-2.5 text-base">
                <Plus className="w-5 h-5" />
                <span>Add Verse</span>
              </button>
            </form>

            <div className="space-y-3 max-h-[480px] overflow-y-auto">
              {verses.map((v) => (
                <div
                  key={v.id}
                  className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4 flex justify-between items-start gap-3 text-base"
                >
                  <div className="space-y-1">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border border-[var(--up-maroon-border)]">
                      {v.emotion_category}
                    </span>
                    <div>
                      <strong className="font-extrabold text-[var(--ink)]">{v.reference}:</strong>{' '}
                      {v.verse_text}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteVerse(v.id)}
                    aria-label={`Delete verse ${v.reference}`}
                    className="duo-btn duo-btn-outline min-h-[48px] min-w-[48px] px-3 py-2 shrink-0"
                  >
                    <Trash2 className="w-4 h-4 text-[var(--up-maroon)]" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="duo-card p-6 space-y-5">
            <h2 className="text-xl font-extrabold text-[var(--ink)]">
              Word of the Day Quote Library ({quotes.length} Items)
            </h2>
            <form
              onSubmit={handleAddQuote}
              className="space-y-3 border-b-2 border-[var(--border)] pb-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="admin-quote-category" className="sr-only">
                    Quote Emotion Category
                  </label>
                  <select
                    id="admin-quote-category"
                    value={qCat}
                    onChange={(e) => setQCat(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base font-bold"
                  >
                    {['ANXIETY', 'SADNESS', 'ANGER', 'LONELINESS', 'HOPELESSNESS', 'GENERAL'].map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label htmlFor="admin-quote-attribution" className="sr-only">
                    Quote Attribution
                  </label>
                  <input
                    id="admin-quote-attribution"
                    type="text"
                    required
                    value={qAttr}
                    onChange={(e) => setQAttr(e.target.value)}
                    placeholder="Attribution"
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="admin-quote-text" className="sr-only">
                  Reflection Quote Text
                </label>
                <textarea
                  id="admin-quote-text"
                  required
                  rows={3}
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  placeholder="Attributed inspiring quote..."
                  className="w-full min-h-[88px] px-4 py-3 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                />
              </div>
              <button type="submit" className="duo-btn duo-btn-green min-h-[48px] px-5 py-2.5 text-base">
                <Plus className="w-5 h-5" />
                <span>Add Quote</span>
              </button>
            </form>

            <div className="space-y-3 max-h-[480px] overflow-y-auto">
              {quotes.map((q) => (
                <div
                  key={q.id}
                  className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4 flex justify-between items-start gap-3 text-base"
                >
                  <div className="space-y-1">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-extrabold bg-[var(--up-green-soft)] text-[var(--up-green)] border border-[var(--up-green-border)]">
                      {q.emotion_category}
                    </span>
                    <div>
                      &ldquo;{q.quote_text}&rdquo; —{' '}
                      <strong className="font-extrabold text-[var(--ink)]">{q.attribution}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteQuote(q.id)}
                    aria-label={`Delete quote by ${q.attribution}`}
                    className="duo-btn duo-btn-outline min-h-[48px] min-w-[48px] px-3 py-2 shrink-0"
                  >
                    <Trash2 className="w-4 h-4 text-[var(--up-maroon)]" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RETENTION & DISPOSAL */}
      {section === 'RETENTION' && !retPreview && (
        <div className="duo-card p-8 text-center text-base font-bold text-[var(--ink-muted)] animate-fade-slide">
          Loading data retention eligibility preview...
        </div>
      )}
      {section === 'RETENTION' && retPreview && (
        <div className="duo-card p-6 sm:p-7 space-y-6 animate-fade-slide">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Data Retention &amp; Disposal Console (RA 10173 Compliance)
              </h2>
              <p className="text-base text-[var(--ink-muted)] mt-1">
                Deletes expired ephemeral wellness logs and scrubs narrative PII from expired closed concerns. Open Counseling Cases remain strictly protected.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSection('RETENTION', true)}
              className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base shrink-0"
            >
              <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Recalculate</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-2xl border-2 border-[var(--border)] p-5 bg-[var(--canvas)] space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                Expired Absences
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                {retPreview.eligible_counts.absences}
              </div>
              <div className="text-[13px] font-semibold text-[var(--ink-muted)]">
                &lt; {retPreview.cutoffs.mood_absence}
              </div>
            </div>

            <div className="rounded-2xl border-2 border-[var(--border)] p-5 bg-[var(--canvas)] space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                Expired Moods
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                {retPreview.eligible_counts.moods}
              </div>
              <div className="text-[13px] font-semibold text-[var(--ink-muted)]">
                &lt; {retPreview.cutoffs.mood_absence}
              </div>
            </div>

            <div className="rounded-2xl border-2 border-[var(--border)] p-5 bg-[var(--canvas)] space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                Expired Vents
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                {retPreview.eligible_counts.vents}
              </div>
              <div className="text-[13px] font-semibold text-[var(--ink-muted)]">
                &lt; {retPreview.cutoffs.vent_kudos}
              </div>
            </div>

            <div className="rounded-2xl border-2 border-[var(--border)] p-5 bg-[var(--canvas)] space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                Expired Concerns
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                {retPreview.eligible_counts.closed_concerns}
              </div>
              <div className="text-[13px] font-semibold text-[var(--ink-muted)]">
                &lt; {retPreview.cutoffs.concerns}
              </div>
            </div>

            <div className="rounded-2xl border-2 border-[var(--up-green-border)] p-5 bg-[var(--up-green-soft)] text-[var(--up-green)] space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider">
                Protected Open Cases
              </div>
              <div className="text-3xl font-black tabular-nums">
                {retPreview.eligible_counts.open_cases_protected}
              </div>
              <div className="text-[13px] font-bold">Excluded from purge</div>
            </div>
          </div>

          <div>
            <button
              type="button"
              disabled={executingRetention}
              onClick={() => void handleExecuteRetention()}
              className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-3 text-base"
            >
              {executingRetention
                ? 'Executing Scheduled Retention Disposal...'
                : 'Execute Scheduled Retention Disposal (Confirmed)'}
            </button>
          </div>
        </div>
      )}

      {/* SECURITY AUDIT LOG */}
      {section === 'AUDIT' && (
        <div className="duo-card p-6 sm:p-7 space-y-5 animate-fade-slide">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Security Audit Events ({filteredAuditLogs.length})
              </h2>
              <p className="text-base text-[var(--ink-muted)] mt-0.5">
                Filter recorded authentication, provisioning, consent, RBAC, and retention logs.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-5 h-5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="admin-audit-search" className="sr-only">
                  Filter security audit logs
                </label>
                <input
                  id="admin-audit-search"
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter by actor, action, metadata..."
                  className="min-h-[48px] pl-11 pr-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base w-72"
                />
              </div>
              <label htmlFor="admin-audit-action" className="sr-only">
                Filter by audit action type
              </label>
              <select
                id="admin-audit-action"
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base font-bold"
              >
                <option value="ALL">All Actions ({auditLogs.length})</option>
                {uniqueAuditActions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadSection('AUDIT', true)}
                className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base"
                title="Refresh Security Logs"
              >
                <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[640px] rounded-2xl border-2 border-[var(--border)]">
            <table className="w-full text-base border-collapse">
              <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)] sticky top-0">
                <tr>
                  <th className="py-4 px-4 text-left whitespace-nowrap">Timestamp</th>
                  <th className="py-4 px-4 text-left whitespace-nowrap">Actor</th>
                  <th className="py-4 px-4 text-left whitespace-nowrap">Role</th>
                  <th className="py-4 px-4 text-left whitespace-nowrap">Action</th>
                  <th className="py-4 px-4 text-left whitespace-nowrap">Target</th>
                  <th className="py-4 px-4 text-left">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredAuditLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-[var(--canvas)]/60 transition-colors">
                    <td className="py-4 px-4 font-mono text-[14px] text-[var(--ink-muted)] whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="py-4 px-4 font-bold text-[var(--ink)] whitespace-nowrap">
                      {l.actor_email}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                          ROLE_BADGE_CLASS[l.actor_role] ||
                          'bg-stone-100 text-stone-700 border-stone-300'
                        }`}
                      >
                        {l.actor_role}
                      </span>
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-3 py-1 rounded-xl text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border border-[var(--up-gold)]">
                        {l.action_type}
                      </span>
                    </td>
                    <td className="py-4 px-4 font-semibold text-[var(--ink)] whitespace-nowrap">
                      {l.target_resource}
                    </td>
                    <td className="py-4 px-4">
                      <code className="inline-block max-w-lg break-all font-mono text-[13px] text-[var(--ink)] bg-[var(--canvas)] border border-[var(--border)] px-3 py-1.5 rounded-xl">
                        {l.metadata || '—'}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
