import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Database,
  Download,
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
  ShieldCheck,
  Sliders,
  Table2,
  Trash2,
  Upload,
  Users,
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

interface AdminPortalProps {
  user: User;
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type Tab = 'USERS' | 'CONSENTS' | 'CLASSES_CSV' | 'SETTINGS' | 'LIBRARIES' | 'RETENTION' | 'AUDIT';

interface BuilderRow {
  student_id_number: string;
  email: string;
  first_name: string;
  last_name: string;
  grade_level: number;
  section_name: string;
  adviser_email: string;
}

const DEFAULT_BUILDER_ROWS: BuilderRow[] = [
  {
    student_id_number: 'UPIS-2027-701',
    email: 'student.new7@sentinel.edu',
    first_name: 'Marco',
    last_name: 'Reyes',
    grade_level: 7,
    section_name: 'Sapphire',
    adviser_email: 'adviser.cruz@sentinel.edu',
  },
];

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

function parseRawCSVToBuilder(csvText: string): BuilderRow[] {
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
  return parsed.length > 0 ? parsed : DEFAULT_BUILDER_ROWS;
}

export function AdminPortal({ user, onSuccess, onError }: AdminPortalProps) {
  const { refreshSettings } = useSettings();
  const [tab, setTab] = useState<Tab>('USERS');

  // Users & RBAC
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
  const [consentStatusFilter, setConsentStatusFilter] = useState<'ALL' | 'PENDING' | 'GIVEN' | 'WITHDRAWN'>('ALL');

  // Classes & CSV Import
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [newClassGrade, setNewClassGrade] = useState(7);
  const [newClassSec, setNewClassSec] = useState('');
  const [newClassAdviserId, setNewClassAdviserId] = useState('');

  const [csvMode, setCsvMode] = useState<'BUILDER' | 'RAW'>('BUILDER');
  const [builderRows, setBuilderRows] = useState<BuilderRow[]>(DEFAULT_BUILDER_ROWS);
  const [showFormatGuide, setShowFormatGuide] = useState(true);
  const [csvScope, setCsvScope] = useState<'WHOLE_SCHOOL' | 'SPECIFIC_GRADE'>('WHOLE_SCHOOL');
  const [csvTargetGrade, setCsvTargetGrade] = useState(7);
  const [csvYear, setCsvYear] = useState('2026-2027');
  const [csvText, setCsvText] = useState(() => rowsToCSV(DEFAULT_BUILDER_ROWS));
  const [csvPreview, setCsvPreview] = useState<{
    scope: string;
    target_grade: number;
    new_students: Array<Record<string, unknown>>;
    promoted_or_updated: Array<Record<string, unknown>>;
    unchanged: Array<Record<string, unknown>>;
    missing_from_csv: Array<{ student_id: number; student_id_number: string; name: string; grade_level: number; section_name: string }>;
    errors: string[];
  } | null>(null);
  const [archiveIds, setArchiveIds] = useState<number[]>([]);

  // Settings
  const [settingsRows, setSettingsRows] = useState<Array<{ id: number; key: string; value: string; category: string }>>([]);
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
    eligible_counts: { absences: number; moods: number; vents: number; closed_concerns: number; open_cases_protected: number };
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('ALL');
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadTab = useCallback(async (active: Tab) => {
    try {
      if (active === 'USERS') {
        const [uRes, cRes] = await Promise.all([api.admin.getUsers(), api.admin.getClasses()]);
        setUsers(uRes.users || []);
        setSuperAdminEmail(uRes.super_admin_email || '');
        setClasses(cRes.classes || []);
      } else if (active === 'CONSENTS') {
        const [res, cRes] = await Promise.all([api.admin.getConsents(), api.admin.getClasses()]);
        const list = res.students || [];
        setConsents(list);
        setClasses(cRes.classes || []);
        const init: Record<number, { status: string; given_by: string; relationship: string; class_id: string }> = {};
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
        const [cRes, uRes] = await Promise.all([api.admin.getClasses(), api.admin.getUsers()]);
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
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTab(tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadTab]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createUser({
        email: newEmail.trim(),
        first_name: newFirst.trim(),
        last_name: newLast.trim(),
        role: newRole,
        assigned_grade_start: newRole === 'COUNSELOR' ? Number(newGStart) : null,
        assigned_grade_end: newRole === 'COUNSELOR' ? Number(newGEnd) : null,
        is_glc: newRole === 'TEACHER' && newGLC,
        glc_grade_level: newRole === 'TEACHER' && newGLC ? Number(newGLCGrade) : null,
        is_swc_member: newRole === 'TEACHER' && newSWC,
        swc_grade_level: newRole === 'TEACHER' && newSWC ? Number(newSWCGrade) : null,
        student_id_number: newRole === 'STUDENT' ? newStudentIdNum.trim() : undefined,
        class_id: newRole === 'STUDENT' && newClassId ? Number(newClassId) : null,
      });
      setNewEmail('');
      setNewFirst('');
      setNewLast('');
      setNewStudentIdNum('');
      onSuccess('Institutional account provisioned cleanly.');
      await loadTab('USERS');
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
      await loadTab('USERS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed changing user role.');
    }
  };

  const handleToggleUserStatus = async (u: User) => {
    try {
      await api.admin.updateUserStatus(u.id, !u.is_active);
      onSuccess(`${u.email} marked ${!u.is_active ? 'Active' : 'Deactivated'}.`);
      await loadTab('USERS');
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
      await loadTab('USERS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed updating role flags.');
    }
  };

  const handleResetMFA = async (u: User) => {
    try {
      await api.admin.resetUserMFA(u.id);
      onSuccess(`Reset TOTP MFA enrollment for ${u.email}.`);
      await loadTab('USERS');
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
      onSuccess(`Consent saved (${res.consent_record.status} · Account ${res.student_active ? 'Active' : 'Inactive'}).`);
      await loadTab('CONSENTS');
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
        adviser_id: newClassAdviserId ? Number(newClassAdviserId) : null,
      });
      setNewClassSec('');
      onSuccess('Class created.');
      await loadTab('CLASSES_CSV');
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
      'UPIS-2027-701,student.new7@sentinel.edu,Marco,Reyes,7,Sapphire,adviser.cruz@sentinel.edu\n' +
      'UPIS-2026-901,student.juan@sentinel.edu,Juan,Dela Cruz,10,Ruby,adviser.delrosario@sentinel.edu\n';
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
      await loadTab('CLASSES_CSV');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'CSV commit failed.');
    }
  };

  const handleGraduateG12 = async () => {
    try {
      const res = await api.admin.graduateGrade12();
      onSuccess(`Graduated ${res.graduated_count} Grade 12 student accounts cleanly.`);
      await loadTab('CLASSES_CSV');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed graduating Grade 12.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.updateSettings(settingsEdits);
      await refreshSettings();
      onSuccess('System configuration saved & applied live!');
      await loadTab('SETTINGS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving settings.');
    }
  };

  const handleAddVerse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createVerse({ emotion_category: vCat, reference: vRef, verse_text: vText, is_daily_suitable: true });
      setVRef('');
      setVText('');
      onSuccess('Added scripture verse.');
      await loadTab('LIBRARIES');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed adding verse.');
    }
  };

  const handleAddQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createQuote({ emotion_category: qCat, attribution: qAttr, quote_text: qText, is_daily_suitable: true });
      setQAttr('');
      setQText('');
      onSuccess('Added reflection quote.');
      await loadTab('LIBRARIES');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed adding quote.');
    }
  };

  const handleExecuteRetention = async () => {
    try {
      const res = await api.admin.executeRetention();
      onSuccess(
        `Retention Disposal complete: ${res.purged_absences} absences, ${res.purged_moods} moods, ${res.purged_vents} vents, ${res.scrubbed_concerns} concerns scrubbed. Protected ${res.protected_open_cases} open case cohorts.`
      );
      await loadTab('RETENTION');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Retention execution failed.');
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
        setBuilderRows(parseRawCSVToBuilder(text));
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
        u.role.toLowerCase().includes(q)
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

  const teachersList = useMemo(() => users.filter((u) => u.role === 'TEACHER'), [users]);

  const roleBadgeClass: Record<string, string> = {
    ADMIN: 'bg-rose-50 text-rose-700 border-rose-200',
    PRINCIPAL: 'bg-amber-50 text-amber-800 border-amber-200',
    COUNSELOR: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    TEACHER: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    STUDENT: 'bg-sky-50 text-sky-700 border-sky-200',
    PUBLIC: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Strict Least Privilege Gradient Header */}
      <div className="relative overflow-hidden rounded-2xl border border-rose-200/80 bg-gradient-to-r from-white via-rose-50/40 to-indigo-50/60 p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">System Administration &amp; Governance</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
              <Lock className="w-3 h-3" /> Zero Clinical Data Access (Option A)
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            RBAC · RA 10173 Parent Consents · Yearly CSV Rollover · Risk Rules &amp; Branding · Retention &amp; Technical Audit
          </p>
        </div>

        <nav className="flex flex-wrap gap-1.5">
          {[
            { id: 'USERS' as Tab, label: 'Users & Role Flags', icon: Users },
            { id: 'CONSENTS' as Tab, label: pendingConsentsCount > 0 ? `Consent Registry (${pendingConsentsCount} Pending)` : 'Consent Registry', icon: ShieldCheck },
            { id: 'CLASSES_CSV' as Tab, label: 'Classes & CSV Import', icon: FileSpreadsheet },
            { id: 'SETTINGS' as Tab, label: 'Settings & Thresholds', icon: Sliders },
            { id: 'LIBRARIES' as Tab, label: 'Verse & Quote Library', icon: BookOpen },
            { id: 'RETENTION' as Tab, label: 'Retention Disposal', icon: Database },
            { id: 'AUDIT' as Tab, label: 'Security Audit', icon: Shield },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  tab === item.id
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white/90 border border-slate-200 text-slate-700 hover:bg-white hover:border-indigo-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* USERS & OPTION A FLAGS */}
      {tab === 'USERS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form onSubmit={handleCreateUser} className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-indigo-600" />
              Provision Institutional Account
            </h2>
            <input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Google Email Address *" className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200" />
            <div className="grid grid-cols-2 gap-2">
              <input type="text" required value={newFirst} onChange={(e) => setNewFirst(e.target.value)} placeholder="First Name *" className="text-xs px-3 py-2 rounded-lg border border-slate-200" />
              <input type="text" required value={newLast} onChange={(e) => setNewLast(e.target.value)} placeholder="Last Name *" className="text-xs px-3 py-2 rounded-lg border border-slate-200" />
            </div>
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white">
              <option value="TEACHER">TEACHER (Class Adviser / Faculty)</option>
              <option value="COUNSELOR">COUNSELOR (Guidance Counselor)</option>
              <option value="PRINCIPAL">PRINCIPAL (Aggregate Oversight)</option>
              <option value="ADMIN">ADMIN (System Registrar)</option>
              <option value="STUDENT">STUDENT</option>
            </select>

            {newRole === 'STUDENT' && (
              <div className="bg-sky-50 border border-sky-200 p-3 rounded-lg space-y-2 text-xs">
                <input
                  type="text"
                  value={newStudentIdNum}
                  onChange={(e) => setNewStudentIdNum(e.target.value)}
                  placeholder="Student ID # (Optional, auto-generated)"
                  className="w-full px-2.5 py-1.5 rounded border border-sky-200 bg-white"
                />
                <select
                  value={newClassId}
                  onChange={(e) => setNewClassId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-sky-200 bg-white"
                >
                  <option value="">Assign Section / Class (Optional — or set in Consent Registry)...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      Grade {c.grade_level} · {c.section_name} ({c.school_year})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {newRole === 'COUNSELOR' && (
              <div className="grid grid-cols-2 gap-2 bg-indigo-50 p-2.5 rounded-lg text-xs">
                <div>
                  <label className="block font-semibold text-indigo-900 mb-1">Grade Start</label>
                  <input type="number" min={7} max={12} value={newGStart} onChange={(e) => setNewGStart(e.target.value)} className="w-full px-2 py-1 rounded border border-indigo-200 bg-white" />
                </div>
                <div>
                  <label className="block font-semibold text-indigo-900 mb-1">Grade End</label>
                  <input type="number" min={7} max={12} value={newGEnd} onChange={(e) => setNewGEnd(e.target.value)} className="w-full px-2 py-1 rounded border border-indigo-200 bg-white" />
                </div>
              </div>
            )}

            {newRole === 'TEACHER' && (
              <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-lg space-y-2 text-xs">
                <label className="flex items-center justify-between gap-2 font-semibold text-emerald-900 cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <input type="checkbox" checked={newGLC} onChange={(e) => setNewGLC(e.target.checked)} />
                    Grade Level Coordinator (is_glc)
                  </span>
                  {newGLC && <input type="number" min={7} max={12} value={newGLCGrade} onChange={(e) => setNewGLCGrade(e.target.value)} className="w-16 px-2 py-0.5 rounded border border-emerald-300 bg-white" />}
                </label>
                <label className="flex items-center justify-between gap-2 font-semibold text-emerald-900 cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <input type="checkbox" checked={newSWC} onChange={(e) => setNewSWC(e.target.checked)} />
                    SWC Member (is_swc_member)
                  </span>
                  {newSWC && <input type="number" min={7} max={12} value={newSWCGrade} onChange={(e) => setNewSWCGrade(e.target.value)} className="w-16 px-2 py-0.5 rounded border border-emerald-300 bg-white" />}
                </label>
              </div>
            )}

            <button type="submit" className="w-full py-2.5 rounded-xl bg-gradient-to-r from-slate-900 to-indigo-950 hover:from-slate-800 hover:to-indigo-900 text-white text-xs font-semibold cursor-pointer shadow-xs">
              Provision Account
            </button>
          </form>

          <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 overflow-x-auto">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">Registered Directory ({filteredUsers.length})</h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user, email, role..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-200 bg-slate-50/70">
                <tr>
                  <th className="px-3 py-2.5 text-left">User</th>
                  <th className="px-3 py-2.5 text-left">Role / Scope</th>
                  <th className="px-3 py-2.5 text-left">Teacher Escalation Flags</th>
                  <th className="px-3 py-2.5 text-left">Status / MFA</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isSuper = u.email.toLowerCase() === superAdminEmail.toLowerCase();
                  const lockRole = isSuper || u.id === user.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          {u.first_name} {u.last_name}
                          {isSuper && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">SUPER_ADMIN</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          disabled={lockRole}
                          value={u.role}
                          onChange={(e) => void handleChangeUserRole(u, e.target.value as Role)}
                          className="px-2 py-1 rounded border border-slate-200 bg-white font-bold text-slate-800 disabled:opacity-65 cursor-pointer"
                        >
                          {(['STUDENT', 'TEACHER', 'COUNSELOR', 'PRINCIPAL', 'ADMIN'] as Role[]).map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                        {u.role === 'COUNSELOR' && u.assigned_grade_start && (
                          <div className="text-[10px] text-indigo-700 mt-0.5">Grades {u.assigned_grade_start}–{u.assigned_grade_end}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {u.role === 'TEACHER' ? (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => void handleToggleTeacherFlag(u, 'GLC')}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                u.is_glc ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-500 border-slate-200'
                              }`}
                            >
                              GLC {u.is_glc ? `G${u.glc_grade_level || ''}` : 'Off'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleTeacherFlag(u, 'SWC')}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                u.is_swc_member ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-500 border-slate-200'
                              }`}
                            >
                              SWC {u.is_swc_member ? `G${u.swc_grade_level || ''}` : 'Off'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {u.is_active ? 'Active' : 'Inactive'}
                        </span>
                        {u.totp_enabled && <span className="ml-1 text-[10px] font-semibold text-indigo-700">2FA✓</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-1 whitespace-nowrap">
                        {u.totp_enabled && (
                          <button type="button" onClick={() => void handleResetMFA(u)} className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold cursor-pointer" title="Reset MFA">
                            <KeyRound className="w-3 h-3 inline" />
                          </button>
                        )}
                        {u.id !== user.id && (
                          <button type="button" onClick={() => void handleToggleUserStatus(u)} className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold cursor-pointer">
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* RA 10173 PARENTAL CONSENT REGISTRY */}
      {tab === 'CONSENTS' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm animate-fade-slide">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">RA 10173 Parental Consent &amp; Student Assent Registry</h2>
              <p className="text-xs text-slate-500">
                Includes ALL Student accounts (even accounts awaiting section assignment). Setting Consent to <strong>GIVEN</strong> activates the account immediately.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2" />
                <input
                  type="text"
                  value={consentSearch}
                  onChange={(e) => setConsentSearch(e.target.value)}
                  placeholder="Search student or email..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-52"
                />
              </div>
              {(['ALL', 'PENDING', 'GIVEN', 'WITHDRAWN'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setConsentStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                    consentStatusFilter === st ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Student</th>
                  <th className="px-4 py-3 text-left">Class / Section</th>
                  <th className="px-4 py-3 text-left">Consent Status</th>
                  <th className="px-4 py-3 text-left">Signatory Guardian Name</th>
                  <th className="px-4 py-3 text-left">Relationship</th>
                  <th className="px-4 py-3 text-center">Assent</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredConsents.map((sp) => {
                  const d = consentDrafts[sp.user_id] || {
                    status: 'PENDING',
                    given_by: '',
                    relationship: 'Parent/Guardian',
                    class_id: sp.class_id ? String(sp.class_id) : '',
                  };
                  const unassigned = !sp.class_id || sp.student_id_number === 'UNASSIGNED';
                  return (
                    <tr key={sp.user_id} className="hover:bg-indigo-50/20 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{sp.user?.first_name} {sp.user?.last_name}</div>
                        <div className="text-[11px] text-slate-500">{sp.user?.email}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {unassigned ? (
                            <span className="text-amber-700 font-semibold">No Student ID / Class Linked</span>
                          ) : (
                            sp.student_id_number
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={d.class_id}
                          onChange={(e) => setConsentDrafts((p) => ({ ...p, [sp.user_id]: { ...d, class_id: e.target.value } }))}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="">Unassigned Class...</option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              Grade {c.grade_level} · {c.section_name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={d.status}
                          onChange={(e) => setConsentDrafts((p) => ({ ...p, [sp.user_id]: { ...d, status: e.target.value } }))}
                          className={`px-2.5 py-1.5 rounded-lg border font-bold ${
                            d.status === 'GIVEN'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : d.status === 'WITHDRAWN'
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          <option value="PENDING">PENDING</option>
                          <option value="GIVEN">GIVEN</option>
                          <option value="WITHDRAWN">WITHDRAWN</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={d.given_by}
                          onChange={(e) => setConsentDrafts((p) => ({ ...p, [sp.user_id]: { ...d, given_by: e.target.value } }))}
                          placeholder="Parent/Guardian Name"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 w-44"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={d.relationship}
                          onChange={(e) => setConsentDrafts((p) => ({ ...p, [sp.user_id]: { ...d, relationship: e.target.value } }))}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 w-32"
                        />
                      </td>
                      <td className="px-4 py-3 text-center font-semibold">
                        {sp.user?.consent_record?.student_assent ? (
                          <span className="text-emerald-600">✓ Assented</span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleSaveConsent(sp.user_id)}
                          className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-indigo-700 text-white font-semibold cursor-pointer transition-colors"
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
      {tab === 'CLASSES_CSV' && (
        <div className="space-y-6 animate-fade-slide">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">Sections &amp; Advisory Assignments</h2>
              <form onSubmit={handleCreateClass} className="space-y-2.5 border-b border-slate-100 pb-4">
                <div className="grid grid-cols-2 gap-2">
                  <select value={newClassGrade} onChange={(e) => setNewClassGrade(Number(e.target.value))} className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-white">
                    {[7, 8, 9, 10, 11, 12].map((g) => (
                      <option key={g} value={g}>Grade {g}</option>
                    ))}
                  </select>
                  <input type="text" required value={newClassSec} onChange={(e) => setNewClassSec(e.target.value)} placeholder="Section Name" className="text-xs px-2.5 py-2 rounded-lg border border-slate-200" />
                </div>
                <select value={newClassAdviserId} onChange={(e) => setNewClassAdviserId(e.target.value)} className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-white">
                  <option value="">Assign Class Adviser (Teacher)...</option>
                  {teachersList.map((t) => (
                    <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
                  ))}
                </select>
                <button type="submit" className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">Add Section</button>
              </form>

              <div className="space-y-1.5 max-h-64 overflow-y-auto text-xs">
                {classes.map((c) => (
                  <div key={c.id} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex justify-between items-center">
                    <span className="font-bold text-slate-800">Grade {c.grade_level} · {c.section_name}</span>
                    <span className="text-slate-600">{c.adviser ? `${c.adviser.first_name} ${c.adviser.last_name}` : 'Unassigned'}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => void handleGraduateG12()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
                >
                  <GraduationCap className="w-4 h-4" /> Graduate Active Grade 12 Cohort
                </button>
              </div>
            </div>

            <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Yearly Class List Importer &amp; Merge Tool (PMP 6.12)</h2>
                  <p className="text-xs text-slate-500">
                    Matches existing students by <code className="font-mono bg-slate-100 px-1 rounded">student_id_number</code>, promotes sections with <code className="font-mono bg-slate-100 px-1 rounded">CASE_HANDOFF</code> audit logs, and gates new enrollees with PENDING RA 10173 consent.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFormatGuide((s) => !s)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 text-xs font-semibold cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" /> {showFormatGuide ? 'Hide Format Guide' : 'CSV Format Guide'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSampleCSV}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-600" /> Sample Template
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Upload .CSV
                    <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
              </div>

              {showFormatGuide && (
                <div className="rounded-xl bg-gradient-to-r from-sky-50 via-indigo-50/50 to-slate-50 border border-sky-200 p-4 space-y-2 text-xs">
                  <div className="font-bold text-sky-950">Expected CSV Structure (7 Columns · Header Row Required):</div>
                  <div className="font-mono text-[11px] bg-white border border-sky-200 rounded-lg px-3 py-2 text-slate-800 overflow-x-auto">
                    student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] text-slate-700 pt-1">
                    <div><strong>1. student_id_number:</strong> Permanent ID (e.g., UPIS-2027-701)</div>
                    <div><strong>2. email:</strong> Google Workspace email</div>
                    <div><strong>3–4. first_name, last_name:</strong> Student display name</div>
                    <div><strong>5–7. grade / section / adviser:</strong> Grade 7–12 only; adviser email optional</div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Import Scope</label>
                  <select value={csvScope} onChange={(e) => setCsvScope(e.target.value as 'WHOLE_SCHOOL' | 'SPECIFIC_GRADE')} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white">
                    <option value="WHOLE_SCHOOL">Whole School (Grades 7–12)</option>
                    <option value="SPECIFIC_GRADE">Single Grade Level Only</option>
                  </select>
                </div>
                {csvScope === 'SPECIFIC_GRADE' && (
                  <div>
                    <label className="block font-semibold mb-1">Target Grade Level</label>
                    <select value={csvTargetGrade} onChange={(e) => setCsvTargetGrade(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white">
                      {[7, 8, 9, 10, 11, 12].map((g) => (
                        <option key={g} value={g}>Grade {g}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block font-semibold mb-1">Target School Year</label>
                  <input type="text" value={csvYear} onChange={(e) => setCsvYear(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200" />
                </div>
              </div>

              {/* Input Mode Toggle: Friendly Table vs Raw Text */}
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCsvMode('BUILDER')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      csvMode === 'BUILDER' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" /> Interactive Student Table
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCsvText(rowsToCSV(builderRows));
                      setCsvMode('RAW');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      csvMode === 'RAW' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Raw CSV / Paste Text
                  </button>
                </div>
                {csvMode === 'BUILDER' && (
                  <button
                    type="button"
                    onClick={handleAddBuilderRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Student Row
                  </button>
                )}
              </div>

              {csvMode === 'BUILDER' ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-2 text-left">Student ID #</th>
                        <th className="px-2.5 py-2 text-left">Google Email</th>
                        <th className="px-2.5 py-2 text-left">First Name</th>
                        <th className="px-2.5 py-2 text-left">Last Name</th>
                        <th className="px-2.5 py-2 text-left">Grade</th>
                        <th className="px-2.5 py-2 text-left">Section</th>
                        <th className="px-2.5 py-2 text-left">Adviser Email</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {builderRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/70">
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              value={row.student_id_number}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, student_id_number: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="UPIS-2027-701"
                              className="w-28 px-2 py-1.5 rounded border border-slate-200 font-mono text-[11px]"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="email"
                              value={row.email}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, email: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="student@gmail.com"
                              className="w-40 px-2 py-1.5 rounded border border-slate-200"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              value={row.first_name}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, first_name: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="First"
                              className="w-24 px-2 py-1.5 rounded border border-slate-200"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              value={row.last_name}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, last_name: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="Last"
                              className="w-24 px-2 py-1.5 rounded border border-slate-200"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={row.grade_level}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, grade_level: Number(e.target.value) };
                                updateBuilderRows(next);
                              }}
                              className="px-2 py-1.5 rounded border border-slate-200 bg-white"
                            >
                              {[7, 8, 9, 10, 11, 12].map((g) => (
                                <option key={g} value={g}>G{g}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              value={row.section_name}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, section_name: e.target.value };
                                updateBuilderRows(next);
                              }}
                              placeholder="Sapphire"
                              className="w-24 px-2 py-1.5 rounded border border-slate-200"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <select
                              value={row.adviser_email}
                              onChange={(e) => {
                                const next = [...builderRows];
                                next[idx] = { ...row, adviser_email: e.target.value };
                                updateBuilderRows(next);
                              }}
                              className="w-40 px-2 py-1.5 rounded border border-slate-200 bg-white"
                            >
                              <option value="">(Keep Existing / None)</option>
                              {teachersList.map((t) => (
                                <option key={t.id} value={t.email}>{t.first_name} {t.last_name}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => updateBuilderRows(builderRows.filter((_, i) => i !== idx))}
                              disabled={builderRows.length === 1}
                              className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={7}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="w-full font-mono text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setBuilderRows(parseRawCSVToBuilder(csvText));
                      setCsvMode('BUILDER');
                    }}
                    className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    &larr; Load raw CSV lines back into Interactive Student Table
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handlePreviewCSV()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-indigo-900 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Preview CSV Merge Diff
                </button>
                {csvPreview && (csvPreview.errors || []).length === 0 && (
                  <button
                    type="button"
                    onClick={() => void handleCommitCSV()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirm &amp; Commit Import
                  </button>
                )}
              </div>

              {csvPreview && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs animate-fade-slide">
                  {(csvPreview.errors || []).length > 0 && (
                    <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-lg space-y-1">
                      <div className="font-bold">Validation Issues Found:</div>
                      {(csvPreview.errors || []).map((e, i) => <div key={i}>• {e}</div>)}
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 p-2.5 rounded-lg">
                      New (Pending Consent): <strong className="tabular-nums">{(csvPreview.new_students || []).length}</strong>
                    </div>
                    <div className="bg-indigo-50 border border-indigo-200 text-indigo-900 p-2.5 rounded-lg">
                      Promoted / Updated: <strong className="tabular-nums">{(csvPreview.promoted_or_updated || []).length}</strong>
                    </div>
                    <div className="bg-white border border-slate-200 p-2.5 rounded-lg">
                      Unchanged: <strong className="tabular-nums">{(csvPreview.unchanged || []).length}</strong>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 text-amber-900 p-2.5 rounded-lg">
                      Missing in Scope: <strong className="tabular-nums">{(csvPreview.missing_from_csv || []).length}</strong>
                    </div>
                  </div>
                  {(csvPreview.missing_from_csv || []).length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-bold text-slate-800">Select Missing Students in Scope to Archive (Transferred):</div>
                      {(csvPreview.missing_from_csv || []).map((m) => (
                        <label key={m.student_id} className="flex items-center gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={archiveIds.includes(m.student_id)}
                            onChange={(e) =>
                              setArchiveIds((p) => (e.target.checked ? [...p, m.student_id] : p.filter((x) => x !== m.student_id)))
                            }
                          />
                          <span>{m.name} ({m.student_id_number} · G{m.grade_level} {m.section_name})</span>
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
      {tab === 'SETTINGS' && (
        <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6 shadow-sm animate-fade-slide">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Settings className="w-4 h-4 text-indigo-600" />
                Live Campus Branding, Risk Thresholds, Feature Flags &amp; Retention Rules
              </h2>
              <p className="text-xs text-slate-500">All updates apply dynamically across portals immediately upon saving.</p>
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
              Save All Settings
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {settingsRows.map((s) => (
              <div key={s.key} className="rounded-xl border border-slate-200 p-3 space-y-1 bg-slate-50/60">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 font-mono">{s.key}</label>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">{s.category}</span>
                </div>
                <input
                  type="text"
                  value={settingsEdits[s.key] ?? ''}
                  onChange={(e) => setSettingsEdits((p) => ({ ...p, [s.key]: e.target.value }))}
                  className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
            ))}
          </div>
        </form>
      )}

      {/* CURATED LIBRARIES */}
      {tab === 'LIBRARIES' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fade-slide">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Bible Verse Library ({verses.length} Items)</h2>
            <form onSubmit={handleAddVerse} className="space-y-2 border-b border-slate-100 pb-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select value={vCat} onChange={(e) => setVCat(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-200 bg-white">
                  {['ANXIETY', 'SADNESS', 'ANGER', 'LONELINESS', 'HOPELESSNESS', 'GENERAL'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="text" required value={vRef} onChange={(e) => setVRef(e.target.value)} placeholder="Reference (e.g., Psalm 46:1)" className="px-2.5 py-1.5 rounded border border-slate-200" />
              </div>
              <textarea required rows={2} value={vText} onChange={(e) => setVText(e.target.value)} placeholder="Public-domain WEB Scripture text..." className="w-full px-2.5 py-1.5 rounded border border-slate-200" />
              <button type="submit" className="px-3 py-1.5 rounded bg-slate-900 text-white font-semibold cursor-pointer">Add Verse</button>
            </form>
            <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
              {verses.map((v) => (
                <div key={v.id} className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 flex justify-between gap-2">
                  <div>
                    <span className="font-bold text-indigo-700 mr-1.5">[{v.emotion_category}]</span>
                    <strong>{v.reference}:</strong> {v.verse_text}
                  </div>
                  <button type="button" onClick={() => void api.admin.deleteVerse(v.id).then(() => loadTab('LIBRARIES'))} className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Word of the Day Quote Library ({quotes.length} Items)</h2>
            <form onSubmit={handleAddQuote} className="space-y-2 border-b border-slate-100 pb-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select value={qCat} onChange={(e) => setQCat(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-200 bg-white">
                  {['ANXIETY', 'SADNESS', 'ANGER', 'LONELINESS', 'HOPELESSNESS', 'GENERAL'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="text" required value={qAttr} onChange={(e) => setQAttr(e.target.value)} placeholder="Attribution" className="px-2.5 py-1.5 rounded border border-slate-200" />
              </div>
              <textarea required rows={2} value={qText} onChange={(e) => setQText(e.target.value)} placeholder="Attributed inspiring quote..." className="w-full px-2.5 py-1.5 rounded border border-slate-200" />
              <button type="submit" className="px-3 py-1.5 rounded bg-slate-900 text-white font-semibold cursor-pointer">Add Quote</button>
            </form>
            <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
              {quotes.map((q) => (
                <div key={q.id} className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 flex justify-between gap-2">
                  <div>
                    <span className="font-bold text-emerald-700 mr-1.5">[{q.emotion_category}]</span>
                    &ldquo;{q.quote_text}&rdquo; — <strong>{q.attribution}</strong>
                  </div>
                  <button type="button" onClick={() => void api.admin.deleteQuote(q.id).then(() => loadTab('LIBRARIES'))} className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RETENTION & DISPOSAL */}
      {tab === 'RETENTION' && retPreview && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm animate-fade-slide">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Data Retention &amp; Disposal Console (RA 10173 / PMP 6.13)</h2>
              <p className="text-xs text-slate-500">
                Deletes expired ephemeral wellness logs &amp; scrubs narrative text PII from expired closed concerns. Open Counseling Cases remain strictly protected.
              </p>
            </div>
            <button type="button" onClick={() => void loadTab('RETENTION')} className="p-2 rounded-lg border border-slate-200 cursor-pointer">
              <RefreshCw className="w-4 h-4 text-slate-500" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50">
              <div className="text-slate-500 font-semibold">Expired Absences</div>
              <div className="text-xl font-bold tabular-nums mt-1">{retPreview.eligible_counts.absences}</div>
              <div className="text-[10px] text-slate-400">&lt; {retPreview.cutoffs.mood_absence}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50">
              <div className="text-slate-500 font-semibold">Expired Moods</div>
              <div className="text-xl font-bold tabular-nums mt-1">{retPreview.eligible_counts.moods}</div>
              <div className="text-[10px] text-slate-400">&lt; {retPreview.cutoffs.mood_absence}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50">
              <div className="text-slate-500 font-semibold">Expired Vents</div>
              <div className="text-xl font-bold tabular-nums mt-1">{retPreview.eligible_counts.vents}</div>
              <div className="text-[10px] text-slate-400">&lt; {retPreview.cutoffs.vent_kudos}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50">
              <div className="text-slate-500 font-semibold">Expired Concerns</div>
              <div className="text-xl font-bold tabular-nums mt-1">{retPreview.eligible_counts.closed_concerns}</div>
              <div className="text-[10px] text-slate-400">&lt; {retPreview.cutoffs.concerns}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 p-3.5 bg-emerald-50 text-emerald-900">
              <div className="font-bold">Protected Open Cases</div>
              <div className="text-xl font-bold tabular-nums mt-1">{retPreview.eligible_counts.open_cases_protected}</div>
              <div className="text-[10px]">Excluded from purge</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleExecuteRetention()}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
          >
            Execute Scheduled Retention Disposal (Confirmed)
          </button>
        </div>
      )}

      {/* SECURITY AUDIT LOG (Spacious & Polished) */}
      {tab === 'AUDIT' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm animate-fade-slide">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Technical Security &amp; Provisioning Audit Trail</h2>
              <p className="text-xs text-slate-500">
                Authentication, MFA events, RBAC updates, consent changes, CSV imports, and retention disposals.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter by actor, action, metadata..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-56"
                />
              </div>
              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
              >
                <option value="ALL">All Actions ({auditLogs.length})</option>
                {uniqueAuditActions.map((act) => (
                  <option key={act} value={act}>{act}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadTab('AUDIT')}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                title="Refresh Security Logs"
              >
                <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[560px] rounded-xl border border-slate-200">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Timestamp</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Actor</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Role</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Action</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Target</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px]">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAuditLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-indigo-50/25 transition-colors">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">{l.actor_email}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${roleBadgeClass[l.actor_role] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {l.actor_role}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                        {l.action_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{l.target_resource}</td>
                    <td className="px-4 py-3">
                      <code className="inline-block max-w-lg break-all font-mono text-[11px] text-slate-600 bg-slate-100/80 px-2.5 py-1 rounded-md">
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
