import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarX2,
  ClipboardCheck,
  Eye,
  Flag,
  Gavel,
  RefreshCw,
  Scale,
  ShieldAlert,
  Smile,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AbsenceLog,
  BehavioralObservation,
  ClassGroup,
  ConcernReport,
  DirectoryStudent,
  FormalIncident,
  ModuleKey,
  TeacherMoodFlag,
  User,
} from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';
import { hasModuleAccess } from '../config/modules';
import { StudentDirectoryPicker } from '../components/StudentDirectoryPicker';

interface TeacherPortalProps {
  user: User;
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type TeacherView = 'MONITORING' | 'CONCERNS' | 'INCIDENT_FILE' | 'GLC' | 'SWC';

const MODULE_VIEW_MAP: Partial<Record<ModuleKey, TeacherView>> = {
  teacher_monitoring: 'MONITORING',
  teacher_concerns: 'CONCERNS',
  incident_file: 'INCIDENT_FILE',
  incident_glc: 'GLC',
  incident_swc: 'SWC',
};

const MOOD_BADGE_MAP: Record<string, string> = {
  HAPPY: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
  OKAY: 'bg-sky-50 text-sky-900 border-sky-300',
  SAD: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  ANGRY: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
  ANXIOUS: 'bg-orange-50 text-orange-900 border-orange-300',
};

const INCIDENT_STATUS_BADGE: Record<string, string> = {
  FILED: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  GLC_REVIEW: 'bg-sky-50 text-sky-900 border-sky-300',
  SWC_EVALUATION: 'bg-orange-50 text-orange-900 border-orange-300',
  PRINCIPAL_REVIEW:
    'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
  SETTLED: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
  RESOLVED: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
};

export function TeacherPortal({
  user,
  activeModule = 'teacher_monitoring',
  onSuccess,
  onError,
}: TeacherPortalProps) {
  const { settings } = useSettings();
  const schoolShort = settings.school_short_name || 'Campus';
  const academicYear = settings.academic_year || '2026-2027';

  const activeView: TeacherView = MODULE_VIEW_MAP[activeModule] || 'MONITORING';
  const canGLC = hasModuleAccess(user, 'incident_glc');
  const canSWC = hasModuleAccess(user, 'incident_swc');

  // Advisory Roster & Absences
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [roster, setRoster] = useState<
    Array<{
      id: number;
      student_id_number: string;
      first_name: string;
      last_name: string;
      grade_level: number;
      section_name: string;
      consent_status: string;
      student_assent: boolean;
      absence_count_30d: number;
      has_unreviewed_flags: boolean;
    }>
  >([]);
  const [absences, setAbsences] = useState<AbsenceLog[]>([]);
  const [absStudentId, setAbsStudentId] = useState<number | ''>('');
  const [absDate, setAbsDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [absReason, setAbsReason] = useState('');
  const [absExcused, setAbsExcused] = useState(false);

  // Quick Mood Flags & Behavioral Observations
  const [moodFlags, setMoodFlags] = useState<TeacherMoodFlag[]>([]);
  const [moodStudentId, setMoodStudentId] = useState<number | ''>('');
  const [moodSelected, setMoodSelected] = useState('SAD');
  const [moodNotes, setMoodNotes] = useState('');

  const [observations, setObservations] = useState<BehavioralObservation[]>([]);
  const [obsStudent, setObsStudent] = useState<DirectoryStudent | null>(null);
  const [obsCategory, setObsCategory] = useState('SOCIAL_WITHDRAWAL');
  const [obsSeverity, setObsSeverity] = useState('MILD');
  const [obsDetails, setObsDetails] = useState('');

  // Informal & Escalated Concerns
  const [myConcerns, setMyConcerns] = useState<ConcernReport[]>([]);
  const [escalatedConcerns, setEscalatedConcerns] = useState<ConcernReport[]>([]);
  const [concStudent, setConcStudent] = useState<DirectoryStudent | null>(null);
  const [concCategory, setConcCategory] = useState('WELFARE');
  const [concLocation, setConcLocation] = useState('');
  const [concDetails, setConcDetails] = useState('');

  // Formal Incidents (File + Mine + GLC + SWC)
  const [myIncidents, setMyIncidents] = useState<FormalIncident[]>([]);
  const [incStudent, setIncStudent] = useState<DirectoryStudent | null>(null);
  const [incTitle, setIncTitle] = useState('');
  const [incType, setIncType] = useState('BULLYING');
  const [incSeverity, setIncSeverity] = useState('MODERATE');
  const [incLocation, setIncLocation] = useState('');
  const [incDesc, setIncDesc] = useState('');

  const [glcQueue, setGlcQueue] = useState<FormalIncident[]>([]);
  const [glcNotesMap, setGlcNotesMap] = useState<Record<number, string>>({});
  const [glcSettleMap, setGlcSettleMap] = useState<Record<number, string>>({});

  const [swcQueue, setSwcQueue] = useState<FormalIncident[]>([]);
  const [swcRecMap, setSwcRecMap] = useState<Record<number, string>>({});

  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [loggingAbsence, setLoggingAbsence] = useState(false);
  const [deletingAbsenceIds, setDeletingAbsenceIds] = useState<Record<number, boolean>>({});
  const [loggingMoodFlag, setLoggingMoodFlag] = useState(false);
  const [creatingObs, setCreatingObs] = useState(false);
  const [creatingConcern, setCreatingConcern] = useState(false);
  const [filingIncident, setFilingIncident] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadView = useCallback(
    async (view: TeacherView, quiet = false) => {
      if (quiet) setRefreshing(true);
      try {
        if (view === 'MONITORING') {
          const [clsRes, absRes, moodRes, obsRes] = await Promise.all([
            api.teacher.getClasses(),
            api.teacher.getAbsences(),
            api.teacher.getMoodFlags(),
            api.teacher.getObservations(),
          ]);
          const nextRoster = clsRes.roster || [];
          setClasses(clsRes.classes || []);
          setRoster(nextRoster);
          setAbsences(absRes.absences || []);
          setMoodFlags(moodRes.mood_flags || []);
          setObservations(obsRes.observations || []);
          if (nextRoster.length > 0) {
            const firstId = nextRoster[0].id;
            setAbsStudentId((prev) => prev || firstId);
            setMoodStudentId((prev) => prev || firstId);
          }
        } else if (view === 'CONCERNS') {
          const [mRes, eRes] = await Promise.all([
            api.concerns.getMine(),
            api.teacher.getEscalatedConcerns(),
          ]);
          setMyConcerns(mRes.concerns || []);
          setEscalatedConcerns(eRes.concerns || []);
        } else if (view === 'INCIDENT_FILE') {
          const res = await api.incidents.getMine();
          setMyIncidents(res.incidents || []);
        } else if (view === 'GLC' && canGLC) {
          const res = await api.incidents.getGLCQueue();
          setGlcQueue(res.incidents || []);
        } else if (view === 'SWC' && canSWC) {
          const res = await api.incidents.getSWCQueue();
          setSwcQueue(res.incidents || []);
        }
      } catch (err) {
        onErrorRef.current(
          err instanceof Error ? err.message : 'Unable to load faculty workspace data.'
        );
      } finally {
        setRefreshing(false);
      }
    },
    [canGLC, canSWC]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadView(activeView, false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeView, loadView]);

  const handleLogAbsence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!absStudentId || loggingAbsence) return;
    setLoggingAbsence(true);
    try {
      const res = await api.teacher.logAbsence({
        student_id: Number(absStudentId),
        absence_date: absDate,
        reason: absReason.trim(),
        is_excused: absExcused,
      });
      setAbsReason('');
      onSuccess(`Absence recorded (Current Student Tier: ${res.risk_level}).`);
      await loadView('MONITORING', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed logging absence.');
    } finally {
      setLoggingAbsence(false);
    }
  };

  const handleDeleteAbsence = async (id: number) => {
    if (deletingAbsenceIds[id]) return;
    setDeletingAbsenceIds((p) => ({ ...p, [id]: true }));
    try {
      await api.teacher.deleteAbsence(id);
      onSuccess('Absence entry removed.');
      await loadView('MONITORING', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed removing absence.');
    } finally {
      setDeletingAbsenceIds((p) => {
        const next = { ...p };
        delete next[id];
        return next;
      });
    }
  };

  const handleLogMoodFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moodStudentId || loggingMoodFlag) return;
    setLoggingMoodFlag(true);
    try {
      const res = await api.teacher.logMoodFlag({
        student_id: Number(moodStudentId),
        mood_selected: moodSelected,
        notes: moodNotes.trim(),
      });
      setMoodNotes('');
      onSuccess(`Observed mood flagged for Guidance review (${res.risk_level}).`);
      await loadView('MONITORING', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed flagging mood.');
    } finally {
      setLoggingMoodFlag(false);
    }
  };

  const handleCreateObs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingObs) return;
    if (!obsStudent || !obsDetails.trim()) {
      onError('Select a student and describe the behavioral observation.');
      return;
    }
    setCreatingObs(true);
    try {
      await api.teacher.createObservation({
        student_id: obsStudent.id,
        category: obsCategory,
        severity: obsSeverity,
        details: obsDetails.trim(),
      });
      setObsDetails('');
      setObsStudent(null);
      onSuccess('Observation logged cleanly.');
      await loadView('MONITORING', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed logging observation.');
    } finally {
      setCreatingObs(false);
    }
  };

  const handleCreateConcern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingConcern) return;
    if (!concStudent || !concDetails.trim()) {
      onError('Select a student and provide concern details.');
      return;
    }
    setCreatingConcern(true);
    try {
      const created = await api.concerns.create({
        subject_student_id: concStudent.id,
        category: concCategory,
        location: concLocation.trim(),
        observation_details: concDetails.trim(),
      });
      setConcStudent(null);
      setConcLocation('');
      setConcDetails('');
      onSuccess(`Informal concern sent to Grade-Pair Counselor (${created.tracking_code}).`);
      await loadView('CONCERNS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed submitting concern.');
    } finally {
      setCreatingConcern(false);
    }
  };

  const handleFileFormal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (filingIncident) return;
    if (!incStudent || !incTitle.trim() || !incDesc.trim()) {
      onError('Student, incident title, and description are required.');
      return;
    }
    setFilingIncident(true);
    try {
      const created = await api.incidents.fileFormal({
        student_id: incStudent.id,
        title: incTitle.trim(),
        incident_type: incType,
        severity: incSeverity,
        location: incLocation.trim() || 'Campus',
        description: incDesc.trim(),
      });
      setIncStudent(null);
      setIncTitle('');
      setIncLocation('');
      setIncDesc('');
      onSuccess(`Formal Incident filed (${created.reference_code} · 30 working-day SLA started).`);
      await loadView('INCIDENT_FILE', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed filing formal incident.');
    } finally {
      setFilingIncident(false);
    }
  };

  const handleGLCClassify = async (id: number, classification: 'MINOR' | 'MAJOR') => {
    setSubmittingId(id);
    try {
      await api.incidents.classifyByGLC(id, {
        classification,
        glc_notes: glcNotesMap[id] || `${classification} classification completed`,
        settlement_details:
          classification === 'MINOR' ? glcSettleMap[id] || 'Settled at GLC conference' : '',
        parent_contacted: true,
      });
      onSuccess(`Incident classified as ${classification}.`);
      await loadView('GLC', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed classifying incident.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSWCEvaluate = async (id: number) => {
    const rec = swcRecMap[id]?.trim();
    if (!rec) {
      onError('Enter SWC evaluation recommendation before forwarding to Principal.');
      return;
    }
    setSubmittingId(id);
    try {
      await api.incidents.evaluateBySWC(id, {
        swc_recommendation: rec,
        parent_contacted: true,
      });
      onSuccess('SWC recommendation forwarded for Principal Decision.');
      await loadView('SWC', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed submitting SWC evaluation.');
    } finally {
      setSubmittingId(null);
    }
  };

  const headerMeta: Record<
    TeacherView,
    { title: string; badge: string; subtitle: string; Icon: typeof Users }
  > = {
    MONITORING: {
      title: 'Class Monitoring & Advisory Log',
      badge: user.role === 'TEACHER' ? 'Advisory Roster Scoped' : 'Campus Oversight Access',
      subtitle:
        'Manage advised section rosters, absent-only attendance logs, ad-hoc observed mood flags, and behavioral observations.',
      Icon: Users,
    },
    CONCERNS: {
      title: 'Escalated Concerns & Informal Reports',
      badge: 'Counselor Escalation Pipeline',
      subtitle:
        'Review concerns escalated by Guidance and submit named informal welfare concerns for counselor triage.',
      Icon: Eye,
    },
    INCIDENT_FILE: {
      title: 'File Formal Incident',
      badge: '30 Working-Day SLA',
      subtitle:
        'Submit formal disciplinary incident reports routed directly to the Grade Level Coordinator queue.',
      Icon: AlertTriangle,
    },
    GLC: {
      title: 'GLC Review Queue',
      badge: user.glc_grade_level ? `GLC · Grade ${user.glc_grade_level}` : 'GLC Case Conference',
      subtitle:
        'Classify formal incidents as Minor (settled) or Major (escalated to SWC) with conflict-of-interest safeguards.',
      Icon: Scale,
    },
    SWC: {
      title: 'SWC Evaluation Queue',
      badge: user.swc_grade_level
        ? `SWC · Grade ${user.swc_grade_level}`
        : 'Student Welfare Committee',
      subtitle:
        'Evaluate escalated Major formal incidents and forward panel recommendations to the Office of the Principal.',
      Icon: Gavel,
    },
  };

  const meta = headerMeta[activeView];
  const HeaderIcon = meta.Icon;

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Header Banner */}
      <div className="duo-card overflow-hidden">
        <div className="bg-gradient-to-r from-[var(--up-gold-soft)] via-white to-[var(--up-green-soft)] p-6 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--up-green)] border-2 border-[var(--up-green-lip)] flex items-center justify-center text-white shrink-0 shadow-xs">
              <HeaderIcon className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-[28px] font-extrabold text-[var(--ink)] tracking-tight leading-tight">
                  {meta.title}
                </h1>
                <span className="inline-flex items-center px-3.5 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-2 border-[var(--up-gold)]">
                  {meta.badge}
                </span>
              </div>
              <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                {meta.subtitle}
              </p>
              <p className="text-base font-bold text-[var(--ink)]">
                {schoolShort} · {academicYear}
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

      {/* CLASS MONITORING: ROSTER & ABSENCES + MOOD FLAGS + BEHAVIORAL OBSERVATIONS */}
      {activeView === 'MONITORING' && (
        <div className="space-y-6">
          {/* Row 1: Roster & Absent-Only Logger */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleLogAbsence}
              className="xl:col-span-4 duo-card p-6 sm:p-7 space-y-4"
            >
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <CalendarX2 className="w-6 h-6 text-[var(--up-maroon)] shrink-0" />
                <span>Log Student Absence (Absent-Only)</span>
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                Only log absent students from your advised sections. Consecutive unexcused absences
                automatically flag Guidance.
              </p>

              <div>
                <label
                  htmlFor="abs-student"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Advisee *
                </label>
                <select
                  id="abs-student"
                  required
                  value={absStudentId}
                  onChange={(e) => setAbsStudentId(Number(e.target.value))}
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                >
                  {roster.length === 0 && <option value="">No assigned advisees</option>}
                  {roster.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.last_name}, {s.first_name} (G{s.grade_level} {s.section_name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="abs-date"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Absence Date *
                </label>
                <input
                  id="abs-date"
                  type="date"
                  required
                  value={absDate}
                  onChange={(e) => setAbsDate(e.target.value)}
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="abs-reason"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Reason / Notes
                </label>
                <input
                  id="abs-reason"
                  type="text"
                  value={absReason}
                  onChange={(e) => setAbsReason(e.target.value)}
                  placeholder="e.g., No parent excuse note received"
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                />
              </div>

              <label className="min-h-[48px] flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 border-[var(--border)] bg-[var(--canvas)] text-base font-bold text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={absExcused}
                  onChange={(e) => setAbsExcused(e.target.checked)}
                  className="w-5 h-5 rounded border-stone-400 accent-[var(--up-green)] shrink-0"
                />
                <span>Excused Absence (Medical / Guardian Verified)</span>
              </label>

              <button
                type="submit"
                disabled={!absStudentId || loggingAbsence}
                className="duo-btn duo-btn-maroon w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
              >
                {loggingAbsence ? 'Recording Absence...' : 'Record Absence'}
              </button>
            </form>

            <div className="xl:col-span-8 space-y-6">
              <div className="duo-card p-6 sm:p-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl font-extrabold text-[var(--ink)]">
                    Advisory Sections (
                    {classes.map((c) => `G${c.grade_level} ${c.section_name}`).join(', ') || 'None'}
                    )
                  </h2>
                  <span className="px-3.5 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                    {roster.length} {roster.length === 1 ? 'student' : 'students'}
                  </span>
                </div>

                {roster.length === 0 ? (
                  <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                    No active students found in your assigned advisory sections.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border-2 border-[var(--border)]">
                    <table className="w-full text-base">
                      <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)]">
                        <tr>
                          <th className="py-4 px-4 text-left">Student ID</th>
                          <th className="py-4 px-4 text-left">Name</th>
                          <th className="py-4 px-4 text-left">Section</th>
                          <th className="py-4 px-4 text-left">RA 10173 Consent</th>
                          <th className="py-4 px-4 text-right">30d Absences</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {roster.map((s) => (
                          <tr key={s.id} className="hover:bg-[var(--canvas)]/60">
                            <td className="py-4 px-4 font-mono text-base font-semibold text-[var(--ink-muted)] whitespace-nowrap">
                              {s.student_id_number}
                            </td>
                            <td className="py-4 px-4 font-extrabold text-[var(--ink)]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span>
                                  {s.first_name} {s.last_name}
                                </span>
                                {s.has_unreviewed_flags && (
                                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border border-[var(--up-maroon-border)] text-[13px] font-extrabold">
                                    Flagged
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-4 px-4 font-semibold text-[var(--ink)] whitespace-nowrap">
                              G{s.grade_level} {s.section_name}
                            </td>
                            <td className="py-4 px-4">
                              <span
                                className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                                  s.consent_status === 'GIVEN'
                                    ? 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]'
                                    : 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]'
                                }`}
                              >
                                {s.consent_status} {s.student_assent ? '· Assent ✓' : ''}
                              </span>
                            </td>
                            <td className="py-4 px-4 text-right font-black tabular-nums text-[var(--ink)]">
                              {s.absence_count_30d}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="duo-card p-6 sm:p-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl font-extrabold text-[var(--ink)]">
                    Recent Advisory Absence Logs
                  </h2>
                  <span className="px-3.5 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                    {absences.length} logged
                  </span>
                </div>

                {absences.length === 0 ? (
                  <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-6 text-center text-[17px] text-[var(--ink-muted)]">
                    No absence entries logged yet.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                    {absences.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5 text-base">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-[var(--ink)]">
                              {a.absence_date}
                            </span>
                            <span className="font-extrabold text-[var(--ink)]">
                              {a.student
                                ? `${a.student.first_name} ${a.student.last_name}`
                                : `Student #${a.student_id}`}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[13px] font-extrabold border ${
                                a.is_excused
                                  ? 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]'
                                  : 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]'
                              }`}
                            >
                              {a.is_excused ? 'Excused' : 'Unexcused'}
                            </span>
                          </div>
                          {a.reason && (
                            <p className="text-[17px] text-[var(--ink-muted)]">{a.reason}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(deletingAbsenceIds[a.id])}
                          onClick={() => void handleDeleteAbsence(a.id)}
                          aria-label={`Delete absence entry on ${a.absence_date}`}
                          title="Delete Absence Entry"
                          className="duo-btn duo-btn-outline min-h-[48px] min-w-[48px] px-3 text-[var(--up-maroon)]"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Quick Mood Flag */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleLogMoodFlag}
              className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4"
            >
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <Smile className="w-6 h-6 text-[var(--up-green)] shrink-0" />
                <span>Ad-Hoc Observed Mood Flag</span>
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                Flag noticeable affective shifts (Sad, Angry, Anxious) during homeroom to alert
                Guidance Counselors early.
              </p>

              <div>
                <label
                  htmlFor="mood-flag-student"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Advisee *
                </label>
                <select
                  id="mood-flag-student"
                  required
                  value={moodStudentId}
                  onChange={(e) => setMoodStudentId(Number(e.target.value))}
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                >
                  {roster.length === 0 && <option value="">No assigned advisees</option>}
                  {roster.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.last_name}, {s.first_name} (G{s.grade_level} {s.section_name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-base font-bold text-[var(--ink)] mb-2">
                  Observed Affective State
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {(['HAPPY', 'OKAY', 'SAD', 'ANGRY', 'ANXIOUS'] as const).map((m) => {
                    const selected = moodSelected === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setMoodSelected(m)}
                        className={`duo-btn flex-1 min-w-[112px] min-h-[48px] px-4 py-2 text-base font-extrabold whitespace-nowrap ${
                          selected ? 'duo-btn-gold' : 'duo-btn-outline'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="mood-flag-notes"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Context / Classroom Notes
                </label>
                <textarea
                  id="mood-flag-notes"
                  rows={3}
                  value={moodNotes}
                  onChange={(e) => setMoodNotes(e.target.value)}
                  placeholder="Brief objective note on observed behavior..."
                  className="w-full min-h-[96px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={!moodStudentId || loggingMoodFlag}
                className="duo-btn duo-btn-green w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
              >
                {loggingMoodFlag ? 'Submitting Flag...' : 'Submit Observed Mood Flag'}
              </button>
            </form>

            <div className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-[var(--ink)]">
                  Recent Mood Flags Logged
                </h2>
                <span className="px-3.5 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                  {moodFlags.length} logged
                </span>
              </div>

              {moodFlags.length === 0 ? (
                <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                  No observed mood flags recorded yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {moodFlags.map((mf) => (
                    <div
                      key={mf.id}
                      className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-base font-extrabold text-[var(--ink)]">
                          {mf.student
                            ? `${mf.student.first_name} ${mf.student.last_name}`
                            : `Student #${mf.student_id}`}
                        </span>
                        <span
                          className={`px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                            MOOD_BADGE_MAP[mf.mood_selected] ||
                            'bg-stone-100 text-stone-800 border-stone-300'
                          }`}
                        >
                          {mf.mood_selected}
                        </span>
                      </div>
                      <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                        {mf.notes || 'No extra classroom notes added.'}
                      </p>
                      <div className="font-mono text-sm font-semibold text-[var(--ink-muted)]">
                        {mf.check_date}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Behavioral Observations */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleCreateObs}
              className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4"
            >
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Log Behavioral Observation
              </h2>

              <StudentDirectoryPicker
                selectedId={obsStudent?.id ?? null}
                onSelect={setObsStudent}
                label="Select Student Observed *"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="obs-category"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Observation Category
                  </label>
                  <select
                    id="obs-category"
                    value={obsCategory}
                    onChange={(e) => setObsCategory(e.target.value)}
                    className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  >
                    <option value="SOCIAL_WITHDRAWAL">Social Withdrawal</option>
                    <option value="AGGRESSION">Aggression</option>
                    <option value="ACADEMIC_DROP">Academic Drop</option>
                    <option value="DISRUPTIVE">Disruptive Conduct</option>
                    <option value="DISTRESS">Emotional Distress</option>
                    <option value="POSITIVE_GROWTH">Positive Growth (0 risk)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="obs-severity"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Severity
                  </label>
                  <select
                    id="obs-severity"
                    value={obsSeverity}
                    onChange={(e) => setObsSeverity(e.target.value)}
                    className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  >
                    <option value="MILD">Mild</option>
                    <option value="MODERATE">Moderate</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="obs-details"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Objective Narrative *
                </label>
                <textarea
                  id="obs-details"
                  rows={3}
                  value={obsDetails}
                  onChange={(e) => setObsDetails(e.target.value)}
                  placeholder="Objective narrative of behavior..."
                  className="w-full min-h-[108px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={creatingObs}
                className="duo-btn duo-btn-maroon w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
              >
                {creatingObs ? 'Recording Observation...' : 'Record Observation'}
              </button>
            </form>

            <div className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-[var(--ink)]">
                  My Logged Behavioral Observations
                </h2>
                <span className="px-3.5 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                  {observations.length} logged
                </span>
              </div>

              {observations.length === 0 ? (
                <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                  No behavioral observations recorded yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {observations.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-base font-extrabold text-[var(--ink)]">
                          {o.student
                            ? `${o.student.first_name} ${o.student.last_name}`
                            : `Student #${o.student_id}`}
                        </span>
                        <span className="px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border border-[var(--up-gold)]">
                          {o.category} · {o.severity}
                        </span>
                      </div>
                      <p className="text-[17px] text-[var(--ink)] leading-relaxed">{o.details}</p>
                      <div className="font-mono text-sm font-semibold text-[var(--ink-muted)]">
                        {o.observation_date}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ESCALATED CONCERNS & INFORMAL CONCERN SUBMISSION */}
      {activeView === 'CONCERNS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-6 space-y-6">
            <form onSubmit={handleCreateConcern} className="duo-card p-6 sm:p-7 space-y-4">
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <Flag className="w-6 h-6 text-[var(--up-green)] shrink-0" />
                <span>Submit Named Informal Concern to Guidance</span>
              </h2>

              <StudentDirectoryPicker
                selectedId={concStudent?.id ?? null}
                onSelect={setConcStudent}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="teacher-conc-cat"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Concern Category
                  </label>
                  <select
                    id="teacher-conc-cat"
                    value={concCategory}
                    onChange={(e) => setConcCategory(e.target.value)}
                    className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  >
                    <option value="WELFARE">Student Welfare</option>
                    <option value="BULLYING">Suspected Bullying</option>
                    <option value="ABSENTEEISM">Attendance / Home Concern</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="teacher-conc-loc"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Location
                  </label>
                  <input
                    id="teacher-conc-loc"
                    type="text"
                    value={concLocation}
                    onChange={(e) => setConcLocation(e.target.value)}
                    placeholder="e.g., Homeroom, Hallway"
                    className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="teacher-conc-details"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Details for Guidance Review *
                </label>
                <textarea
                  id="teacher-conc-details"
                  rows={4}
                  value={concDetails}
                  onChange={(e) => setConcDetails(e.target.value)}
                  placeholder="Details for Grade-Pair Counselor review..."
                  className="w-full min-h-[120px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={creatingConcern}
                className="duo-btn duo-btn-green w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
              >
                {creatingConcern ? 'Submitting Concern...' : 'Submit Concern to Counselor'}
              </button>
            </form>

            <div className="duo-card p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-[var(--ink)]">
                  My Submitted Concerns
                </h2>
                <span className="px-3.5 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                  {myConcerns.length}
                </span>
              </div>

              {myConcerns.length === 0 ? (
                <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-6 text-center text-[17px] text-[var(--ink-muted)]">
                  You have not submitted any informal concerns yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {myConcerns.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-base font-extrabold text-[var(--ink)]">
                          {c.tracking_code}
                        </span>
                        <span className="px-3 py-1 rounded-full text-[13px] font-extrabold bg-white border border-[var(--border)] text-[var(--ink)]">
                          {c.status}
                        </span>
                      </div>
                      <div className="text-base font-bold text-[var(--ink)]">
                        {c.subject_student_name} · {c.category}
                      </div>
                      <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                        {c.observation_details}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <Eye className="w-6 h-6 text-[var(--up-maroon)] shrink-0" />
                <span>Escalated Advisory Concerns from Guidance</span>
              </h2>
              <span className="px-3.5 py-1 rounded-full bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] text-[13px] font-extrabold text-[var(--up-gold-ink)] tabular-nums">
                {escalatedConcerns.length} assigned
              </span>
            </div>

            {escalatedConcerns.length === 0 ? (
              <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                No counselor escalations assigned to your advisory.
              </div>
            ) : (
              <div className="space-y-4">
                {escalatedConcerns.map((rpt) => (
                  <div
                    key={rpt.id}
                    className="rounded-2xl border-2 border-[var(--up-gold)] bg-[var(--up-gold-soft)]/50 p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-lg font-extrabold text-[var(--ink)]">
                        {rpt.subject_student_name} · {rpt.category}
                      </span>
                      <span className="px-3 py-1 rounded-xl bg-white border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                        {rpt.tracking_code}
                      </span>
                    </div>

                    <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                      {rpt.observation_details}
                    </p>

                    {rpt.gc_notes && (
                      <div className="bg-white border-2 border-[var(--up-gold)] rounded-xl p-4 text-[17px] text-[var(--ink)] leading-relaxed">
                        <strong className="font-extrabold">Counselor Directive:</strong>{' '}
                        {rpt.gc_notes}
                      </div>
                    )}

                    <div className="inline-flex items-center px-3.5 py-1.5 rounded-full text-sm font-extrabold border bg-white border-[var(--border)] text-[var(--ink)]">
                      {rpt.reporter_disclosed
                        ? `Disclosed Reporter: ${rpt.reporter_name || 'Provided'} (${
                            rpt.reporter_email || 'on file'
                          })`
                        : 'Reporter Identity Protected (Withheld by Guidance)'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FILE FORMAL INCIDENT */}
      {activeView === 'INCIDENT_FILE' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleFileFormal}
            className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4"
          >
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <ShieldAlert className="w-6 h-6 text-[var(--up-maroon)] shrink-0" />
                <span>File Formal Disciplinary Incident</span>
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] mt-1 leading-relaxed">
                Routed directly to the Grade Level Coordinator (GLC) for classification with a 30
                working-day SLA.
              </p>
            </div>

            <StudentDirectoryPicker
              selectedId={incStudent?.id ?? null}
              onSelect={setIncStudent}
            />

            <div>
              <label
                htmlFor="inc-title"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Incident Title *
              </label>
              <input
                id="inc-title"
                type="text"
                required
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                placeholder="Brief factual summary"
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="inc-type"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Incident Type
                </label>
                <select
                  id="inc-type"
                  value={incType}
                  onChange={(e) => setIncType(e.target.value)}
                  className="w-full min-h-[48px] text-base px-3 py-2.5 rounded-xl border-2 bg-white"
                >
                  <option value="BULLYING">Bullying</option>
                  <option value="PHYSICAL_VIOLENCE">Physical Violence</option>
                  <option value="WEAPON_THREAT">Weapon Threat</option>
                  <option value="VERBAL_THREAT">Verbal Threat</option>
                  <option value="ACADEMIC_DISHONESTY">Academic Dishonesty</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="inc-severity"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Severity
                </label>
                <select
                  id="inc-severity"
                  value={incSeverity}
                  onChange={(e) => setIncSeverity(e.target.value)}
                  className="w-full min-h-[48px] text-base px-3 py-2.5 rounded-xl border-2 bg-white"
                >
                  <option value="MINOR_CONCERN">Minor Concern</option>
                  <option value="MODERATE">Moderate</option>
                  <option value="SEVERE">Severe</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="inc-location"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Location
                </label>
                <input
                  id="inc-location"
                  type="text"
                  value={incLocation}
                  onChange={(e) => setIncLocation(e.target.value)}
                  placeholder="Room / Area"
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="inc-desc"
                className="block text-base font-bold text-[var(--ink)] mb-1.5"
              >
                Detailed Factual Report *
              </label>
              <textarea
                id="inc-desc"
                required
                rows={4}
                value={incDesc}
                onChange={(e) => setIncDesc(e.target.value)}
                placeholder="Detailed factual report of the incident..."
                className="w-full min-h-[120px] text-base px-4 py-3 rounded-xl border-2 bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={filingIncident}
              className="duo-btn duo-btn-maroon w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
            >
              {filingIncident ? 'Filing Formal Incident...' : 'Submit Formal Incident to GLC'}
            </button>
          </form>

          <div className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Formal Incidents Filed by You
              </h2>
              <span className="px-3.5 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                {myIncidents.length} filed
              </span>
            </div>

            {myIncidents.length === 0 ? (
              <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                No formal incidents filed by your account yet.
              </div>
            ) : (
              <div className="space-y-4 max-h-[640px] overflow-y-auto pr-1">
                {myIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-3 py-1 rounded-xl bg-white border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                        {inc.reference_code}
                      </span>
                      <span
                        className={`px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                          INCIDENT_STATUS_BADGE[inc.status] ||
                          'bg-stone-100 text-stone-800 border-stone-300'
                        }`}
                      >
                        {inc.status}
                      </span>
                    </div>
                    <div className="text-lg font-extrabold text-[var(--ink)]">{inc.title}</div>
                    <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                      {inc.description}
                    </p>
                    <div className="text-sm font-bold text-[var(--ink-muted)] flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                      <span>
                        Student:{' '}
                        {inc.student
                          ? `${inc.student.first_name} ${inc.student.last_name}`
                          : `#${inc.student_id}`}
                      </span>
                      <span
                        className={`tabular-nums ${
                          inc.is_overdue ? 'text-[var(--up-maroon)]' : 'text-[var(--up-green)]'
                        }`}
                      >
                        SLA: {inc.working_days_remaining} working days left
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* GLC REVIEW QUEUE */}
      {activeView === 'GLC' && canGLC && (
        <div className="duo-card p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Grade Level Coordinator — Formal Incident Queue
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] mt-0.5">
                Co-GLC safeguard prevents filers from reviewing or classifying their own filed
                reports.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] text-[13px] font-extrabold text-[var(--up-gold-ink)]">
              <ClipboardCheck className="w-4 h-4" />
              <span>{glcQueue.length} in queue</span>
            </div>
          </div>

          {glcQueue.length === 0 ? (
            <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
              No formal incidents currently assigned to the GLC review queue.
            </div>
          ) : (
            <div className="space-y-5">
              {glcQueue.map((inc) => {
                const awaiting = inc.status === 'FILED' || inc.status === 'GLC_REVIEW';
                const isSelfFiled = inc.filed_by_id === user.id;
                return (
                  <div
                    key={inc.id}
                    className="rounded-2xl border-2 border-[var(--border)] bg-white p-6 space-y-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="px-3 py-1 rounded-xl bg-[var(--canvas)] border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                          {inc.reference_code}
                        </span>
                        <h3 className="text-xl font-extrabold text-[var(--ink)]">{inc.title}</h3>
                        <span
                          className={`px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                            INCIDENT_STATUS_BADGE[inc.status] ||
                            'bg-stone-100 text-stone-800 border-stone-300'
                          }`}
                        >
                          {inc.status}
                        </span>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-[13px] font-extrabold tabular-nums border ${
                          inc.is_overdue
                            ? 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]'
                            : 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]'
                        }`}
                      >
                        {inc.working_days_remaining} working days SLA remaining
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-5 space-y-2 text-[17px] text-[var(--ink)]">
                      <div>
                        <strong className="font-extrabold">Student:</strong>{' '}
                        {inc.student
                          ? `${inc.student.first_name} ${inc.student.last_name} (G${inc.grade_level})`
                          : `Grade ${inc.grade_level}`}{' '}
                        · <strong className="font-extrabold">Filed By:</strong>{' '}
                        {inc.filed_by
                          ? `${inc.filed_by.first_name} ${inc.filed_by.last_name}`
                          : `#${inc.filed_by_id}`}
                      </div>
                      <p className="leading-relaxed">{inc.description}</p>
                    </div>

                    {awaiting &&
                      (isSelfFiled ? (
                        <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-4 text-base font-bold text-[var(--up-gold-ink)]">
                          Conflict-of-Interest Lock: You filed this incident—a co-GLC must classify
                          it.
                        </div>
                      ) : (
                        <div className="space-y-4 pt-3 border-t-2 border-[var(--border)]">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label
                                htmlFor={`glc-notes-${inc.id}`}
                                className="block text-base font-bold text-[var(--ink)] mb-1.5"
                              >
                                GLC Conference Notes
                              </label>
                              <input
                                id={`glc-notes-${inc.id}`}
                                type="text"
                                placeholder="GLC conference notes..."
                                value={glcNotesMap[inc.id] || ''}
                                onChange={(e) =>
                                  setGlcNotesMap((p) => ({ ...p, [inc.id]: e.target.value }))
                                }
                                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`glc-settle-${inc.id}`}
                                className="block text-base font-bold text-[var(--ink)] mb-1.5"
                              >
                                Settlement / Restorative Details (if Minor)
                              </label>
                              <input
                                id={`glc-settle-${inc.id}`}
                                type="text"
                                placeholder="Restorative settlement details..."
                                value={glcSettleMap[inc.id] || ''}
                                onChange={(e) =>
                                  setGlcSettleMap((p) => ({ ...p, [inc.id]: e.target.value }))
                                }
                                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-3">
                            <button
                              type="button"
                              disabled={submittingId === inc.id}
                              onClick={() => void handleGLCClassify(inc.id, 'MINOR')}
                              className="duo-btn duo-btn-green min-h-[48px] px-5 py-2.5 text-base font-extrabold"
                            >
                              Classify MINOR &amp; Mark Settled
                            </button>
                            <button
                              type="button"
                              disabled={submittingId === inc.id}
                              onClick={() => void handleGLCClassify(inc.id, 'MAJOR')}
                              className="duo-btn duo-btn-maroon min-h-[48px] px-5 py-2.5 text-base font-extrabold"
                            >
                              Classify MAJOR &rarr; Escalate to SWC
                            </button>
                          </div>
                        </div>
                      ))}

                    {!awaiting && inc.glc_notes && (
                      <div className="rounded-2xl bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] p-4 text-base text-[var(--up-green)]">
                        <strong className="font-extrabold">GLC Classification ({inc.classification}):</strong>{' '}
                        {inc.glc_notes}
                        {inc.settlement_details ? ` · Settlement: ${inc.settlement_details}` : ''}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SWC EVALUATION QUEUE */}
      {activeView === 'SWC' && canSWC && (
        <div className="duo-card p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Student Welfare Committee (SWC) — Major Incident Evaluation
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] mt-0.5">
                Review GLC-escalated Major incidents and submit committee recommendations to the
                Principal.
              </p>
            </div>
            <span className="px-3.5 py-1.5 rounded-full bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] text-[13px] font-extrabold text-[var(--up-maroon)] tabular-nums">
              {swcQueue.length} in queue
            </span>
          </div>

          {swcQueue.length === 0 ? (
            <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
              No escalated Major incidents currently awaiting SWC evaluation.
            </div>
          ) : (
            <div className="space-y-5">
              {swcQueue.map((inc) => {
                const isSelfFiled = inc.filed_by_id === user.id;
                return (
                  <div
                    key={inc.id}
                    className="rounded-2xl border-2 border-[var(--border)] bg-white p-6 space-y-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="px-3 py-1 rounded-xl bg-[var(--canvas)] border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                          {inc.reference_code}
                        </span>
                        <h3 className="text-xl font-extrabold text-[var(--ink)]">{inc.title}</h3>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                          INCIDENT_STATUS_BADGE[inc.status] ||
                          'bg-stone-100 text-stone-800 border-stone-300'
                        }`}
                      >
                        {inc.status}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-5 space-y-2.5 text-[17px] text-[var(--ink)]">
                      <div>
                        <strong className="font-extrabold">Subject Student:</strong>{' '}
                        {inc.student
                          ? `${inc.student.first_name} ${inc.student.last_name} (G${inc.grade_level})`
                          : `Grade ${inc.grade_level}`}
                      </div>
                      <p className="leading-relaxed">{inc.description}</p>
                      {inc.glc_notes && (
                        <div className="rounded-xl bg-white border border-[var(--border)] p-3.5">
                          <strong className="font-extrabold">GLC Findings:</strong> {inc.glc_notes}
                        </div>
                      )}
                    </div>

                    {inc.status === 'SWC_EVALUATION' &&
                      (isSelfFiled ? (
                        <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-4 text-base font-bold text-[var(--up-gold-ink)]">
                          Conflict-of-Interest Lock: You filed this incident—another SWC member must
                          submit the panel evaluation.
                        </div>
                      ) : (
                        <div className="space-y-3 pt-2 border-t-2 border-[var(--border)]">
                          <label
                            htmlFor={`swc-rec-${inc.id}`}
                            className="block text-base font-bold text-[var(--ink)]"
                          >
                            SWC Panel Findings &amp; Recommended Action
                          </label>
                          <textarea
                            id={`swc-rec-${inc.id}`}
                            rows={3}
                            placeholder="Enter SWC panel findings and recommended disciplinary/restorative action..."
                            value={swcRecMap[inc.id] || ''}
                            onChange={(e) =>
                              setSwcRecMap((p) => ({ ...p, [inc.id]: e.target.value }))
                            }
                            className="w-full min-h-[96px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                          />
                          <button
                            type="button"
                            disabled={submittingId === inc.id}
                            onClick={() => void handleSWCEvaluate(inc.id)}
                            className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-2.5 text-base font-extrabold"
                          >
                            Submit SWC Recommendation &rarr; Principal Review
                          </button>
                        </div>
                      ))}

                    {inc.swc_recommendation && (
                      <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-4 text-base text-[var(--up-gold-ink)]">
                        <strong className="font-extrabold">SWC Recommendation:</strong>{' '}
                        {inc.swc_recommendation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
