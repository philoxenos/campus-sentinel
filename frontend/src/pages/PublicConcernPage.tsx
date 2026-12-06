import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Mail,
  MapPin,
  PhoneCall,
  Search,
  ShieldAlert,
} from 'lucide-react';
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
  const [tracked, setTracked] = useState<{
    tracking_code: string;
    status: string;
    category: string;
    created_at: string;
  } | null>(null);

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
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-7 animate-fade-slide">
        <header className="duo-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <CampusLogo size={56} animated className="shrink-0" />
            <div>
              <h1 className="text-2xl sm:text-[30px] font-extrabold text-[var(--ink)] leading-tight">
                {settings.school_short_name ? `${settings.school_short_name} ` : ''}Safety Hotlines &amp; Concern Portal
              </h1>
              <p className="text-[17px] text-[var(--ink-muted)]">
                {settings.school_name || 'School Student Safety & Counseling Desk'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToLogin}
            className="duo-btn duo-btn-outline min-h-[48px] px-5 py-2.5 text-base shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Back to Portal Sign-In</span>
          </button>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Intake Policy or Form + Status Tracker */}
          <div className="lg:col-span-7 space-y-6">
            {!publicEnabled ? (
              <div className="duo-card p-6 sm:p-8 space-y-5">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] text-[var(--up-maroon)] flex items-center justify-center shrink-0">
                    <Lock className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-extrabold text-[var(--ink)]">
                      Signed-In School Reporting Active
                    </h2>
                    <p className="text-[17px] text-[var(--ink-muted)] mt-1">
                      Verified Google Sign-In is required to submit student or peer concerns online.
                    </p>
                  </div>
                </div>
                <p className="text-[17px] text-[var(--ink)] leading-relaxed bg-[var(--canvas)] p-5 rounded-2xl border-2 border-[var(--border)]">
                  To protect students and ensure accountable care, anonymous web submissions are currently turned off.
                  Students, teachers, and staff submit concerns from inside their authenticated portal, with reporter
                  confidentiality safeguarded by the Guidance Counselor. Parents and community members may also reach
                  the Guidance Office directly using the campus contact details on this page.
                </p>
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="duo-btn duo-btn-green min-h-[52px] px-6 py-3 text-base font-extrabold"
                >
                  Sign In with School Google Account
                </button>
              </div>
            ) : (
              <div className="duo-card p-6 sm:p-8 space-y-5">
                <h2 className="text-2xl font-extrabold text-[var(--ink)]">
                  Community &amp; Family Concern Intake
                </h2>

                {issuedCode && (
                  <div className="rounded-2xl bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] p-4 text-[17px] text-[var(--up-green)] flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
                    <span>
                      Concern submitted to the Guidance triage queue. Reference code:{' '}
                      <strong className="font-mono font-extrabold">{issuedCode}</strong>
                    </span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="pub-student" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                        Student Concerned *
                      </label>
                      <input
                        id="pub-student"
                        type="text"
                        required
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        placeholder="Full name of student"
                        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="pub-grade" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                        Grade Level (7–12)
                      </label>
                      <select
                        id="pub-grade"
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      >
                        <option value="">Unspecified / Triage</option>
                        {[7, 8, 9, 10, 11, 12].map((g) => (
                          <option key={g} value={g}>
                            Grade {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="pub-reporter" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                        Your Name
                      </label>
                      <input
                        id="pub-reporter"
                        type="text"
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder="Optional / Guardian name"
                        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="pub-relation" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                        Relationship
                      </label>
                      <input
                        id="pub-relation"
                        type="text"
                        value={reporterRelation}
                        onChange={(e) => setReporterRelation(e.target.value)}
                        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="pub-contact" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                        Contact Email / Phone
                      </label>
                      <input
                        id="pub-contact"
                        type="text"
                        value={reporterContact}
                        onChange={(e) => setReporterContact(e.target.value)}
                        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="pub-category" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                        Category *
                      </label>
                      <select
                        id="pub-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      >
                        <option value="BULLYING">Bullying / Harassment</option>
                        <option value="WELFARE">Emotional / Welfare Check</option>
                        <option value="ABSENTEEISM">Home / Attendance Concern</option>
                        <option value="SAFETY">Physical Safety</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pub-location" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                        Location
                      </label>
                      <input
                        id="pub-location"
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="e.g., Campus Gate, Hallway"
                        className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="pub-details" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                      Details *
                    </label>
                    <textarea
                      id="pub-details"
                      required
                      rows={4}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="Describe observed facts clearly..."
                      className="w-full min-h-[120px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="duo-btn duo-btn-maroon min-h-[52px] px-6 py-3 text-base font-extrabold"
                  >
                    {submitting ? 'Submitting...' : 'Submit External Concern'}
                  </button>
                </form>
              </div>
            )}

            {/* Sanitized Tracking Code Lookup */}
            <div className="duo-card p-6 sm:p-8 space-y-4">
              <h2 className="text-2xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <Search className="w-6 h-6 text-[var(--up-maroon)] shrink-0" />
                <span>Track Submitted Concern Status</span>
              </h2>
              <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  aria-label="Concern Tracking Code"
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value.toUpperCase())}
                  placeholder="Enter tracking code (e.g., CON-XXXX)"
                  className="flex-1 min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white font-mono"
                />
                <button
                  type="submit"
                  className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-2.5 text-base font-extrabold shrink-0"
                >
                  Check Status
                </button>
              </form>
              {tracked && (
                <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4 text-[17px] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-mono font-extrabold text-[var(--ink)]">{tracked.tracking_code}</span>
                    <span className="mx-2.5 text-[var(--border-lip)]">|</span>
                    <span className="text-[var(--ink-muted)] font-medium">{tracked.category}</span>
                  </div>
                  <span className="px-3.5 py-1 rounded-full bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] text-sm font-extrabold border-2 border-[var(--up-gold)]">
                    {tracked.status}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Consolidated Dynamic Hotline Panel */}
          <aside className="lg:col-span-5 space-y-6">
            <div className="duo-card border-[var(--up-maroon-border)] bg-[var(--up-maroon-soft)] p-6 sm:p-7 space-y-4">
              <div className="flex items-center gap-2.5 text-[var(--up-maroon)]">
                <ShieldAlert className="w-6 h-6 shrink-0" />
                <h2 className="text-2xl font-extrabold">Immediate Safety &amp; Crisis Hotlines</h2>
              </div>
              <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                If there is an active threat, medical crisis, or immediate safety danger on campus, contact emergency
                responders directly:
              </p>

              <div className="space-y-3 pt-1">
                <div className="rounded-2xl bg-white border-2 border-[var(--up-maroon-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-extrabold text-[var(--ink)]">National Emergency</div>
                    <div className="text-sm font-semibold text-[var(--ink-muted)]">Police · Fire · Medical</div>
                  </div>
                  <span className="font-mono font-extrabold text-xl text-[var(--up-maroon)] tabular-nums">
                    {settings.emergency_national || 'Local Emergency Services'}
                  </span>
                </div>

                <div className="rounded-2xl bg-white border-2 border-[var(--up-gold)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-extrabold text-[var(--ink)]">Campus Security</div>
                    <div className="text-sm font-semibold text-[var(--ink-muted)]">On-Site Security Post</div>
                  </div>
                  <span className="font-mono font-extrabold text-lg text-[var(--ink)] tabular-nums break-words">
                    {settings.emergency_campus_security || 'Campus Security Desk'}
                  </span>
                </div>

                <div className="rounded-2xl bg-white border-2 border-[var(--up-green-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-extrabold text-[var(--ink)]">Crisis Mental Health</div>
                    <div className="text-sm font-semibold text-[var(--ink-muted)]">24/7 Crisis Support</div>
                  </div>
                  <span className="font-mono font-extrabold text-lg text-[var(--up-green)] tabular-nums break-words">
                    {settings.emergency_crisis_hotline || '24/7 Crisis Hotline'}
                  </span>
                </div>
              </div>
            </div>

            <div className="duo-card p-6 sm:p-7 space-y-3">
              <h3 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2">
                <PhoneCall className="w-5 h-5 text-[var(--up-green)] shrink-0" />
                <span>Guidance &amp; Counseling Office</span>
              </h3>
              {settings.guidance_office_location && (
                <p className="text-[17px] text-[var(--ink)] flex items-start gap-2.5">
                  <MapPin className="w-5 h-5 text-[var(--up-maroon)] shrink-0 mt-1" />
                  <span>{settings.guidance_office_location}</span>
                </p>
              )}
              {settings.guidance_office_email && (
                <p className="text-[17px] text-[var(--ink)] flex items-center gap-2.5">
                  <Mail className="w-5 h-5 text-[var(--up-green)] shrink-0" />
                  <a
                    href={`mailto:${settings.guidance_office_email}`}
                    className="font-bold text-[var(--up-maroon)] underline underline-offset-4 hover:text-[var(--up-maroon-hover)] break-all"
                  >
                    {settings.guidance_office_email}
                  </a>
                </p>
              )}
              {!settings.guidance_office_location && !settings.guidance_office_email && (
                <p className="text-[17px] text-[var(--ink-muted)]">
                  Contact the school administration office for Guidance Counseling hours.
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
