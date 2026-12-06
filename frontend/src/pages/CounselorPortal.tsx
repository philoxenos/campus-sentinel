import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BriefcaseMedical,
  CheckCircle2,
  Eye,
  FileClock,
  Flag,
  Lock,
  Mail,
  MessageSquare,
  Plus,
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
import { ReportsPanel } from '../components/ReportsPanel';
import { StudentDirectoryPicker } from '../components/StudentDirectoryPicker';

interface CounselorPortalProps {
  user: User;
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type Tab = 'RISK' | 'VENT' | 'CONCERNS' | 'CASES' | 'INCIDENTS' | 'REPORTS' | 'AUDIT';

export function CounselorPortal({ user, onSuccess, onError }: CounselorPortalProps) {
  const [tab, setTab] = useState<Tab>('RISK');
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
    absences: Array<{ id: number; absence_date: string; reason: string; is_excused: boolean; flagged: boolean; reviewed_at?: string }>;
    teacher_moods: Array<{ id: number; check_date: string; mood_selected: string; notes: string; flagged: boolean }>;
    student_moods: Array<{ id: number; check_date: string; score: number; note: string }>;
    observations: Array<{ id: number; observation_date: string; category: string; severity: string; details: string }>;
    vent_entries: Array<{ id: number; content: string; source: string; flagged: boolean; created_at: string }>;
    cases: CounselingCase[];
    formal_incidents: FormalIncident[];
  } | null>(null);

  // Vent Inbox
  const [threads, setThreads] = useState<VentThread[]>([]);
  const [replyTextMap, setReplyTextMap] = useState<Record<number, string>>({});

  // Concerns Triage & External Intake
  const [concerns, setConcerns] = useState<ConcernReport[]>([]);
  const [teachers, setTeachers] = useState<User[]>([]);
  const [concEditMap, setConcEditMap] = useState<Record<number, { status: string; gc_notes: string; teacher_id: string; disclose: boolean }>>({});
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
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await api.counselor.getDashboard();
      setStudents(res.students || []);
      setStats(res.stats);
      setAlerts(res.alerts || []);
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Failed loading counselor dashboard.');
    }
  }, []);

  const loadTab = useCallback(async (active: Tab) => {
    try {
      if (active === 'RISK') {
        await loadDashboard();
      } else if (active === 'VENT') {
        const res = await api.counselor.getVentInbox();
        setThreads(res.threads || []);
      } else if (active === 'CONCERNS') {
        const res = await api.counselor.getConcerns();
        const list = res.concerns || [];
        setConcerns(list);
        setTeachers(res.teachers || []);
        const initMap: Record<number, { status: string; gc_notes: string; teacher_id: string; disclose: boolean }> = {};
        for (const r of list) {
          initMap[r.id] = {
            status: r.status,
            gc_notes: r.gc_notes || '',
            teacher_id: r.escalated_teacher_id ? String(r.escalated_teacher_id) : '',
            disclose: Boolean(r.disclose_reporter_identity),
          };
        }
        setConcEditMap(initMap);
      } else if (active === 'CASES') {
        const res = await api.counselor.getCases();
        setCases(res.cases || []);
      } else if (active === 'INCIDENTS') {
        const res = await api.counselor.getFormalIncidents();
        setIncidents(res.incidents || []);
      } else if (active === 'AUDIT') {
        const res = await api.counselor.getAuditLogs();
        setAuditLogs(res.logs || []);
      }
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Failed loading module data.');
    }
  }, [loadDashboard]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDashboard]);

  useEffect(() => {
    if (tab === 'RISK') return;
    const timer = window.setTimeout(() => {
      void loadTab(tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadTab]);

  const open360Profile = async (studentId: number) => {
    try {
      const res = await api.counselor.getStudentProfile(studentId);
      setProfileModal(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed loading 360 student profile.');
    }
  };

  const handleResolveFlags = async (studentId: number) => {
    try {
      const res = await api.counselor.resolveFlags(studentId);
      onSuccess(`Student flags reviewed (Updated Tier: ${res.risk_evaluation.risk_level}).`);
      await open360Profile(studentId);
      await loadDashboard();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed resolving flags.');
    }
  };

  const handleReviewVentEntry = async (entryId: number) => {
    try {
      await api.counselor.reviewVentEntry(entryId);
      onSuccess('Vent entry marked as reviewed.');
      await loadTab('VENT');
      await loadDashboard();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed marking vent entry.');
    }
  };

  const handleReplyVent = async (threadId: number) => {
    const content = replyTextMap[threadId]?.trim();
    if (!content) return;
    try {
      await api.counselor.replyVentThread(threadId, content);
      setReplyTextMap((p) => ({ ...p, [threadId]: '' }));
      onSuccess('Confidential counselor reply sent.');
      await loadTab('VENT');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed sending reply.');
    }
  };

  const handleExternalConcern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extName.trim() || !extDetails.trim()) return;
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
      await loadTab('CONCERNS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving external concern.');
    }
  };

  const handleSaveConcernTriage = async (id: number, escalate: boolean) => {
    const draft = concEditMap[id];
    if (!draft) return;
    if (escalate && !draft.teacher_id) {
      onError('Select an Advisory Teacher before escalating.');
      return;
    }
    try {
      await api.counselor.updateConcern(id, {
        status: escalate ? 'ESCALATED' : draft.status,
        gc_notes: draft.gc_notes,
        escalated_to_teacher: escalate,
        escalated_teacher_id: draft.teacher_id ? Number(draft.teacher_id) : null,
        disclose_reporter_identity: draft.disclose,
      });
      onSuccess(escalate ? 'Concern escalated to Advisory Teacher.' : 'Concern triage updated.');
      await loadTab('CONCERNS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed updating concern.');
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseStudent || !caseTitle.trim() || !caseNotes.trim()) {
      onError('Select student and complete case title and confidential notes.');
      return;
    }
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
      await loadTab('CASES');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed creating case.');
    }
  };

  const handleSaveCaseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCase) return;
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
      await loadTab('CASES');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed updating case.');
    }
  };

  const handleAddEncounter = async (caseId: number) => {
    if (!encNotes.trim()) return;
    try {
      await api.counselor.addCaseEncounter(caseId, {
        mode: encMode,
        notes: encNotes.trim(),
        follow_up_needed: true,
      });
      setEncNotes('');
      onSuccess('Session encounter appended.');
      await loadTab('CASES');
      if (editingCase && editingCase.id === caseId) {
        const res = await api.counselor.getCases();
        const fresh = (res.cases || []).find((c) => c.id === caseId) || null;
        setEditingCase(fresh);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed adding encounter.');
    }
  };

  const tierStyle: Record<string, string> = {
    LOW: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    MEDIUM: 'bg-amber-50 text-amber-800 border-amber-200',
    HIGH: 'bg-orange-50 text-orange-800 border-orange-200',
    CRITICAL: 'bg-rose-50 text-rose-700 border-rose-200',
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

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-white via-indigo-50/60 to-violet-50/50 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-slate-900">Guidance Counselor Clinical Workspace</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              {user.assigned_grade_start && user.assigned_grade_end
                ? `Grades ${user.assigned_grade_start}–${user.assigned_grade_end}`
                : 'Campus Scope'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Decision-Support Only (Detect &amp; Flag) · Confidential Student Care &amp; Case Management
          </p>
        </div>

        <nav className="flex flex-wrap gap-1.5">
          {[
            { id: 'RISK' as Tab, label: 'Risk Matrix', icon: Activity },
            { id: 'VENT' as Tab, label: `Vent Inbox (${stats?.pending_vent_flags ?? 0})`, icon: MessageSquare },
            { id: 'CONCERNS' as Tab, label: `Concerns (${stats?.open_concerns ?? 0})`, icon: Flag },
            { id: 'CASES' as Tab, label: 'Cases', icon: BriefcaseMedical },
            { id: 'INCIDENTS' as Tab, label: 'Formal Incidents Sync', icon: ShieldAlert },
            { id: 'REPORTS' as Tab, label: '6 Reports & CSV', icon: BarChart3 },
            { id: 'AUDIT' as Tab, label: 'Clinical Audit', icon: FileClock },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${tab === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* RISK MATRIX TAB */}
      {tab === 'RISK' && (
        <div className="space-y-4">
          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="text-[11px] font-semibold text-slate-500 uppercase">Scoped Students</div>
                <div className="text-2xl font-bold tabular-nums text-slate-900">{stats.total_students}</div>
              </div>
              {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((tier) => (
                <div key={tier} className={`rounded-xl border p-4 ${tierStyle[tier]}`}>
                  <div className="text-[11px] font-bold uppercase">{tier} TIER</div>
                  <div className="text-2xl font-bold tabular-nums">{stats.tier_counts?.[tier] ?? 0}</div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTierFilter(t)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${tierFilter === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                      }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Filter by name, ID, or section..."
                className="text-xs px-3 py-2 rounded-lg border border-slate-200 w-full sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 text-left">Student</th>
                    <th className="py-2 text-left">Class</th>
                    <th className="py-2 text-left">Tier / Score</th>
                    <th className="py-2 text-center">Absences</th>
                    <th className="py-2 text-center">Mood Flags</th>
                    <th className="py-2 text-center">Vent Flags</th>
                    <th className="py-2 text-right">360° Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5">
                        <div className="font-bold text-slate-900">{s.first_name} {s.last_name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{s.student_id_number}</div>
                      </td>
                      <td className="py-2.5">Grade {s.grade_level} · {s.section_name}</td>
                      <td className="py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${tierStyle[s.risk_level] || ''}`}>
                          {s.risk_level} ({s.total_score})
                        </span>
                      </td>
                      <td className="py-2.5 text-center tabular-nums font-semibold">{s.unreviewed_absences}</td>
                      <td className="py-2.5 text-center tabular-nums font-semibold">{s.unreviewed_moods}</td>
                      <td className="py-2.5 text-center tabular-nums font-semibold">{s.flagged_vents}</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void open360Profile(s.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> Inspect 360°
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Dispatch Transparency Banner (Audit MED-02) */}
          {alerts.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-amber-600" />
                Recent Early Warning Alert Dispatches
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {alerts.slice(0, 6).map((a, idx) => (
                  <div key={idx} className="text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 flex flex-wrap justify-between gap-2">
                    <span>
                      <strong className="text-rose-700">[{a.risk_level}]</strong> {a.student_name} ({a.student_id}) &rarr; {a.recipient_email}
                    </span>
                    <span className="font-mono text-slate-500">Mode: {a.delivery_mode}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VENT INBOX & SILENTLY CONVERTED KUDOS */}
      {tab === 'VENT' && (
        <div className="space-y-4">
          {threads.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
              No Vent Space threads in your assigned grade range yet.
            </div>
          ) : (
            threads.map((th) => (
              <div key={th.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <span className="text-sm font-bold text-slate-900">
                      {th.student ? `${th.student.first_name} ${th.student.last_name}` : `Student #${th.student_id}`}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">
                      Comfort Mode: <strong>{th.comfort_preference}</strong> · Status: {th.status}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void open360Profile(th.student_id)}
                    className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    Open 360° Clinical Profile
                  </button>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {(th.entries || []).map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-xl p-3 text-xs border ${entry.flagged
                        ? 'bg-rose-50/70 border-rose-200'
                        : entry.sender_id === user.id
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-slate-50 border-slate-200'
                        }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-800">
                            {entry.sender_id === user.id ? 'Guidance Counselor (You)' : 'Student'}
                          </span>
                          {entry.source === 'KUDOS_CONVERTED' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                              Converted Kudos Post (Silent Moderation)
                            </span>
                          )}
                          {entry.flagged && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                              Safety Flag ({entry.matched_emotion})
                            </span>
                          )}
                        </div>
                        {entry.flagged && !entry.reviewed_at && (
                          <button
                            type="button"
                            onClick={() => void handleReviewVentEntry(entry.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-white border border-rose-300 text-rose-700 font-semibold hover:bg-rose-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Mark Reviewed
                          </button>
                        )}
                      </div>
                      <p className="text-slate-800 leading-relaxed">{entry.content}</p>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={replyTextMap[th.id] || ''}
                    onChange={(e) => setReplyTextMap((p) => ({ ...p, [th.id]: e.target.value }))}
                    placeholder="Send supportive guidance reply..."
                    className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => void handleReplyVent(th.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Reply
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* CONCERNS TRIAGE & EXTERNAL INTAKE */}
      {tab === 'CONCERNS' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleExternalConcern} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-indigo-600" />
              External / Walk-In Concern Intake
            </h2>
            <p className="text-[11px] text-slate-500">
              Record reports received from parents, alumni, guards, or walk-in guardians.
            </p>
            <StudentDirectoryPicker selectedId={extStudent?.id ?? null} onSelect={setExtStudent} label="Subject Student" />
            <input
              type="text"
              required
              value={extName}
              onChange={(e) => setExtName(e.target.value)}
              placeholder="Reporter Full Name *"
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={extRel}
                onChange={(e) => setExtRel(e.target.value)}
                placeholder="Relationship"
                className="text-xs px-3 py-2 rounded-lg border border-slate-200"
              />
              <input
                type="text"
                value={extContact}
                onChange={(e) => setExtContact(e.target.value)}
                placeholder="Contact Phone/Email"
                className="text-xs px-3 py-2 rounded-lg border border-slate-200"
              />
            </div>
            <select value={extCat} onChange={(e) => setExtCat(e.target.value)} className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white">
              <option value="WELFARE">Student Welfare</option>
              <option value="BULLYING">Bullying / Conflict</option>
              <option value="ABSENTEEISM">Attendance / Home Issue</option>
              <option value="SAFETY">Safety Threat</option>
            </select>
            <textarea
              required
              rows={3}
              value={extDetails}
              onChange={(e) => setExtDetails(e.target.value)}
              placeholder="Details from walk-in / call..."
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200"
            />
            <button type="submit" className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer">
              Log External Concern
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {concerns.map((rpt) => {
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
                <div key={rpt.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-slate-900 mr-2">{rpt.tracking_code}</span>
                      <span className="font-bold text-slate-900">{rpt.subject_student_name}</span>
                      <span className="ml-2 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">{rpt.category}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-bold">{rpt.status}</span>
                  </div>
                  <div className="text-[11px] bg-slate-50 border border-slate-200 rounded p-2 text-slate-700">
                    <strong>Isolated Reporter Record (Counselor-Only):</strong> {reporterLabel}
                  </div>
                  <p className="text-slate-700">{rpt.observation_details}</p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                    <select
                      value={draft.status}
                      onChange={(e) => setConcEditMap((p) => ({ ...p, [rpt.id]: { ...draft, status: e.target.value } }))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="SUBMITTED">Submitted</option>
                      <option value="UNDER_REVIEW">Under Review</option>
                      <option value="ESCALATED">Escalated</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="DISMISSED">Dismissed</option>
                    </select>
                    <select
                      value={draft.teacher_id}
                      onChange={(e) => setConcEditMap((p) => ({ ...p, [rpt.id]: { ...draft, teacher_id: e.target.value } }))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="">Escalate to Advisory Teacher...</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.disclose}
                        onChange={(e) => setConcEditMap((p) => ({ ...p, [rpt.id]: { ...draft, disclose: e.target.checked } }))}
                      />
                      Disclose Reporter Identity (Consent)
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draft.gc_notes}
                      onChange={(e) => setConcEditMap((p) => ({ ...p, [rpt.id]: { ...draft, gc_notes: e.target.value } }))}
                      placeholder="Guidance triage notes or teacher directive..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveConcernTriage(rpt.id, false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveConcernTriage(rpt.id, true)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                    >
                      Escalate
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* COUNSELING CASES & ENCOUNTERS (Audit MED-01 Fixed!) */}
      {tab === 'CASES' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateCase} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Open Confidential Counseling Case</h2>
            <StudentDirectoryPicker selectedId={caseStudent?.id ?? null} onSelect={setCaseStudent} />
            <input
              type="text"
              required
              value={caseTitle}
              onChange={(e) => setCaseTitle(e.target.value)}
              placeholder="Case Title *"
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200"
            />
            <select
              value={caseStage}
              onChange={(e) => setCaseStage(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white"
            >
              <option value="INTAKE">Intake</option>
              <option value="ACTIVE_COUNSELING">Active Counseling</option>
              <option value="SWC_REFERRED">SWC Referred</option>
              <option value="MONITORING">Monitoring</option>
              <option value="CLOSED">Closed</option>
            </select>
            <textarea
              required
              rows={4}
              value={caseNotes}
              onChange={(e) => setCaseNotes(e.target.value)}
              placeholder="Confidential assessment and action plan..."
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input type="checkbox" checked={caseParentNotified} onChange={(e) => setCaseParentNotified(e.target.checked)} />
              Parent / Guardian Notified
            </label>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
              Create Counseling Case
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {cases.map((cs) => (
              <div key={cs.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 text-sm">{cs.case_title}</span>
                    <span className="ml-2 text-slate-500">
                      Student: {cs.student ? `${cs.student.first_name} ${cs.student.last_name}` : `#${cs.student_id}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">{cs.stage}</span>
                    <button
                      type="button"
                      onClick={() => setEditingCase(cs)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold cursor-pointer"
                    >
                      Edit Case &amp; Sessions ({cs.encounters?.length || 0})
                    </button>
                  </div>
                </div>
                <p className="text-slate-700 bg-slate-50 rounded-lg p-2.5">{cs.confidential_notes}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FORMAL INCIDENTS SYNC */}
      {tab === 'INCIDENTS' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Formal Disciplinary Incidents Sync (Read-Only Coordination)</h2>
            <Lock className="w-4 h-4 text-slate-400" />
          </div>
          <div className="space-y-2.5">
            {incidents.map((inc) => (
              <div key={inc.id} className="rounded-xl border border-slate-200 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold mr-2">{inc.reference_code}</span>
                  <span className="font-bold text-slate-900">{inc.title}</span>
                  <span className="ml-2 text-slate-500">
                    ({inc.student ? `${inc.student.first_name} ${inc.student.last_name}` : `G${inc.grade_level}`})
                  </span>
                  <p className="text-slate-600 mt-1">{inc.description}</p>
                </div>
                <div className="shrink-0 text-right space-y-1">
                  <div className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">{inc.status}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">{inc.working_days_remaining} working days SLA</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* REPORTS */}
      {tab === 'REPORTS' && <ReportsPanel onError={onError} />}

      {/* CLINICAL AUDIT LOG */}
      {tab === 'AUDIT' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm animate-fade-slide">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Clinical Accountability &amp; Case Handoff Trail (PMP 6.10)</h2>
              <p className="text-xs text-slate-500">Immutable record of counselor case reviews, escalations, and yearly transitions.</p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold tabular-nums">
              {auditLogs.length} entries
            </span>
          </div>
          <div className="overflow-x-auto max-h-[540px] rounded-xl border border-slate-200">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Timestamp</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Actor</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Action</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">Resource</th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[11px]">Metadata / Context</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-indigo-50/30 transition-colors">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">{l.actor_email}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {l.action_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{l.target_resource}</td>
                    <td className="px-4 py-3">
                      <code className="inline-block max-w-md break-all font-mono text-[11px] text-slate-600 bg-slate-100/80 px-2 py-1 rounded-md">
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

      {/* 360 STUDENT CLINICAL MODAL */}
      {profileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">
                  360° Clinical Profile: {profileModal.student.first_name} {profileModal.student.last_name}
                </h2>
                <p className="text-xs text-slate-300">
                  {profileModal.student.student_profile?.student_id_number} · Tier:{' '}
                  <strong>{profileModal.risk_evaluation?.risk_level}</strong> (Score {profileModal.risk_evaluation?.total_score})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleResolveFlags(profileModal.student.id)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Resolve All Pending Flags
                </button>
                <button
                  type="button"
                  onClick={() => setProfileModal(null)}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                  <div className="font-bold text-slate-900">Unexcused &amp; Logged Absences ({profileModal.absences.length})</div>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {profileModal.absences.map((a) => (
                      <div key={a.id} className="flex justify-between bg-slate-50 px-2 py-1 rounded">
                        <span>{a.absence_date} · {a.reason || 'Unexcused'}</span>
                        <span className={a.flagged && !a.reviewed_at ? 'text-rose-600 font-bold' : 'text-slate-400'}>
                          {a.reviewed_at ? 'Reviewed' : a.flagged ? 'Flagged' : 'Logged'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                  <div className="font-bold text-slate-900">Teacher Mood Flags ({profileModal.teacher_moods.length})</div>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {profileModal.teacher_moods.map((m) => (
                      <div key={m.id} className="bg-slate-50 px-2 py-1 rounded">
                        <strong>{m.check_date} · {m.mood_selected}</strong> — {m.notes}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="font-bold text-slate-900">Vent Entries &amp; Converted Kudos ({profileModal.vent_entries.length})</div>
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {profileModal.vent_entries.map((v) => (
                    <div key={v.id} className={`p-2 rounded border ${v.flagged ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
                      <span className="font-semibold text-[10px] uppercase mr-2">[{v.source}]</span>
                      {v.content}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="font-bold text-slate-900">Behavioral Observations ({profileModal.observations.length})</div>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {profileModal.observations.map((o) => (
                    <div key={o.id} className="bg-slate-50 p-2 rounded">
                      <strong>{o.observation_date} · {o.category} ({o.severity}):</strong> {o.details}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT CASE & ENCOUNTERS MODAL */}
      {editingCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Update Case &amp; Log Encounters</h2>
              <button type="button" onClick={() => setEditingCase(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              <form onSubmit={handleSaveCaseEdit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Case Title</label>
                    <input
                      type="text"
                      value={editingCase.case_title}
                      onChange={(e) => setEditingCase({ ...editingCase, case_title: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Stage</label>
                    <select
                      value={editingCase.stage}
                      onChange={(e) => setEditingCase({ ...editingCase, stage: e.target.value as CounselingCase['stage'] })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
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
                  <label className="block font-semibold mb-1">Confidential Counselor Notes</label>
                  <textarea
                    rows={3}
                    value={editingCase.confidential_notes}
                    onChange={(e) => setEditingCase({ ...editingCase, confidential_notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCase.parent_notified}
                    onChange={(e) => setEditingCase({ ...editingCase, parent_notified: e.target.checked })}
                  />
                  Parent / Guardian Conference Notified
                </label>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">
                  Save Case Updates
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h3 className="font-bold text-slate-900">Case Encounters</h3>
                <div className="flex gap-2">
                  <select value={encMode} onChange={(e) => setEncMode(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white">
                    <option value="IN_PERSON">In-Person Session</option>
                    <option value="VENT_FOLLOWUP">Vent Space Follow-Up</option>
                    <option value="PARENT_CONFERENCE">Parent Conference</option>
                    <option value="HOME_CALL">Home Call</option>
                  </select>
                  <input
                    type="text"
                    value={encNotes}
                    onChange={(e) => setEncNotes(e.target.value)}
                    placeholder="Encounter summary..."
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddEncounter(editingCase.id)}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                  >
                    Add Encounter
                  </button>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {(editingCase.encounters || []).map((enc) => (
                    <div key={enc.id} className="bg-slate-50 border border-slate-100 rounded p-2">
                      <strong>{enc.mode}</strong> · {new Date(enc.encounter_date).toLocaleDateString()} — {enc.notes}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
