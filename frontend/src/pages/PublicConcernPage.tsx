import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Mail, MapPin, PhoneCall, Search, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';
import { CampusLogo } from '../components/CampusLogo';

interface PublicConcernPageProps {
  onBackToLogin: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function PublicConcernPage({ onBackToLogin, onSuccess, onError }: PublicConcernPageProps) {
  const { settings } = useSettings();
  const publicEnabled = settings.allow_public_submissions === 'true';

  const [subjectName, setSubjectName] = useState('');
  const [gradeLevel, setGradeLevel] = useState<string>('');
  const [reporterName, setReporterName] = useState('');
  const [reporterRelation, setReporterRelation] = useState('Parent/Guardian');
  const [reporterContact, setReporterContact] = useState('');
  const [category, setCategory] = useState('BULLYING');
  const [location, setLocation] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);

  const [trackCode, setTrackCode] = useState('');
  const [tracked, setTracked] = useState<{ tracking_code: string; status: string; category: string; created_at: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim() || !details.trim()) {
      onError('Student name and concern details are required.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.publicPortal.submitConcern({
        subject_student_name: subjectName.trim(),
        subject_grade_level: gradeLevel ? Number(gradeLevel) : null,
        reporter_name: reporterName.trim(),
        reporter_relationship: reporterRelation,
        reporter_contact: reporterContact.trim(),
        category,
        location: location.trim(),
        observation_details: details.trim(),
      });
      setIssuedCode(res.tracking_code);
      setSubjectName('');
      setDetails('');
      onSuccess(`Submitted! Save tracking code ${res.tracking_code}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to submit concern.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackCode.trim()) return;
    try {
      const res = await api.publicPortal.trackConcern(trackCode.trim());
      setTracked(res);
    } catch (err) {
      setTracked(null);
      onError(err instanceof Error ? err.message : 'Tracking code not found.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <CampusLogo size={40} />
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {settings.school_short_name || 'Institutional'} Safety Hotlines &amp; Concern Portal
              </h1>
              <p className="text-xs text-slate-500">{settings.school_name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Portal Sign-In
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Intake Policy or Form */}
          <div className="lg:col-span-2 space-y-6">
            {!publicEnabled ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
                <div className="flex items-center gap-2.5 text-slate-900">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold">Named Institutional Reporting Active</h2>
                    <p className="text-xs text-slate-500">
                      Authenticated Google Sign-In is required to submit peer or teacher concerns.
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-200">
                  In accordance with campus child-protection protocols and RA 10173 accountability standards, unauthenticated
                  anonymous web submissions are turned off. Students and staff report concerns transparently from inside their
                  authenticated Campus Sentinel portal—with strict reporter confidentiality enforced by your Guidance Counselor.
                  External parents or community members may also reach the Guidance Office directly using the campus details on the right.
                </p>
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Sign In with Institutional Google Account
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                <h2 className="text-base font-bold text-slate-900">Community / External Concern Intake</h2>
                {issuedCode && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Concern submitted to the Guidance triage queue. Reference code: <strong className="font-mono">{issuedCode}</strong>
                    </span>
                  </div>
                )}
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Student Concerned *</label>
                      <input
                        type="text"
                        required
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        placeholder="Full name of student"
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Grade Level (7–12)</label>
                      <select
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="">Unspecified / Triage</option>
                        {[7, 8, 9, 10, 11, 12].map((g) => (
                          <option key={g} value={g}>Grade {g}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Your Name</label>
                      <input
                        type="text"
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder="Optional / Guardian name"
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Relationship</label>
                      <input
                        type="text"
                        value={reporterRelation}
                        onChange={(e) => setReporterRelation(e.target.value)}
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Email/Phone</label>
                      <input
                        type="text"
                        value={reporterContact}
                        onChange={(e) => setReporterContact(e.target.value)}
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="BULLYING">Bullying / Harassment</option>
                        <option value="WELFARE">Emotional / Welfare Check</option>
                        <option value="ABSENTEEISM">Home / Attendance Concern</option>
                        <option value="SAFETY">Physical Safety</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Location</label>
                      <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="e.g., Campus Gate, Building Hall"
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Details *</label>
                    <textarea
                      required
                      rows={4}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="Describe observed facts clearly..."
                      className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    {submitting ? 'Submitting...' : 'Submit External Concern'}
                  </button>
                </form>
              </div>
            )}

            {/* Sanitized Tracking Code Lookup */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-500" />
                Track Submitted Concern Status
              </h3>
              <form onSubmit={handleTrack} className="flex gap-2">
                <input
                  type="text"
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value.toUpperCase())}
                  placeholder="Enter Tracking Code (e.g., CON-2026-A1B2)"
                  className="flex-1 text-sm px-3 py-2 rounded-lg border border-slate-200 font-mono"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  Check Status
                </button>
              </form>
              {tracked && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{tracked.tracking_code}</span>
                    <span className="mx-2 text-slate-300">|</span>
                    <span className="text-slate-600">{tracked.category}</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200">
                    {tracked.status}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Single Consolidated Dynamic Hotline Panel */}
          <div className="space-y-4">
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Immediate Safety &amp; Crisis Hotlines
              </div>
              <p className="text-xs text-rose-900/90 leading-relaxed">
                If there is an active threat, medical crisis, or immediate safety danger on campus, contact emergency services directly:
              </p>
              <div className="space-y-2.5 pt-1">
                <div className="rounded-xl bg-white border border-rose-200 p-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">National Emergency</div>
                    <div className="text-[11px] text-slate-500">Police, Fire, Medical</div>
                  </div>
                  <span className="font-mono font-bold text-sm text-rose-700 tabular-nums">
                    {settings.emergency_national || '911'}
                  </span>
                </div>

                <div className="rounded-xl bg-white border border-rose-200 p-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Campus Security</div>
                    <div className="text-[11px] text-slate-500">On-Site Security Post</div>
                  </div>
                  <span className="font-mono font-bold text-xs text-slate-800 tabular-nums">
                    {settings.emergency_campus_security}
                  </span>
                </div>

                <div className="rounded-xl bg-white border border-rose-200 p-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Crisis Mental Health</div>
                    <div className="text-[11px] text-slate-500">24/7 NCMH Crisis Hotline</div>
                  </div>
                  <span className="font-mono font-bold text-xs text-indigo-700 tabular-nums">
                    {settings.emergency_crisis_hotline}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
              <div className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <PhoneCall className="w-3.5 h-3.5 text-indigo-600" />
                Guidance &amp; Counseling Office
              </div>
              {settings.guidance_office_location && (
                <p className="text-xs text-slate-600 flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{settings.guidance_office_location}</span>
                </p>
              )}
              {settings.guidance_office_email && (
                <p className="text-xs text-slate-600 flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{settings.guidance_office_email}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
