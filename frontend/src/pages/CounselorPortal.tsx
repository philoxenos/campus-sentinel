import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BriefcaseMedical,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileClock,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  ClinicalAuditLog,
  ConcernReport,
  CounselingCase,
  CounselorStudentSummary,
  DirectoryStudent,
  FormalIncident,
  ModuleKey,
  RiskEvaluation,
  ServiceAlert,
  User,
  VentThread,
} from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';
import { hasModuleAccess } from '../config/modules';
import { StudentDirectoryPicker } from '../components/StudentDirectoryPicker';

interface CounselorPortalProps {
  user: User;
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type CounselorView = 'DASHBOARD' | 'VENT' | 'CONCERNS' | 'CASES' | 'INCIDENTS' | 'AUDIT';

const MODULE_VIEW_MAP: Partial<Record<ModuleKey, CounselorView>> = {
  counselor_dashboard: 'DASHBOARD',
  counselor_vent: 'VENT',
  counselor_concerns: 'CONCERNS',
  counselor_cases: 'CASES',
  counselor_incidents: 'INCIDENTS',
  counselor_audit: 'AUDIT',
};

const TIER_CARD_STYLE: Record<string, string> = {
  LOW: 'bg-[var(--up-green-soft)] border-[var(--up-green-border)] text-[var(--up-green)]',
  MEDIUM: 'bg-[var(--up-gold-soft)] border-[var(--up-gold)] text-[var(--up-gold-ink)]',
  HIGH: 'bg-orange-50 border-orange-300 text-orange-900',
  CRITICAL: 'bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)] text-[var(--up-maroon)]',
};

const TIER_BADGE_STYLE: Record<string, string> = {
  LOW: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
  MEDIUM: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  HIGH: 'bg-orange-50 text-orange-900 border-orange-300',
  CRITICAL: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
};

const STAGE_BADGE_STYLE: Record<string, string> = {
  INTAKE: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  ACTIVE_COUNSELING:
    'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
  SWC_REFERRED: 'bg-orange-50 text-orange-900 border-orange-300',
  MONITORING: 'bg-sky-50 text-sky-900 border-sky-300',
  CLOSED: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
};

export function CounselorPortal({
  user,
  activeModule = 'counselor_dashboard',
  onSuccess,
  onError,
}: CounselorPortalProps) {
  const { settings } = useSettings();
  const schoolShort = settings.school_short_name || 'Campus';
  const academicYear = settings.academic_year || '2026-2027';

  const activeView: CounselorView = MODULE_VIEW_MAP[activeModule] || 'DASHBOARD';
  const canInspect360 = hasModuleAccess(user, 'counselor_dashboard');

  const [students, setStudents] = useState<CounselorStudentSummary[]>([]);
  const [stats, setStats] = useState<{
    total_students: number;
    tier_counts: Record<string, number>;
    pending_vent_flags: number;
    open_concerns: number;
    open_incidents: number;
  } | null>(null);
  const [alerts, setAlerts] = useState<ServiceAlert[]>([]);
  const [tierFilter, setTierFilter] = useState<string>('ALL');
  const [searchQ, setSearchQ] = useState('');

  // 360 Student Modal state
  const [profileModal, setProfileModal] = useState<{
    student: User;
    risk_evaluation: RiskEvaluation;
    absences: Array<{
      id: number;
      absence_date: string;
      reason: string;
      is_excused: boolean;
      flagged: boolean;
      reviewed_at?: string;
    }>;
    teacher_moods: Array<{
      id: number;
      check_date: string;
      mood_selected: string;
      notes: string;
      flagged: boolean;
    }>;
    student_moods: Array<{ id: number; check_date: string; score: number; note: string }>;
    observations: Array<{
      id: number;
      observation_date: string;
      category: string;
      severity: string;
      details: string;
    }>;
    vent_entries: Array<{
      id: number;
      content: string;
      source: string;
      flagged: boolean;
      created_at: string;
    }>;
    cases: CounselingCase[];
    formal_incidents: FormalIncident[];
  } | null>(null);

  // Vent Inbox
  const [threads, setThreads] = useState<VentThread[]>([]);
  const [replyTextMap, setReplyTextMap] = useState<Record<number, string>>({});

  // Concerns Triage & External Intake
  const [concerns, setConcerns] = useState<ConcernReport[]>([]);
  const [teachers, setTeachers] = useState<User[]>([]);
  const [concEditMap, setConcEditMap] = useState<
    Record<number, { status: string; gc_notes: string; teacher_id: string; disclose: boolean }>
  >({});
  const [extStudent, setExtStudent] = useState<DirectoryStudent | null>(null);
  const [extName, setExtName] = useState('');
  const [extRel, setExtRel] = useState('Parent/Guardian');
  const [extContact, setExtContact] = useState('');
  const [extCat, setExtCat] = useState('WELFARE');
  const [extDetails, setExtDetails] = useState('');

  // Counseling Cases & Edit modal
  const [cases, setCases] = useState<CounselingCase[]>([]);
  const [caseStudent, setCaseStudent] = useState<DirectoryStudent | null>(null);
  const [caseTitle, setCaseTitle] = useState('');
  const [caseStage, setCaseStage] = useState('INTAKE');
  const [caseNotes, setCaseNotes] = useState('');
  const [caseParentNotified, setCaseParentNotified] = useState(false);

  const [editingCase, setEditingCase] = useState<CounselingCase | null>(null);
  const [encMode, setEncMode] = useState('IN_PERSON');
  const [encNotes, setEncNotes] = useState('');

  // Formal Incidents (read-only) & Clinical Audit
  const [incidents, setIncidents] = useState<FormalIncident[]>([]);
  const [auditLogs, setAuditLogs] = useState<ClinicalAuditLog[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // In-flight action guards
  const [resolvingFlags, setResolvingFlags] = useState(false);
  const [reviewingEntryIds, setReviewingEntryIds] = useState<Record<number, boolean>>({});
  const [replyingThreadIds, setReplyingThreadIds] = useState<Record<number, boolean>>({});
  const [submittingExtConcern, setSubmittingExtConcern] = useState(false);
  const [savingConcernIds, setSavingConcernIds] = useState<Record<number, boolean>>({});
  const [creatingCase, setCreatingCase] = useState(false);
  const [savingCaseEdit, setSavingCaseEdit] = useState(false);
  const [addingEncounter, setAddingEncounter] = useState(false);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadView = useCallback(async (view: CounselorView, quiet = false) => {
    if (quiet) setRefreshing(true);
    try {
      if (view === 'DASHBOARD') {
        const res = await api.counselor.getDashboard();
        setStudents(res.students || []);
        setStats(res.stats);
        setAlerts(res.alerts || []);
      } else if (view === 'VENT') {
        const res = await api.counselor.getVentInbox();
        setThreads(res.threads || []);
      } else if (view === 'CONCERNS') {
        const res = await api.counselor.getConcerns();
        const list = res.concerns || [];
        setConcerns(list);
        setTeachers(res.teachers || []);
        const initMap: Record<
          number,
          { status: string; gc_notes: string; teacher_id: string; disclose: boolean }
        > = {};
        for (const r of list) {
          initMap[r.id] = {
            status: r.status,
            gc_notes: r.gc_notes || '',
            teacher_id: r.escalated_teacher_id ? String(r.escalated_teacher_id) : '',
            disclose: Boolean(r.disclose_reporter_identity),
          };
        }
        setConcEditMap(initMap);
      } else if (view === 'CASES') {
        const res = await api.counselor.getCases();
        setCases(res.cases || []);
      } else if (view === 'INCIDENTS') {
        const res = await api.counselor.getFormalIncidents();
        setIncidents(res.incidents || []);
      } else if (view === 'AUDIT') {
        const res = await api.counselor.getAuditLogs();
        setAuditLogs(res.logs || []);
      }
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Failed loading counselor data.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadView(activeView, false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeView, loadView]);

  useEffect(() => {
    if (!profileModal && !editingCase) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileModal(null);
        setEditingCase(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [profileModal, editingCase]);

  const open360Profile = async (studentId: number) => {
    try {
      const res = await api.counselor.getStudentProfile(studentId);
      setProfileModal(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed loading 360 student profile.');
    }
  };

  const handleResolveFlags = async (studentId: number) => {
    if (resolvingFlags) return;
    setResolvingFlags(true);
    try {
      const res = await api.counselor.resolveFlags(studentId);
      onSuccess(`Student flags reviewed (Updated Tier: ${res.risk_evaluation.risk_level}).`);
      await open360Profile(studentId);
      if (activeView === 'DASHBOARD') {
        await loadView('DASHBOARD', true);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed resolving flags.');
    } finally {
      setResolvingFlags(false);
    }
  };

  const handleReviewVentEntry = async (entryId: number) => {
    if (reviewingEntryIds[entryId]) return;
    setReviewingEntryIds((p) => ({ ...p, [entryId]: true }));
    try {
      await api.counselor.reviewVentEntry(entryId);
      onSuccess('Vent entry marked as reviewed.');
      await loadView('VENT', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed marking vent entry.');
    } finally {
      setReviewingEntryIds((p) => {
        const next = { ...p };
        delete next[entryId];
        return next;
      });
    }
  };

  const handleReplyVent = async (threadId: number) => {
    const content = replyTextMap[threadId]?.trim();
    if (!content || replyingThreadIds[threadId]) return;
    setReplyingThreadIds((p) => ({ ...p, [threadId]: true }));
    try {
      await api.counselor.replyVentThread(threadId, content);
      setReplyTextMap((p) => ({ ...p, [threadId]: '' }));
      onSuccess('Confidential counselor reply sent.');
      await loadView('VENT', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed sending reply.');
    } finally {
      setReplyingThreadIds((p) => {
        const next = { ...p };
        delete next[threadId];
        return next;
      });
    }
  };

  const handleExternalConcern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingExtConcern || !extName.trim() || !extDetails.trim()) return;
    setSubmittingExtConcern(true);
    try {
      await api.counselor.createExternalConcern({
        subject_student_id: extStudent?.id,
        subject_student_name: extStudent ? undefined : 'Pending Assignment',
        external_reporter_name: extName.trim(),
        external_reporter_relationship: extRel.trim(),
        external_contact: extContact.trim(),
        category: extCat,
        observation_details: extDetails.trim(),
      });
      setExtStudent(null);
      setExtName('');
      setExtContact('');
      setExtDetails('');
      onSuccess('External intake concern logged cleanly.');
      await loadView('CONCERNS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving external concern.');
    } finally {
      setSubmittingExtConcern(false);
    }
  };

  const updateConcernDraft = (
    rpt: ConcernReport,
    patch: Partial<{ status: string; gc_notes: string; teacher_id: string; disclose: boolean }>
  ) => {
    setConcEditMap((p) => {
      const current = p[rpt.id] || {
        status: rpt.status,
        gc_notes: rpt.gc_notes || '',
        teacher_id: rpt.escalated_teacher_id ? String(rpt.escalated_teacher_id) : '',
        disclose: Boolean(rpt.disclose_reporter_identity),
      };
      return {
        ...p,
        [rpt.id]: { ...current, ...patch },
      };
    });
  };

  const handleSaveConcernTriage = async (id: number, escalate: boolean) => {
    const draft = concEditMap[id];
    if (!draft || savingConcernIds[id]) return;
    if (escalate && !draft.teacher_id) {
      onError('Select an Advisory Teacher before escalating.');
      return;
    }
    setSavingConcernIds((p) => ({ ...p, [id]: true }));
    try {
      await api.counselor.updateConcern(id, {
        status: escalate ? 'ESCALATED' : draft.status,
        gc_notes: draft.gc_notes,
        escalated_to_teacher: escalate,
        escalated_teacher_id: draft.teacher_id ? Number(draft.teacher_id) : null,
        disclose_reporter_identity: draft.disclose,
      });
      onSuccess(escalate ? 'Concern escalated to Advisory Teacher.' : 'Concern triage updated.');
      await loadView('CONCERNS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed updating concern.');
    } finally {
      setSavingConcernIds((p) => {
        const next = { ...p };
        delete next[id];
        return next;
      });
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingCase) return;
    if (!caseStudent || !caseTitle.trim() || !caseNotes.trim()) {
      onError('Select student and complete case title and confidential notes.');
      return;
    }
    setCreatingCase(true);
    try {
      await api.counselor.createCase({
        student_id: caseStudent.id,
        case_title: caseTitle.trim(),
        stage: caseStage,
        confidential_notes: caseNotes.trim(),
        parent_notified: caseParentNotified,
      });
      setCaseStudent(null);
      setCaseTitle('');
      setCaseNotes('');
      onSuccess('Counseling case created.');
      await loadView('CASES', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed creating case.');
    } finally {
      setCreatingCase(false);
    }
  };

  const handleSaveCaseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCase || savingCaseEdit) return;
    setSavingCaseEdit(true);
    try {
      const updated = await api.counselor.updateCase(editingCase.id, {
        case_title: editingCase.case_title,
        stage: editingCase.stage,
        confidential_notes: editingCase.confidential_notes,
        parent_notified: editingCase.parent_notified,
        swc_recommendation: editingCase.swc_recommendation,
        principal_action: editingCase.principal_action,
      });
      setEditingCase(updated);
      onSuccess('Counseling case updated cleanly.');
      await loadView('CASES', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed updating case.');
    } finally {
      setSavingCaseEdit(false);
    }
  };

  const handleAddEncounter = async (caseId: number) => {
    if (!encNotes.trim() || addingEncounter) return;
    setAddingEncounter(true);
    try {
      await api.counselor.addCaseEncounter(caseId, {
        mode: encMode,
        notes: encNotes.trim(),
        follow_up_needed: true,
      });
      setEncNotes('');
      onSuccess('Session encounter appended.');
      const res = await api.counselor.getCases();
      const freshCases = res.cases || [];
      setCases(freshCases);
      setEditingCase((prev) =>
        prev && prev.id === caseId
          ? freshCases.find((c) => c.id === caseId) || prev
          : prev
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed adding encounter.');
    } finally {
      setAddingEncounter(false);
    }
  };

  const filteredStudents = students.filter((s) => {
    if (tierFilter !== 'ALL' && s.risk_level !== tierFilter) return false;
    if (searchQ.trim()) {
      const q = searchQ.toLowerCase();
      return (
        `${s.first_name} ${s.last_name}`.toLowerCase().includes(q) ||
        s.student_id_number.toLowerCase().includes(q) ||
        s.section_name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const scopeBadge =
    user.assigned_grade_start && user.assigned_grade_end
      ? `Grades ${user.assigned_grade_start}–${user.assigned_grade_end}`
      : 'Campus Scope';

  const headerMeta: Record<
    CounselorView,
    { title: string; subtitle: string; Icon: typeof Radar }
  > = {
    DASHBOARD: {
      title: 'Risk Radar & 360° Student Profiles',
      subtitle:
        'Decision-support early warning matrix across attendance, mood flags, and confidential reflections.',
      Icon: Radar,
    },
    VENT: {
      title: 'Student Vent Inbox',
      subtitle:
        'Review flagged private vent entries and converted community wall notes, and respond 1-on-1.',
      Icon: MessageSquare,
    },
    CONCERNS: {
      title: 'Concerns Triage & External Intake',
      subtitle:
        'Triage peer, teacher, and external walk-in concerns while safeguarding confidential reporter records.',
      Icon: ClipboardList,
    },
    CASES: {
      title: 'Confidential Counseling Cases',
      subtitle:
        'Open, update, and document ongoing guidance cases and structured session encounters.',
      Icon: BriefcaseMedical,
    },
    INCIDENTS: {
      title: 'Formal Incidents Monitor',
      subtitle:
        'Read-only clinical visibility into formal disciplinary workflows for coordinated student care.',
      Icon: ShieldAlert,
    },
    AUDIT: {
      title: 'Clinical Access Audit Trail',
      subtitle:
        'Immutable record of counselor profile views, flag resolutions, escalations, and case updates.',
      Icon: FileClock,
    },
  };

  const meta = headerMeta[activeView];
  const HeaderIcon = meta.Icon;

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Header Banner */}
      <div className="duo-card overflow-hidden">
        <div className="bg-gradient-to-r from-[var(--up-maroon-soft)] via-white to-[var(--up-gold-soft)] p-6 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--up-maroon)] border-2 border-[var(--up-maroon-lip)] flex items-center justify-center text-white shrink-0 shadow-xs">
              <HeaderIcon className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-[28px] font-extrabold text-[var(--ink)] tracking-tight leading-tight">
                  {meta.title}
                </h1>
                <span className="inline-flex items-center px-3.5 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-2 border-[var(--up-maroon-border)]">
                  {scopeBadge}
                </span>
              </div>
              <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                {meta.subtitle}
              </p>
              <p className="text-base font-bold text-[var(--ink)]">
                {schoolShort} · {academicYear} · Decision-Support Only (Detect &amp; Flag)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadView(activeView, true)}
            disabled={refreshing}
            className="duo-btn duo-btn-outline min-h-[48px] px-5 py-2.5 text-base shrink-0"
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* RISK RADAR & 360° PROFILES */}
      {activeView === 'DASHBOARD' && (
        <div className="space-y-6">
          {stats && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="duo-card p-5 space-y-1.5 border-l-8 border-l-[var(--up-maroon)]">
                <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                  Scoped Students
                </div>
                <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                  {stats.total_students}
                </div>
                <div className="text-sm font-bold text-[var(--ink-muted)]">
                  Open Concerns: {stats.open_concerns} · Vent Flags: {stats.pending_vent_flags}
                </div>
              </div>

              {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((tier) => (
                <div
                  key={tier}
                  className={`duo-card p-5 space-y-1.5 ${TIER_CARD_STYLE[tier]}`}
                >
                  <div className="text-[13px] font-extrabold uppercase tracking-wider">
                    {tier} TIER
                  </div>
                  <div className="text-3xl font-black tabular-nums">
                    {stats.tier_counts?.[tier] ?? 0}
                  </div>
                  <div className="text-sm font-bold opacity-85">Active cohort count</div>
                </div>
              ))}
            </div>
          )}

          <div className="duo-card p-6 sm:p-7 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 flex-wrap">
                {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={tierFilter === t}
                    onClick={() => setTierFilter(t)}
                    className={`duo-btn min-h-[48px] px-4 py-2 text-base font-extrabold ${
                      tierFilter === t ? 'duo-btn-maroon' : 'duo-btn-outline'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="relative w-full lg:w-80">
                <Search className="w-5 h-5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Filter students by name, ID, or section"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Filter by name, ID, or section..."
                  className="w-full min-h-[48px] text-base pl-11 pr-4 py-2.5 rounded-xl border-2 bg-white"
                />
              </div>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                No students match the selected tier or search filter.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border-2 border-[var(--border)]">
                <table className="w-full text-base">
                  <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)]">
                    <tr>
                      <th className="py-4 px-4 text-left">Student</th>
                      <th className="py-4 px-4 text-left">Class</th>
                      <th className="py-4 px-4 text-left">Tier / Score</th>
                      <th className="py-4 px-4 text-center">Absences</th>
                      <th className="py-4 px-4 text-center">Mood Flags</th>
                      <th className="py-4 px-4 text-center">Vent Flags</th>
                      <th className="py-4 px-4 text-right">360° Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-4 px-4">
                          <div className="font-extrabold text-[var(--ink)]">
                            {s.first_name} {s.last_name}
                          </div>
                          <div className="text-sm font-mono font-semibold text-[var(--ink-muted)]">
                            {s.student_id_number}
                          </div>
                        </td>
                        <td className="py-4 px-4 font-semibold text-[var(--ink)] whitespace-nowrap">
                          Grade {s.grade_level} · {s.section_name}
                        </td>
                        <td className="py-4 px-4">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border tabular-nums ${
                              TIER_BADGE_STYLE[s.risk_level] ||
                              'bg-stone-100 text-stone-800 border-stone-300'
                            }`}
                          >
                            {s.risk_level} ({s.total_score})
                          </span>
                        </td>
                        <td className="py-4 px-4 text-center tabular-nums font-extrabold text-[var(--ink)]">
                          {s.unreviewed_absences}
                        </td>
                        <td className="py-4 px-4 text-center tabular-nums font-extrabold text-[var(--ink)]">
                          {s.unreviewed_moods}
                        </td>
                        <td className="py-4 px-4 text-center tabular-nums font-extrabold text-[var(--ink)]">
                          {s.flagged_vents}
                        </td>
                        <td className="py-4 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void open360Profile(s.id)}
                            className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base font-extrabold"
                          >
                            <Eye className="w-5 h-5 text-[var(--up-maroon)]" />
                            <span>Inspect 360°</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {alerts.length > 0 && (
            <div className="duo-card p-6 sm:p-7 space-y-4">
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <Mail className="w-6 h-6 text-[var(--up-maroon)] shrink-0" />
                <span>Recent Early Warning Alert Dispatches</span>
              </h2>
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {alerts.slice(0, 8).map((a, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-base"
                  >
                    <div>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border border-[var(--up-maroon-border)] mr-2">
                        {a.risk_level}
                      </span>
                      <span className="font-bold text-[var(--ink)]">
                        {a.student_name} ({a.student_id})
                      </span>{' '}
                      <span className="text-[var(--ink-muted)]">&rarr; {a.recipient_email}</span>
                    </div>
                    <span className="font-mono text-sm font-bold text-[var(--ink-muted)]">
                      Mode: {a.delivery_mode}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STUDENT VENT INBOX */}
      {activeView === 'VENT' && (
        <div className="space-y-5">
          {threads.length === 0 ? (
            <div className="duo-card p-10 text-center text-[17px] font-semibold text-[var(--ink-muted)]">
              No Vent Space threads in your assigned grade range yet.
            </div>
          ) : (
            threads.map((th) => (
              <div key={th.id} className="duo-card p-6 sm:p-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-[var(--border)]">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-xl font-extrabold text-[var(--ink)]">
                      {th.student
                        ? `${th.student.first_name} ${th.student.last_name}`
                        : `Student #${th.student_id}`}
                    </h2>
                    <span className="px-3 py-1 rounded-full bg-[var(--canvas)] border border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)]">
                      Comfort: {th.comfort_preference}
                    </span>
                    <span className="px-3 py-1 rounded-full bg-[var(--up-green-soft)] border border-[var(--up-green-border)] text-[13px] font-extrabold text-[var(--up-green)]">
                      {th.status}
                    </span>
                  </div>

                  {canInspect360 && (
                    <button
                      type="button"
                      onClick={() => void open360Profile(th.student_id)}
                      className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base font-extrabold"
                    >
                      <Eye className="w-5 h-5 text-[var(--up-maroon)]" />
                      <span>Open 360° Clinical Profile</span>
                    </button>
                  )}
                </div>

                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {(th.entries || []).map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-2xl p-4 sm:p-5 border-2 space-y-2 ${
                        entry.flagged
                          ? 'bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)]'
                          : entry.sender_id === user.id
                          ? 'bg-[var(--up-green-soft)] border-[var(--up-green-border)]'
                          : 'bg-[var(--canvas)] border-[var(--border)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-extrabold text-[var(--ink)]">
                            {entry.sender_id === user.id ? 'Guidance Counselor (You)' : 'Student'}
                          </span>
                          {entry.source === 'KUDOS_CONVERTED' && (
                            <span className="px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border border-[var(--up-gold)]">
                              Converted Kudos Post (Silent Moderation)
                            </span>
                          )}
                          {entry.flagged && (
                            <span className="px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon)] text-white">
                              Safety Flag ({entry.matched_emotion})
                            </span>
                          )}
                        </div>
                        {entry.flagged && !entry.reviewed_at && (
                          <button
                            type="button"
                            disabled={Boolean(reviewingEntryIds[entry.id])}
                            onClick={() => void handleReviewVentEntry(entry.id)}
                            className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base font-extrabold text-[var(--up-maroon)]"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {reviewingEntryIds[entry.id] ? 'Marking...' : 'Mark Reviewed'}
                            </span>
                          </button>
                        )}
                      </div>
                      <p className="text-[17px] text-[var(--ink)] leading-relaxed whitespace-pre-wrap">
                        {entry.content}
                      </p>
                      <div className="text-sm font-semibold text-[var(--ink-muted)]">
                        {new Date(entry.created_at).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <input
                    type="text"
                    aria-label={`Supportive guidance reply for thread ${th.id}`}
                    value={replyTextMap[th.id] || ''}
                    onChange={(e) => setReplyTextMap((p) => ({ ...p, [th.id]: e.target.value }))}
                    placeholder="Send supportive guidance reply..."
                    className="flex-1 min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  />
                  <button
                    type="button"
                    disabled={
                      Boolean(replyingThreadIds[th.id]) || !(replyTextMap[th.id] || '').trim()
                    }
                    onClick={() => void handleReplyVent(th.id)}
                    className="duo-btn duo-btn-green min-h-[48px] px-6 py-2.5 text-base font-extrabold shrink-0"
                  >
                    <Send className="w-5 h-5" />
                    <span>{replyingThreadIds[th.id] ? 'Sending...' : 'Reply'}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* CONCERNS TRIAGE & EXTERNAL INTAKE */}
      {activeView === 'CONCERNS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleExternalConcern}
            className="xl:col-span-4 duo-card p-6 sm:p-7 space-y-4"
          >
            <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
              <Plus className="w-6 h-6 text-[var(--up-maroon)] shrink-0" />
              <span>External / Walk-In Concern Intake</span>
            </h2>
            <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
              Record reports received from parents, alumni, security staff, or walk-in guardians.
            </p>

            <StudentDirectoryPicker
              selectedId={extStudent?.id ?? null}
              onSelect={setExtStudent}
              label="Subject Student"
            />

            <div>
              <label
                htmlFor="ext-reporter-name"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Reporter Full Name *
              </label>
              <input
                id="ext-reporter-name"
                type="text"
                required
                value={extName}
                onChange={(e) => setExtName(e.target.value)}
                placeholder="Full name of reporter"
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ext-reporter-rel"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Relationship *
                </label>
                <input
                  id="ext-reporter-rel"
                  type="text"
                  required
                  value={extRel}
                  onChange={(e) => setExtRel(e.target.value)}
                  placeholder="Relationship"
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="ext-reporter-contact"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Contact Phone / Email
                </label>
                <input
                  id="ext-reporter-contact"
                  type="text"
                  value={extContact}
                  onChange={(e) => setExtContact(e.target.value)}
                  placeholder="Contact info"
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="ext-category"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Category
              </label>
              <select
                id="ext-category"
                value={extCat}
                onChange={(e) => setExtCat(e.target.value)}
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              >
                <option value="WELFARE">Student Welfare</option>
                <option value="BULLYING">Bullying / Conflict</option>
                <option value="ABSENTEEISM">Attendance / Home Issue</option>
                <option value="SAFETY">Safety Threat</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="ext-details"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Intake Notes *
              </label>
              <textarea
                id="ext-details"
                required
                rows={3}
                value={extDetails}
                onChange={(e) => setExtDetails(e.target.value)}
                placeholder="Details from walk-in or phone call..."
                className="w-full min-h-[108px] text-base px-4 py-3 rounded-xl border-2 bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={submittingExtConcern}
              className="duo-btn duo-btn-maroon w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
            >
              {submittingExtConcern ? 'Logging Concern...' : 'Log External Concern'}
            </button>
          </form>

          <div className="xl:col-span-8 space-y-4">
            {concerns.length === 0 ? (
              <div className="duo-card p-10 text-center text-[17px] font-semibold text-[var(--ink-muted)]">
                No concern reports currently in your triage queue.
              </div>
            ) : (
              concerns.map((rpt) => {
                const draft = concEditMap[rpt.id] || {
                  status: rpt.status,
                  gc_notes: rpt.gc_notes || '',
                  teacher_id: rpt.escalated_teacher_id ? String(rpt.escalated_teacher_id) : '',
                  disclose: Boolean(rpt.disclose_reporter_identity),
                };
                const reporterLabel = rpt.reporter?.reporter_user
                  ? `${rpt.reporter.reporter_user.first_name} ${rpt.reporter.reporter_user.last_name} (${rpt.reporter.reporter_user.email})`
                  : rpt.reporter?.external_reporter_name
                  ? `${rpt.reporter.external_reporter_name} (${rpt.reporter.external_reporter_relationship})`
                  : 'System On File';

                return (
                  <div key={rpt.id} className="duo-card p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-3 py-1 rounded-xl bg-[var(--canvas)] border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                          {rpt.tracking_code}
                        </span>
                        <span className="text-lg font-extrabold text-[var(--ink)]">
                          {rpt.subject_student_name}
                        </span>
                        <span className="px-3 py-1 rounded-full bg-[var(--up-gold-soft)] border border-[var(--up-gold)] text-[13px] font-extrabold text-[var(--up-gold-ink)]">
                          {rpt.category}
                        </span>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-[var(--canvas)] border border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)]">
                        {rpt.status}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4 text-base text-[var(--ink)]">
                      <strong className="font-extrabold">
                        Isolated Reporter Record (Counselor-Only):
                      </strong>{' '}
                      {reporterLabel}
                    </div>

                    <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                      {rpt.observation_details}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t-2 border-[var(--border)]">
                      <select
                        aria-label={`Triage status for ${rpt.tracking_code}`}
                        value={draft.status}
                        onChange={(e) => updateConcernDraft(rpt, { status: e.target.value })}
                        className="min-h-[48px] text-base px-3.5 py-2.5 rounded-xl border-2 bg-white"
                      >
                        <option value="SUBMITTED">Submitted</option>
                        <option value="UNDER_REVIEW">Under Review</option>
                        <option value="ESCALATED">Escalated</option>
                        <option value="RESOLVED">Resolved</option>
                        <option value="DISMISSED">Dismissed</option>
                      </select>

                      <select
                        aria-label={`Escalation teacher for ${rpt.tracking_code}`}
                        value={draft.teacher_id}
                        onChange={(e) => updateConcernDraft(rpt, { teacher_id: e.target.value })}
                        className="min-h-[48px] text-base px-3.5 py-2.5 rounded-xl border-2 bg-white"
                      >
                        <option value="">Escalate to Advisory Teacher...</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.first_name} {t.last_name}
                          </option>
                        ))}
                      </select>

                      <label className="min-h-[48px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl border-2 border-[var(--border)] bg-[var(--canvas)] text-base font-bold text-[var(--ink)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.disclose}
                          onChange={(e) => updateConcernDraft(rpt, { disclose: e.target.checked })}
                          className="w-5 h-5 rounded accent-[var(--up-maroon)] shrink-0"
                        />
                        <span>Disclose Reporter Identity</span>
                      </label>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        aria-label={`Guidance notes for ${rpt.tracking_code}`}
                        value={draft.gc_notes}
                        onChange={(e) => updateConcernDraft(rpt, { gc_notes: e.target.value })}
                        placeholder="Guidance triage notes or teacher directive..."
                        className="flex-1 min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      />
                      <button
                        type="button"
                        disabled={Boolean(savingConcernIds[rpt.id])}
                        onClick={() => void handleSaveConcernTriage(rpt.id, false)}
                        className="duo-btn duo-btn-outline min-h-[48px] px-5 py-2.5 text-base font-extrabold shrink-0"
                      >
                        {savingConcernIds[rpt.id] ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(savingConcernIds[rpt.id])}
                        onClick={() => void handleSaveConcernTriage(rpt.id, true)}
                        className="duo-btn duo-btn-gold min-h-[48px] px-5 py-2.5 text-base font-extrabold shrink-0"
                      >
                        {savingConcernIds[rpt.id] ? 'Saving...' : 'Escalate'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* COUNSELING CASES & ENCOUNTERS */}
      {activeView === 'CASES' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateCase}
            className="xl:col-span-4 duo-card p-6 sm:p-7 space-y-4"
          >
            <h2 className="text-xl font-extrabold text-[var(--ink)]">
              Open Confidential Counseling Case
            </h2>

            <StudentDirectoryPicker
              selectedId={caseStudent?.id ?? null}
              onSelect={setCaseStudent}
            />

            <div>
              <label
                htmlFor="new-case-title"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Case Title *
              </label>
              <input
                id="new-case-title"
                type="text"
                required
                value={caseTitle}
                onChange={(e) => setCaseTitle(e.target.value)}
                placeholder="Brief confidential case title"
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="new-case-stage"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Case Stage
              </label>
              <select
                id="new-case-stage"
                value={caseStage}
                onChange={(e) => setCaseStage(e.target.value)}
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              >
                <option value="INTAKE">Intake</option>
                <option value="ACTIVE_COUNSELING">Active Counseling</option>
                <option value="SWC_REFERRED">SWC Referred</option>
                <option value="MONITORING">Monitoring</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="new-case-notes"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Confidential Assessment &amp; Action Plan *
              </label>
              <textarea
                id="new-case-notes"
                required
                rows={4}
                value={caseNotes}
                onChange={(e) => setCaseNotes(e.target.value)}
                placeholder="Confidential assessment and action plan..."
                className="w-full min-h-[120px] text-base px-4 py-3 rounded-xl border-2 bg-white"
              />
            </div>

            <label className="min-h-[48px] flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 border-[var(--border)] bg-[var(--canvas)] text-base font-bold text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={caseParentNotified}
                onChange={(e) => setCaseParentNotified(e.target.checked)}
                className="w-5 h-5 rounded accent-[var(--up-green)] shrink-0"
              />
              <span>Parent / Guardian Notified</span>
            </label>

            <button
              type="submit"
              disabled={creatingCase}
              className="duo-btn duo-btn-maroon w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
            >
              {creatingCase ? 'Creating Case...' : 'Create Counseling Case'}
            </button>
          </form>

          <div className="xl:col-span-8 space-y-4">
            {cases.length === 0 ? (
              <div className="duo-card p-10 text-center text-[17px] font-semibold text-[var(--ink-muted)]">
                No counseling cases created in your assigned scope yet.
              </div>
            ) : (
              cases.map((cs) => (
                <div key={cs.id} className="duo-card p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-xl font-extrabold text-[var(--ink)]">{cs.case_title}</h3>
                      <p className="text-base font-semibold text-[var(--ink-muted)]">
                        Student:{' '}
                        {cs.student
                          ? `${cs.student.first_name} ${cs.student.last_name}`
                          : `#${cs.student_id}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                          STAGE_BADGE_STYLE[cs.stage] ||
                          'bg-stone-100 text-stone-800 border-stone-300'
                        }`}
                      >
                        {cs.stage}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingCase(cs)}
                        className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base font-extrabold"
                      >
                        Edit Case &amp; Sessions ({cs.encounters?.length || 0})
                      </button>
                    </div>
                  </div>
                  <p className="text-[17px] text-[var(--ink)] bg-[var(--canvas)] border-2 border-[var(--border)] rounded-2xl p-4 leading-relaxed">
                    {cs.confidential_notes}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* FORMAL INCIDENTS SYNC */}
      {activeView === 'INCIDENTS' && (
        <div className="duo-card p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Formal Disciplinary Incidents Sync (Read-Only Coordination)
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] mt-0.5">
                Track formal incidents across GLC, SWC, and Principal stages to coordinate student
                wellness care.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)]">
              <Lock className="w-4 h-4 text-[var(--up-maroon)]" />
              Read-Only Sync ({incidents.length})
            </span>
          </div>

          {incidents.length === 0 ? (
            <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
              No formal incidents recorded within your assigned scope.
            </div>
          ) : (
            <div className="space-y-4">
              {incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="rounded-2xl border-2 border-[var(--border)] bg-white p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="px-3 py-1 rounded-xl bg-[var(--canvas)] border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                        {inc.reference_code}
                      </span>
                      <span className="text-xl font-extrabold text-[var(--ink)]">{inc.title}</span>
                      <span className="text-base font-semibold text-[var(--ink-muted)]">
                        (
                        {inc.student
                          ? `${inc.student.first_name} ${inc.student.last_name}`
                          : `Grade ${inc.grade_level}`}
                        )
                      </span>
                    </div>
                    <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                      {inc.description}
                    </p>
                  </div>
                  <div className="shrink-0 flex flex-col items-start lg:items-end gap-2">
                    <span className="px-3.5 py-1 rounded-full bg-[var(--up-gold-soft)] border border-[var(--up-gold)] text-[var(--up-gold-ink)] text-[13px] font-extrabold">
                      {inc.status}
                    </span>
                    <span
                      className={`text-sm font-extrabold tabular-nums ${
                        inc.is_overdue ? 'text-[var(--up-maroon)]' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {inc.working_days_remaining} working days SLA
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CLINICAL AUDIT LOG */}
      {activeView === 'AUDIT' && (
        <div className="duo-card p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Clinical Accountability &amp; Case Handoff Trail
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] mt-0.5">
                Immutable record of counselor case reviews, escalations, and yearly cohort
                transitions.
              </p>
            </div>
            <span className="px-3.5 py-1.5 rounded-full bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-2 border-[var(--up-maroon-border)] text-[13px] font-extrabold tabular-nums">
              {auditLogs.length} entries
            </span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
              No clinical access audit entries recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[600px] rounded-2xl border-2 border-[var(--border)]">
              <table className="w-full text-base border-collapse">
                <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)] sticky top-0">
                  <tr>
                    <th className="px-4 py-4 text-left whitespace-nowrap">Timestamp</th>
                    <th className="px-4 py-4 text-left whitespace-nowrap">Actor</th>
                    <th className="px-4 py-4 text-left whitespace-nowrap">Action</th>
                    <th className="px-4 py-4 text-left whitespace-nowrap">Resource</th>
                    <th className="px-4 py-4 text-left">Metadata / Context</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {auditLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-[var(--canvas)]/60 transition-colors">
                      <td className="px-4 py-4 font-mono text-sm font-semibold text-[var(--ink-muted)] whitespace-nowrap">
                        {new Date(l.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-4 font-bold text-[var(--ink)] whitespace-nowrap">
                        {l.actor_email}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <span className="px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border border-[var(--up-maroon-border)]">
                          {l.action_type}
                        </span>
                      </td>
                      <td className="px-4 py-4 font-semibold text-[var(--ink)] whitespace-nowrap">
                        {l.target_resource}
                      </td>
                      <td className="px-4 py-4">
                        <code className="inline-block max-w-md break-all font-mono text-sm text-[var(--ink)] bg-[var(--canvas)] border border-[var(--border)] px-3 py-1.5 rounded-xl">
                          {l.metadata || '—'}
                        </code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 360 STUDENT CLINICAL MODAL */}
      {profileModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-xs p-4"
          onClick={() => setProfileModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-360-title"
            className="duo-card w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-duo-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 bg-[var(--up-maroon)] text-white border-b-4 border-[var(--up-maroon-lip)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 id="profile-360-title" className="text-2xl font-extrabold leading-tight">
                  360° Clinical Profile: {profileModal.student.first_name}{' '}
                  {profileModal.student.last_name}
                </h2>
                <p className="text-base text-rose-100 mt-1">
                  {profileModal.student.student_profile?.student_id_number || 'ID Unassigned'} ·
                  Tier:{' '}
                  <strong className="text-[var(--up-gold)]">
                    {profileModal.risk_evaluation?.risk_level || 'LOW'}
                  </strong>{' '}
                  (Score {profileModal.risk_evaluation?.total_score ?? 0})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  disabled={resolvingFlags}
                  onClick={() => void handleResolveFlags(profileModal.student.id)}
                  className="duo-btn duo-btn-green min-h-[48px] px-4 py-2 text-base font-extrabold"
                >
                  {resolvingFlags ? 'Resolving Flags...' : 'Resolve All Pending Flags'}
                </button>
                <button
                  type="button"
                  onClick={() => setProfileModal(null)}
                  aria-label="Close 360 clinical profile modal"
                  className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center text-rose-100 hover:text-white hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            <div className="p-6 sm:p-7 overflow-y-auto space-y-5 text-base">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-5 space-y-3">
                  <div className="text-lg font-extrabold text-[var(--ink)]">
                    Unexcused &amp; Logged Absences ({profileModal.absences.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                    {profileModal.absences.length === 0 ? (
                      <p className="text-base text-[var(--ink-muted)]">No absences recorded.</p>
                    ) : (
                      profileModal.absences.map((a) => (
                        <div
                          key={a.id}
                          className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[var(--border)] px-3.5 py-2.5 rounded-xl"
                        >
                          <span className="font-medium text-[var(--ink)]">
                            {a.absence_date} · {a.reason || 'Unexcused'}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[13px] font-extrabold ${
                              a.flagged && !a.reviewed_at
                                ? 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)]'
                                : 'bg-[var(--canvas)] text-[var(--ink-muted)]'
                            }`}
                          >
                            {a.reviewed_at ? 'Reviewed' : a.flagged ? 'Flagged' : 'Logged'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-5 space-y-3">
                  <div className="text-lg font-extrabold text-[var(--ink)]">
                    Teacher Mood Flags ({profileModal.teacher_moods.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                    {profileModal.teacher_moods.length === 0 ? (
                      <p className="text-base text-[var(--ink-muted)]">
                        No teacher mood flags logged.
                      </p>
                    ) : (
                      profileModal.teacher_moods.map((m) => (
                        <div
                          key={m.id}
                          className="bg-white border border-[var(--border)] px-3.5 py-2.5 rounded-xl"
                        >
                          <strong className="font-extrabold">
                            {m.check_date} · {m.mood_selected}
                          </strong>{' '}
                          — {m.notes || 'No extra note'}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-5 space-y-3">
                <div className="text-lg font-extrabold text-[var(--ink)]">
                  Vent Entries &amp; Converted Kudos ({profileModal.vent_entries.length})
                </div>
                <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                  {profileModal.vent_entries.length === 0 ? (
                    <p className="text-base text-[var(--ink-muted)]">No vent entries yet.</p>
                  ) : (
                    profileModal.vent_entries.map((v) => (
                      <div
                        key={v.id}
                        className={`p-3.5 rounded-xl border-2 text-[17px] leading-relaxed ${
                          v.flagged
                            ? 'bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)]'
                            : 'bg-white border-[var(--border)]'
                        }`}
                      >
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--canvas)] border border-[var(--border)] text-[13px] font-extrabold uppercase mr-2">
                          {v.source}
                        </span>
                        {v.content}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-5 space-y-3">
                  <div className="text-lg font-extrabold text-[var(--ink)]">
                    Behavioral Observations ({profileModal.observations.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                    {profileModal.observations.length === 0 ? (
                      <p className="text-base text-[var(--ink-muted)]">
                        No behavioral observations recorded.
                      </p>
                    ) : (
                      profileModal.observations.map((o) => (
                        <div
                          key={o.id}
                          className="bg-white border border-[var(--border)] p-3 rounded-xl"
                        >
                          <strong className="font-extrabold">
                            {o.observation_date} · {o.category} ({o.severity}):
                          </strong>{' '}
                          {o.details}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-5 space-y-3">
                  <div className="text-lg font-extrabold text-[var(--ink)]">
                    Self-Mood Check-Ins ({profileModal.student_moods.length}) · Cases (
                    {profileModal.cases.length}) · Incidents (
                    {profileModal.formal_incidents.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                    {profileModal.student_moods.slice(0, 5).map((sm) => (
                      <div
                        key={`sm-${sm.id}`}
                        className="bg-white border border-[var(--border)] px-3.5 py-2 rounded-xl flex justify-between"
                      >
                        <span>
                          {sm.check_date} · {sm.note || 'Mood check-in'}
                        </span>
                        <strong className="tabular-nums">{sm.score}/5</strong>
                      </div>
                    ))}
                    {profileModal.cases.map((cs) => (
                      <div
                        key={`cs-${cs.id}`}
                        className="bg-[var(--up-gold-soft)] border border-[var(--up-gold)] px-3.5 py-2 rounded-xl"
                      >
                        <strong>Case:</strong> {cs.case_title} ({cs.stage})
                      </div>
                    ))}
                    {profileModal.formal_incidents.map((inc) => (
                      <div
                        key={`inc-${inc.id}`}
                        className="bg-[var(--up-maroon-soft)] border border-[var(--up-maroon-border)] px-3.5 py-2 rounded-xl"
                      >
                        <strong>{inc.reference_code}:</strong> {inc.title} ({inc.status})
                      </div>
                    ))}
                    {profileModal.student_moods.length === 0 &&
                      profileModal.cases.length === 0 &&
                      profileModal.formal_incidents.length === 0 && (
                        <p className="text-base text-[var(--ink-muted)]">
                          No self-moods, cases, or formal incidents recorded.
                        </p>
                      )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT CASE & ENCOUNTERS MODAL */}
      {editingCase && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-xs p-4"
          onClick={() => setEditingCase(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-case-title"
            className="duo-card w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden animate-duo-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 bg-[var(--up-maroon)] text-white border-b-4 border-[var(--up-maroon-lip)] flex items-center justify-between gap-4">
              <h2 id="edit-case-title" className="text-2xl font-extrabold leading-tight">
                Update Case &amp; Log Encounters
              </h2>
              <button
                type="button"
                onClick={() => setEditingCase(null)}
                aria-label="Close counseling case modal"
                className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center text-rose-100 hover:text-white hover:bg-white/15 cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 sm:p-7 overflow-y-auto space-y-6 text-base">
              <form onSubmit={handleSaveCaseEdit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="edit-case-title-input"
                      className="block text-base font-bold text-[var(--ink)] mb-1.5"
                    >
                      Case Title
                    </label>
                    <input
                      id="edit-case-title-input"
                      type="text"
                      value={editingCase.case_title}
                      onChange={(e) =>
                        setEditingCase({ ...editingCase, case_title: e.target.value })
                      }
                      className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edit-case-stage-select"
                      className="block text-base font-bold text-[var(--ink)] mb-1.5"
                    >
                      Stage
                    </label>
                    <select
                      id="edit-case-stage-select"
                      value={editingCase.stage}
                      onChange={(e) =>
                        setEditingCase({
                          ...editingCase,
                          stage: e.target.value as CounselingCase['stage'],
                        })
                      }
                      className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                    >
                      <option value="INTAKE">Intake</option>
                      <option value="ACTIVE_COUNSELING">Active Counseling</option>
                      <option value="SWC_REFERRED">SWC Referred</option>
                      <option value="MONITORING">Monitoring</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="edit-case-notes-input"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Confidential Counselor Notes
                  </label>
                  <textarea
                    id="edit-case-notes-input"
                    rows={3}
                    value={editingCase.confidential_notes}
                    onChange={(e) =>
                      setEditingCase({ ...editingCase, confidential_notes: e.target.value })
                    }
                    className="w-full min-h-[108px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                  />
                </div>

                <label className="min-h-[48px] flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 border-[var(--border)] bg-[var(--canvas)] font-bold text-[var(--ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCase.parent_notified}
                    onChange={(e) =>
                      setEditingCase({ ...editingCase, parent_notified: e.target.checked })
                    }
                    className="w-5 h-5 rounded accent-[var(--up-green)] shrink-0"
                  />
                  <span>Parent / Guardian Conference Notified</span>
                </label>

                <button
                  type="submit"
                  disabled={savingCaseEdit}
                  className="duo-btn duo-btn-green min-h-[48px] px-6 py-2.5 text-base font-extrabold"
                >
                  {savingCaseEdit ? 'Saving Updates...' : 'Save Case Updates'}
                </button>
              </form>

              <div className="pt-5 border-t-2 border-[var(--border)] space-y-4">
                <h3 className="text-xl font-extrabold text-[var(--ink)]">Case Encounters</h3>

                <div className="flex flex-col sm:flex-row gap-3">
                  <select
                    aria-label="Encounter mode"
                    value={encMode}
                    onChange={(e) => setEncMode(e.target.value)}
                    className="min-h-[48px] text-base px-3.5 py-2.5 rounded-xl border-2 bg-white"
                  >
                    <option value="IN_PERSON">In-Person Session</option>
                    <option value="VENT_FOLLOWUP">Vent Space Follow-Up</option>
                    <option value="PARENT_CONFERENCE">Parent Conference</option>
                    <option value="HOME_CALL">Home Call</option>
                  </select>
                  <input
                    type="text"
                    aria-label="Encounter summary notes"
                    value={encNotes}
                    onChange={(e) => setEncNotes(e.target.value)}
                    placeholder="Encounter summary..."
                    className="flex-1 min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  />
                  <button
                    type="button"
                    disabled={addingEncounter || !encNotes.trim()}
                    onClick={() => void handleAddEncounter(editingCase.id)}
                    className="duo-btn duo-btn-maroon min-h-[48px] px-5 py-2.5 text-base font-extrabold shrink-0"
                  >
                    {addingEncounter ? 'Adding...' : 'Add Encounter'}
                  </button>
                </div>

                <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                  {(editingCase.encounters || []).length === 0 ? (
                    <p className="text-base text-[var(--ink-muted)]">
                      No session encounters logged yet.
                    </p>
                  ) : (
                    (editingCase.encounters || []).map((enc) => (
                      <div
                        key={enc.id}
                        className="bg-[var(--canvas)] border-2 border-[var(--border)] rounded-2xl p-4 text-[17px]"
                      >
                        <strong className="font-extrabold text-[var(--up-maroon)]">
                          {enc.mode}
                        </strong>{' '}
                        · {new Date(enc.encounter_date).toLocaleDateString()} — {enc.notes}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
