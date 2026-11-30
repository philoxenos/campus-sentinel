import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Database,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  ClassGroup,
  ConsentRecord,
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
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type Tab = 'USERS' | 'CONSENTS' | 'CLASSES_CSV' | 'SETTINGS' | 'LIBRARIES' | 'RETENTION' | 'AUDIT';

export function AdminPortal({ user, onSuccess, onError }: AdminPortalProps) {
  const { refreshSettings } = useSettings();
  const [tab, setTab] = useState<Tab>('USERS');

  // Users & RBAC
  const [users, setUsers] = useState<User[]>([]);
  const [superAdminEmail, setSuperAdminEmail] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newFirst, setNewFirst] = useState('');
  const [newLast, setNewLast] = useState('');
  const [newRole, setNewRole] = useState<Role>('TEACHER');
  const [newGLC, setNewGLC] = useState(false);
  const [newGLCGrade, setNewGLCGrade] = useState<string>('9');
  const [newSWC, setNewSWC] = useState(false);
  const [newSWCGrade, setNewSWCGrade] = useState<string>('9');
  const [newGStart, setNewGStart] = useState('7');
  const [newGEnd, setNewGEnd] = useState('8');

  // Consents
  const [consents, setConsents] = useState<StudentProfile[]>([]);
  const [consentDrafts, setConsentDrafts] = useState<Record<number, { status: string; given_by: string; relationship: string }>>({});

  // Classes & CSV Import
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [newClassGrade, setNewClassGrade] = useState(7);
  const [newClassSec, setNewClassSec] = useState('');
  const [newClassAdviserId, setNewClassAdviserId] = useState('');

  const [csvScope, setCsvScope] = useState<'WHOLE_SCHOOL' | 'SPECIFIC_GRADE'>('WHOLE_SCHOOL');
  const [csvTargetGrade, setCsvTargetGrade] = useState(7);
  const [csvYear, setCsvYear] = useState('2026-2027');
  const [csvText, setCsvText] = useState(
    'student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email\nUPIS-2027-701,student.new7@sentinel.edu,Marco,Reyes,7,Sapphire,adviser.cruz@sentinel.edu'
  );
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

  const loadTab = useCallback(async (active: Tab) => {
    try {
      if (active === 'USERS') {
        const res = await api.admin.getUsers();
        setUsers(res.users || []);
        setSuperAdminEmail(res.super_admin_email || '');
      } else if (active === 'CONSENTS') {
        const res = await api.admin.getConsents();
        const list = res.students || [];
        setConsents(list);
        const init: Record<number, { status: string; given_by: string; relationship: string }> = {};
        for (const s of list) {
          const rec: ConsentRecord | undefined = s.user?.consent_record;
          init[s.user_id] = {
            status: rec?.status || 'PENDING',
            given_by: rec?.given_by || '',
            relationship: rec?.relationship || 'Parent/Guardian',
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
      onError(err instanceof Error ? err.message : 'Failed loading Admin view.');
    }
  }, [onError]);

  useEffect(() => {
    void loadTab(tab);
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
      });
      setNewEmail('');
      setNewFirst('');
      setNewLast('');
      onSuccess('Institutional account provisioned.');
      await loadTab('USERS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed creating user.');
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
      const res = await api.admin.updateConsent(studentId, draft);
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

  const handlePreviewCSV = async () => {
    try {
      const res = await api.admin.previewCSVImport({
        scope: csvScope,
        target_grade: csvScope === 'SPECIFIC_GRADE' ? csvTargetGrade : 0,
        csv_content: csvText,
      });
      setCsvPreview(res);
      setArchiveIds([]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed parsing CSV.');
    }
  };

  const handleCommitCSV = async () => {
    try {
      const res = await api.admin.commitCSVImport({
        scope: csvScope,
        target_grade: csvScope === 'SPECIFIC_GRADE' ? csvTargetGrade : 0,
        academic_year: csvYear,
        csv_content: csvText,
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
      if (typeof ev.target?.result === 'string') setCsvText(ev.target.result);
    };
    reader.readAsText(file);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Strict Least Privilege Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-bold text-slate-900">System Administration &amp; Governance</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
              <Lock className="w-3 h-3" /> Zero Clinical Data Access (Option A)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            RBAC · RA 10173 Parent Consents · Yearly CSV Rollover · Risk Rules &amp; Branding · Retention &amp; Technical Audit
          </p>
        </div>

        <nav className="flex flex-wrap gap-1.5">
          {[
            { id: 'USERS' as Tab, label: 'Users & Role Flags', icon: Users },
            { id: 'CONSENTS' as Tab, label: 'Consent Registry', icon: ShieldCheck },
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
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  tab === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateUser} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit shadow-xs">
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

            <button type="submit" className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer">
              Provision Account
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Registered Directory ({users.length})</h2>
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 text-left">User</th>
                  <th className="py-2 text-left">Role / Scope</th>
                  <th className="py-2 text-left">Teacher Escalation Flags</th>
                  <th className="py-2 text-left">Status / MFA</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSuper = u.email.toLowerCase() === superAdminEmail.toLowerCase();
                  return (
                    <tr key={u.id}>
                      <td className="py-2">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          {u.first_name} {u.last_name}
                          {isSuper && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">SUPER_ADMIN</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-2">
                        <span className="font-bold text-slate-800">{u.role}</span>
                        {u.role === 'COUNSELOR' && u.assigned_grade_start && (
                          <div className="text-[10px] text-indigo-700">Grades {u.assigned_grade_start}–{u.assigned_grade_end}</div>
                        )}
                      </td>
                      <td className="py-2">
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
                      <td className="py-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {u.is_active ? 'Active' : 'Inactive'}
                        </span>
                        {u.totp_enabled && <span className="ml-1 text-[10px] font-semibold text-indigo-700">2FA✓</span>}
                      </td>
                      <td className="py-2 text-right space-x-1">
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
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900">RA 10173 Parental Consent &amp; Student Assent Registry</h2>
            <p className="text-xs text-slate-500">
              Setting Parental Consent to <strong>GIVEN</strong> automatically activates newly imported Grade 7–12 student accounts. Setting <strong>WITHDRAWN</strong> suspends access immediately.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 text-left">Student</th>
                  <th className="py-2 text-left">Class</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-left">Signatory Guardian Name</th>
                  <th className="py-2 text-left">Relationship</th>
                  <th className="py-2 text-center">Assent</th>
                  <th className="py-2 text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {consents.map((sp) => {
                  const d = consentDrafts[sp.user_id] || { status: 'PENDING', given_by: '', relationship: 'Parent/Guardian' };
                  return (
                    <tr key={sp.id}>
                      <td className="py-2">
                        <div className="font-bold text-slate-900">{sp.user?.first_name} {sp.user?.last_name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{sp.student_id_number}</div>
                      </td>
                      <td className="py-2">G{sp.class?.grade_level} {sp.class?.section_name}</td>
                      <td className="py-2">
                        <select
                          value={d.status}
                          onChange={(e) => setConsentDrafts((p) => ({ ...p, [sp.user_id]: { ...d, status: e.target.value } }))}
                          className="px-2 py-1 rounded border border-slate-200 bg-white font-semibold"
                        >
                          <option value="PENDING">PENDING</option>
                          <option value="GIVEN">GIVEN</option>
                          <option value="WITHDRAWN">WITHDRAWN</option>
                        </select>
                      </td>
                      <td className="py-2">
                        <input
                          type="text"
                          value={d.given_by}
                          onChange={(e) => setConsentDrafts((p) => ({ ...p, [sp.user_id]: { ...d, given_by: e.target.value } }))}
                          placeholder="Parent/Guardian Name"
                          className="px-2 py-1 rounded border border-slate-200 w-44"
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="text"
                          value={d.relationship}
                          onChange={(e) => setConsentDrafts((p) => ({ ...p, [sp.user_id]: { ...d, relationship: e.target.value } }))}
                          className="px-2 py-1 rounded border border-slate-200 w-32"
                        />
                      </td>
                      <td className="py-2 text-center font-semibold">
                        {sp.user?.consent_record?.student_assent ? '✓' : 'Pending'}
                      </td>
                      <td className="py-2 text-right">
                        <button type="button" onClick={() => void handleSaveConsent(sp.user_id)} className="px-3 py-1 rounded bg-slate-900 text-white font-semibold cursor-pointer">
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
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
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
                  {users.filter((u) => u.role === 'TEACHER').map((t) => (
                    <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
                  ))}
                </select>
                <button type="submit" className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">Add Section</button>
              </form>

              <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
                {classes.map((c) => (
                  <div key={c.id} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex justify-between">
                    <span className="font-bold">Grade {c.grade_level} · {c.section_name}</span>
                    <span className="text-slate-600">{c.adviser ? `${c.adviser.first_name} ${c.adviser.last_name}` : 'Unassigned'}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => void handleGraduateG12()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4" /> Graduate Active Grade 12 Cohort
                </button>
              </div>
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Yearly Class List CSV Merge Tool (PMP 6.12)</h2>
                  <p className="text-xs text-slate-500">
                    Merges by <code className="font-mono">student_id_number</code>, logs <code className="font-mono">CASE_HANDOFF</code> across grade pairs, and starts new enrollees with PENDING consent.
                  </p>
                </div>
                <label className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer">
                  Upload CSV File
                  <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>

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

              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full font-mono text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />

              <div className="flex gap-2">
                <button type="button" onClick={() => void handlePreviewCSV()} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer">
                  Preview CSV Merge Diff
                </button>
                {csvPreview && csvPreview.errors.length === 0 && (
                  <button type="button" onClick={() => void handleCommitCSV()} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                    Confirm &amp; Commit Import
                  </button>
                )}
              </div>

              {csvPreview && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
                  {csvPreview.errors.length > 0 && (
                    <div className="bg-rose-50 border border-rose-200 text-rose-800 p-2.5 rounded">
                      {csvPreview.errors.map((e, i) => <div key={i}>{e}</div>)}
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-white p-2.5 rounded border">New (Pending Consent): <strong>{csvPreview.new_students?.length || 0}</strong></div>
                    <div className="bg-white p-2.5 rounded border">Promoted / Updated: <strong>{csvPreview.promoted_or_updated?.length || 0}</strong></div>
                    <div className="bg-white p-2.5 rounded border">Unchanged: <strong>{csvPreview.unchanged?.length || 0}</strong></div>
                    <div className="bg-white p-2.5 rounded border">Missing in Scope: <strong>{csvPreview.missing_from_csv?.length || 0}</strong></div>
                  </div>
                  {(csvPreview.missing_from_csv || []).length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-bold text-slate-800">Select Missing Students in Scope to Archive (Transferred):</div>
                      {csvPreview.missing_from_csv.map((m) => (
                        <label key={m.student_id} className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded border cursor-pointer">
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
        <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6 shadow-xs">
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
              <div key={s.key} className="rounded-xl border border-slate-200 p-3 space-y-1 bg-slate-50/50">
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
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

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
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
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xs">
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

      {/* SECURITY AUDIT LOG */}
      {tab === 'AUDIT' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Technical Security &amp; Provisioning Audit Trail</h2>
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 text-left">Timestamp</th>
                  <th className="py-2 text-left">Actor</th>
                  <th className="py-2 text-left">Role</th>
                  <th className="py-2 text-left">Action</th>
                  <th className="py-2 text-left">Target</th>
                  <th className="py-2 text-left">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 font-mono text-[11px] text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="py-2 font-medium text-slate-800">{l.actor_email}</td>
                    <td className="py-2 font-bold">{l.actor_role}</td>
                    <td className="py-2 font-bold text-indigo-700">{l.action_type}</td>
                    <td className="py-2">{l.target_resource}</td>
                    <td className="py-2 font-mono text-[11px] text-slate-500">{l.metadata}</td>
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
