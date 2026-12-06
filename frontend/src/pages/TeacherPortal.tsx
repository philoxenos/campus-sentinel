import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarX2,
  ClipboardCheck,
  Eye,
  Flag,
  Gavel,
  Scale,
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
import { StudentDirectoryPicker } from '../components/StudentDirectoryPicker';

interface TeacherPortalProps {
  user: User;
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type Tab = 'ROSTER' | 'MOOD' | 'CONCERNS' | 'INCIDENTS' | 'GLC' | 'SWC';

export function TeacherPortal({ user, onSuccess, onError }: TeacherPortalProps) {
  const [tab, setTab] = useState<Tab>('ROSTER');

  // Advisory Roster & Absences (Scoped strictly to Adviser's own classes)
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
  const [absDate, setAbsDate] = useState(new Date().toISOString().slice(0, 10));
  const [absReason, setAbsReason] = useState('');
  const [absExcused, setAbsExcused] = useState(false);

  // Teacher Quick Mood Flags (Ad-hoc)
  const [moodFlags, setMoodFlags] = useState<TeacherMoodFlag[]>([]);
  const [moodStudentId, setMoodStudentId] = useState<number | ''>('');
  const [moodSelected, setMoodSelected] = useState('SAD');
  const [moodNotes, setMoodNotes] = useState('');

  // Behavioral Observations & Informal Concerns
  const [observations, setObservations] = useState<BehavioralObservation[]>([]);
  const [obsStudent, setObsStudent] = useState<DirectoryStudent | null>(null);
  const [obsCategory, setObsCategory] = useState('SOCIAL_WITHDRAWAL');
  const [obsSeverity, setObsSeverity] = useState('MILD');
  const [obsDetails, setObsDetails] = useState('');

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
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadTab = useCallback(async (active: Tab) => {
    try {
      if (active === 'ROSTER') {
        const [clsRes, absRes] = await Promise.all([api.teacher.getClasses(), api.teacher.getAbsences()]);
        setClasses(clsRes.classes || []);
        setRoster(clsRes.roster || []);
        setAbsences(absRes.absences || []);
        if (clsRes.roster?.length) {
          const firstId = clsRes.roster[0].id;
          setAbsStudentId((prev) => prev || firstId);
        }
      } else if (active === 'MOOD') {
        const [clsRes, moodRes] = await Promise.all([api.teacher.getClasses(), api.teacher.getMoodFlags()]);
        setRoster(clsRes.roster || []);
        setMoodFlags(moodRes.mood_flags || []);
        if (clsRes.roster?.length) {
          const firstId = clsRes.roster[0].id;
          setMoodStudentId((prev) => prev || firstId);
        }
      } else if (active === 'CONCERNS') {
        const [oRes, mRes, eRes] = await Promise.all([
          api.teacher.getObservations(),
          api.concerns.getMine(),
          api.teacher.getEscalatedConcerns(),
        ]);
        setObservations(oRes.observations || []);
        setMyConcerns(mRes.concerns || []);
        setEscalatedConcerns(eRes.concerns || []);
      } else if (active === 'INCIDENTS') {
        const res = await api.incidents.getMine();
        setMyIncidents(res.incidents || []);
      } else if (active === 'GLC' && user.is_glc) {
        const res = await api.incidents.getGLCQueue();
        setGlcQueue(res.incidents || []);
      } else if (active === 'SWC' && user.is_swc_member) {
        const res = await api.incidents.getSWCQueue();
        setSwcQueue(res.incidents || []);
      }
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Unable to load teacher data.');
    }
  }, [user.is_glc, user.is_swc_member]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTab(tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadTab]);

  const handleLogAbsence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!absStudentId) return;
    try {
      const res = await api.teacher.logAbsence({
        student_id: Number(absStudentId),
        absence_date: absDate,
        reason: absReason.trim(),
        is_excused: absExcused,
      });
      setAbsReason('');
      onSuccess(`Absence recorded (Current Student Tier: ${res.risk_level}).`);
      await loadTab('ROSTER');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed logging absence.');
    }
  };

  const handleDeleteAbsence = async (id: number) => {
    try {
      await api.teacher.deleteAbsence(id);
      onSuccess('Absence entry removed.');
      await loadTab('ROSTER');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed removing absence.');
    }
  };

  const handleLogMoodFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moodStudentId) return;
    try {
      const res = await api.teacher.logMoodFlag({
        student_id: Number(moodStudentId),
        mood_selected: moodSelected,
        notes: moodNotes.trim(),
      });
      setMoodNotes('');
      onSuccess(`Observed mood flagged for Guidance review (${res.risk_level}).`);
      await loadTab('MOOD');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed flagging mood.');
    }
  };

  const handleCreateObs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!obsStudent || !obsDetails.trim()) {
      onError('Select a student and describe the behavioral observation.');
      return;
    }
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
      await loadTab('CONCERNS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed logging observation.');
    }
  };

  const handleCreateConcern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concStudent || !concDetails.trim()) {
      onError('Select a student and provide concern details.');
      return;
    }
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
      await loadTab('CONCERNS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed submitting concern.');
    }
  };

  const handleFileFormal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incStudent || !incTitle.trim() || !incDesc.trim()) {
      onError('Student, incident title, and description are required.');
      return;
    }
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
      await loadTab('INCIDENTS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed filing formal incident.');
    }
  };

  const handleGLCClassify = async (id: number, classification: 'MINOR' | 'MAJOR') => {
    try {
      await api.incidents.classifyByGLC(id, {
        classification,
        glc_notes: glcNotesMap[id] || `${classification} classification completed`,
        settlement_details: classification === 'MINOR' ? (glcSettleMap[id] || 'Settled at GLC conference') : '',
        parent_contacted: true,
      });
      onSuccess(`Incident classified as ${classification}.`);
      await loadTab('GLC');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed classifying incident.');
    }
  };

  const handleSWCEvaluate = async (id: number) => {
    const rec = swcRecMap[id]?.trim();
    if (!rec) {
      onError('Enter SWC evaluation recommendation before forwarding to Principal.');
      return;
    }
    try {
      await api.incidents.evaluateBySWC(id, { swc_recommendation: rec, parent_contacted: true });
      onSuccess('SWC recommendation forwarded for Principal Decision.');
      await loadTab('SWC');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed submitting SWC evaluation.');
    }
  };

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-white via-emerald-50/50 to-teal-50/40 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Faculty &amp; Advisory Workbench</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Advisory Roster Scoped · Absence-Only Logging &amp; Escalation Pipelines
          </p>
        </div>

        <nav className="flex flex-wrap gap-2">
          {[
            { id: 'ROSTER' as Tab, label: 'Advisory Roster & Absences', icon: Users },
            { id: 'MOOD' as Tab, label: 'Quick Mood Flag', icon: Smile },
            { id: 'CONCERNS' as Tab, label: 'Observations & Concerns', icon: Flag },
            { id: 'INCIDENTS' as Tab, label: 'Formal Incidents', icon: AlertTriangle },
            ...(user.is_glc ? [{ id: 'GLC' as Tab, label: 'GLC Case Conference', icon: Scale }] : []),
            ...(user.is_swc_member ? [{ id: 'SWC' as Tab, label: 'SWC Panel Review', icon: Gavel }] : []),
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Advisory Roster & Absence-Only Logger */}
      {tab === 'ROSTER' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleLogAbsence} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarX2 className="w-4 h-4 text-amber-600" />
              Log Student Absence (Absent-Only)
            </h2>
            <p className="text-[11px] text-slate-500">
              Only log absent students from your advised sections. 3+ consecutive school-day unexcused absences auto-flag Guidance.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Advisee *</label>
              <select
                required
                value={absStudentId}
                onChange={(e) => setAbsStudentId(Number(e.target.value))}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Absence Date *</label>
              <input
                type="date"
                required
                value={absDate}
                onChange={(e) => setAbsDate(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason / Notes</label>
              <input
                type="text"
                value={absReason}
                onChange={(e) => setAbsReason(e.target.value)}
                placeholder="e.g., No parent excuse note received"
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={absExcused}
                onChange={(e) => setAbsExcused(e.target.checked)}
                className="rounded border-slate-300"
              />
              Excused Absence (Medical / Guardian Verified)
            </label>
            <button
              type="submit"
              disabled={!absStudentId}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Record Absence
            </button>
          </form>

          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                My Advisory Sections ({classes.map((c) => `G${c.grade_level} ${c.section_name}`).join(', ') || 'None'})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-2 text-left">Student ID</th>
                      <th className="py-2 text-left">Name</th>
                      <th className="py-2 text-left">Section</th>
                      <th className="py-2 text-left">RA 10173 Consent</th>
                      <th className="py-2 text-right">30d Absences</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {roster.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 font-mono text-slate-500">{s.student_id_number}</td>
                        <td className="py-2 font-semibold text-slate-800">
                          {s.first_name} {s.last_name}
                          {s.has_unreviewed_flags && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">Flagged</span>
                          )}
                        </td>
                        <td className="py-2">G{s.grade_level} {s.section_name}</td>
                        <td className="py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${s.consent_status === 'GIVEN'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                              }`}
                          >
                            {s.consent_status} {s.student_assent ? '· Assent ✓' : ''}
                          </span>
                        </td>
                        <td className="py-2 text-right font-bold tabular-nums">{s.absence_count_30d}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Recent Advisory Absence Logs</h3>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {absences.map((a) => (
                  <div key={a.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-bold text-slate-700 mr-2">{a.absence_date}</span>
                      <span className="font-semibold text-slate-900">
                        {a.student ? `${a.student.first_name} ${a.student.last_name}` : `Student #${a.student_id}`}
                      </span>
                      <span className="ml-2 text-slate-500">{a.is_excused ? '(Excused)' : '(Unexcused)'} · {a.reason}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAbsence(a.id)}
                      className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                      title="Delete Absence Entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Teacher Quick Mood Flag */}
      {tab === 'MOOD' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleLogMoodFlag} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Ad-Hoc Observed Mood Flag</h2>
            <p className="text-xs text-slate-500">
              Flag noticeable affective shifts (Sad, Angry, Anxious) during homeroom to alert Guidance Counselors early.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Advisee *</label>
              <select
                required
                value={moodStudentId}
                onChange={(e) => setMoodStudentId(Number(e.target.value))}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
              >
                {roster.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.last_name}, {s.first_name} (G{s.grade_level} {s.section_name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Observed Affective State</label>
              <div className="grid grid-cols-5 gap-2">
                {(['HAPPY', 'OKAY', 'SAD', 'ANGRY', 'ANXIOUS'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMoodSelected(m)}
                    className={`py-2 rounded-lg text-[11px] font-bold border cursor-pointer ${moodSelected === m ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Context / Classroom Notes</label>
              <textarea
                rows={3}
                value={moodNotes}
                onChange={(e) => setMoodNotes(e.target.value)}
                placeholder="Brief objective note on observed behavior..."
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
              />
            </div>
            <button
              type="submit"
              disabled={!moodStudentId}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Submit Observed Mood Flag
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">Recent Mood Flags Logged</h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {moodFlags.map((mf) => (
                <div key={mf.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {mf.student ? `${mf.student.first_name} ${mf.student.last_name}` : `Student #${mf.student_id}`}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                      {mf.mood_selected}
                    </span>
                  </div>
                  <p className="text-slate-600">{mf.notes || 'No extra notes'}</p>
                  <div className="text-[10px] text-slate-400">{mf.check_date}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Observations, Informal Concerns & Counselor Escalations */}
      {tab === 'CONCERNS' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleCreateObs} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900">Log Behavioral Observation</h2>
              <StudentDirectoryPicker selectedId={obsStudent?.id ?? null} onSelect={setObsStudent} />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={obsCategory}
                  onChange={(e) => setObsCategory(e.target.value)}
                  className="text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="SOCIAL_WITHDRAWAL">Social Withdrawal</option>
                  <option value="AGGRESSION">Aggression</option>
                  <option value="ACADEMIC_DROP">Academic Drop</option>
                  <option value="DISRUPTIVE">Disruptive Conduct</option>
                  <option value="DISTRESS">Emotional Distress</option>
                  <option value="POSITIVE_GROWTH">Positive Growth (0 risk)</option>
                </select>
                <select
                  value={obsSeverity}
                  onChange={(e) => setObsSeverity(e.target.value)}
                  className="text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="MILD">Mild</option>
                  <option value="MODERATE">Moderate</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={obsDetails}
                onChange={(e) => setObsDetails(e.target.value)}
                placeholder="Objective narrative of behavior..."
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
              />
              <button type="submit" className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer">
                Record Observation
              </button>
            </form>

            <form onSubmit={handleCreateConcern} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900">Submit Named Informal Concern to Guidance</h2>
              <StudentDirectoryPicker selectedId={concStudent?.id ?? null} onSelect={setConcStudent} />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={concCategory}
                  onChange={(e) => setConcCategory(e.target.value)}
                  className="text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="WELFARE">Student Welfare</option>
                  <option value="BULLYING">Suspected Bullying</option>
                  <option value="ABSENTEEISM">Attendance / Home Concern</option>
                  <option value="OTHER">Other</option>
                </select>
                <input
                  type="text"
                  value={concLocation}
                  onChange={(e) => setConcLocation(e.target.value)}
                  placeholder="Location"
                  className="text-sm px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <textarea
                rows={3}
                value={concDetails}
                onChange={(e) => setConcDetails(e.target.value)}
                placeholder="Details for Grade-Pair Counselor review..."
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
              />
              <button type="submit" className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
                Submit Concern to Counselor
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Eye className="w-4 h-4 text-indigo-600" />
                Escalated Advisory Concerns from Guidance
              </h3>
              {escalatedConcerns.length === 0 ? (
                <p className="text-xs text-slate-400">No counselor escalations assigned to your advisory.</p>
              ) : (
                <div className="space-y-2.5">
                  {escalatedConcerns.map((rpt) => (
                    <div key={rpt.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{rpt.subject_student_name} · {rpt.category}</span>
                        <span className="font-mono text-slate-500">{rpt.tracking_code}</span>
                      </div>
                      <p className="text-slate-700">{rpt.observation_details}</p>
                      {rpt.gc_notes && (
                        <div className="bg-white border border-amber-200 rounded p-2 text-slate-800">
                          <strong>Counselor Directive:</strong> {rpt.gc_notes}
                        </div>
                      )}
                      <div className="text-[11px] font-semibold">
                        {rpt.reporter_disclosed
                          ? `Disclosed Reporter: ${rpt.reporter_name || 'Provided'} (${rpt.reporter_email || 'on file'})`
                          : 'Reporter Identity Protected (Withheld by Guidance)'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">My Logged Observations &amp; Concerns ({observations.length + myConcerns.length})</h3>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {observations.map((o) => (
                  <div key={`obs-${o.id}`} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
                    <span className="font-semibold text-slate-900">
                      {o.student ? `${o.student.first_name} ${o.student.last_name}` : `Student #${o.student_id}`}
                    </span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-medium text-indigo-700">{o.category} ({o.severity})</span>
                    <p className="text-slate-600 mt-0.5">{o.details}</p>
                  </div>
                ))}
                {myConcerns.map((c) => (
                  <div key={`conc-${c.id}`} className="rounded-lg border border-slate-100 bg-white p-2.5 text-xs">
                    <span className="font-mono font-bold text-slate-500 mr-2">{c.tracking_code}</span>
                    <span className="font-semibold">{c.subject_student_name}</span> — {c.status}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Formal Incident Filing Tab */}
      {tab === 'INCIDENTS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleFileFormal} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">File Formal Disciplinary Incident (PMP 5.10)</h2>
            <p className="text-xs text-slate-500">
              Routed directly to Grade Level Coordinator (GLC) for classification with a 30 working-day SLA.
            </p>
            <StudentDirectoryPicker selectedId={incStudent?.id ?? null} onSelect={setIncStudent} />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Incident Title *</label>
              <input
                type="text"
                required
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                placeholder="Brief formal summary"
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={incType}
                onChange={(e) => setIncType(e.target.value)}
                className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
              >
                <option value="BULLYING">Bullying</option>
                <option value="PHYSICAL_VIOLENCE">Physical Violence</option>
                <option value="WEAPON_THREAT">Weapon Threat</option>
                <option value="VERBAL_THREAT">Verbal Threat</option>
                <option value="ACADEMIC_DISHONESTY">Academic Dishonesty</option>
                <option value="OTHER">Other</option>
              </select>
              <select
                value={incSeverity}
                onChange={(e) => setIncSeverity(e.target.value)}
                className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
              >
                <option value="MINOR_CONCERN">Minor Concern</option>
                <option value="MODERATE">Moderate</option>
                <option value="SEVERE">Severe</option>
              </select>
              <input
                type="text"
                value={incLocation}
                onChange={(e) => setIncLocation(e.target.value)}
                placeholder="Location"
                className="text-xs px-2.5 py-2 rounded-lg border border-slate-200"
              />
            </div>
            <textarea
              required
              rows={4}
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
              placeholder="Detailed factual report of the incident..."
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer">
              Submit Formal Incident to GLC
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">Formal Incidents Filed by You</h3>
            <div className="space-y-3 max-h-[460px] overflow-y-auto">
              {myIncidents.map((inc) => (
                <div key={inc.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">{inc.reference_code}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 font-semibold">{inc.status}</span>
                  </div>
                  <div className="font-bold text-slate-800">{inc.title}</div>
                  <p className="text-slate-600">{inc.description}</p>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1">
                    <span>Student: {inc.student ? `${inc.student.first_name} ${inc.student.last_name}` : `#${inc.student_id}`}</span>
                    <span className="tabular-nums">SLA: {inc.working_days_remaining} working days left</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Flagged GLC Queue */}
      {tab === 'GLC' && user.is_glc && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Grade Level Coordinator — Formal Incident Queue</h2>
              <p className="text-xs text-slate-500">Co-GLC safeguard prevents filers from reviewing their own filed reports.</p>
            </div>
            <ClipboardCheck className="w-5 h-5 text-indigo-600" />
          </div>

          <div className="space-y-4">
            {glcQueue.map((inc) => {
              const awaiting = inc.status === 'FILED' || inc.status === 'GLC_REVIEW';
              const isSelfFiled = inc.filed_by_id === user.id;
              return (
                <div key={inc.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">{inc.reference_code}</span>
                      <span className="text-sm font-bold text-slate-900">{inc.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">{inc.status}</span>
                    </div>
                    <span className={`text-xs font-semibold tabular-nums ${inc.is_overdue ? 'text-rose-600' : 'text-slate-600'}`}>
                      {inc.working_days_remaining} working days SLA remaining
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    <strong>Student:</strong> {inc.student ? `${inc.student.first_name} ${inc.student.last_name} (G${inc.grade_level})` : `Grade ${inc.grade_level}`} ·{' '}
                    <strong>Filed By:</strong> {inc.filed_by ? `${inc.filed_by.first_name} ${inc.filed_by.last_name}` : `#${inc.filed_by_id}`}
                  </div>
                  <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg">{inc.description}</p>

                  {awaiting && (
                    isSelfFiled ? (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                        Conflict-of-Interest Lock: You filed this incident—a co-GLC must classify it.
                      </div>
                    ) : (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="GLC Conference Notes..."
                            value={glcNotesMap[inc.id] || ''}
                            onChange={(e) => setGlcNotesMap((p) => ({ ...p, [inc.id]: e.target.value }))}
                            className="text-xs px-3 py-2 rounded-lg border border-slate-200"
                          />
                          <input
                            type="text"
                            placeholder="Settlement / Restorative Details (if Minor)..."
                            value={glcSettleMap[inc.id] || ''}
                            onChange={(e) => setGlcSettleMap((p) => ({ ...p, [inc.id]: e.target.value }))}
                            className="text-xs px-3 py-2 rounded-lg border border-slate-200"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleGLCClassify(inc.id, 'MINOR')}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Classify MINOR &amp; Mark Settled
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleGLCClassify(inc.id, 'MAJOR')}
                            className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Classify MAJOR &rarr; Escalate to SWC
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Flagged SWC Evaluation Queue */}
      {tab === 'SWC' && user.is_swc_member && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Student Welfare Committee (SWC) — Major Incident Evaluation</h2>
          <div className="space-y-4">
            {swcQueue.map((inc) => (
              <div key={inc.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold">{inc.reference_code} · {inc.title}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700">{inc.status}</span>
                </div>
                <p className="text-xs text-slate-700">{inc.description}</p>
                {inc.glc_notes && (
                  <p className="text-xs bg-slate-50 p-2 rounded border border-slate-200">
                    <strong>GLC Findings:</strong> {inc.glc_notes}
                  </p>
                )}
                {inc.status === 'SWC_EVALUATION' && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <textarea
                      rows={2}
                      placeholder="Enter SWC panel findings and recommended disciplinary/restorative action..."
                      value={swcRecMap[inc.id] || ''}
                      onChange={(e) => setSwcRecMap((p) => ({ ...p, [inc.id]: e.target.value }))}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSWCEvaluate(inc.id)}
                      className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Submit SWC Recommendation &rarr; Principal Review
                    </button>
                  </div>
                )}
                {inc.swc_recommendation && (
                  <div className="text-xs text-indigo-800 bg-indigo-50 p-2 rounded">
                    <strong>SWC Recommendation:</strong> {inc.swc_recommendation}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
