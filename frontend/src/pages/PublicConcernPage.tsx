import React, { useState } from 'react';
import { 
  Shield, AlertTriangle, CheckCircle2, Phone, Search, 
  Lock, ArrowLeft, HeartHandshake, Sparkles 
} from 'lucide-react';
import { api } from '../services/api';
import { CampusLogo } from '../components/CampusLogo';

interface PublicConcernPageProps {
  onBackToApp: () => void;
  onShowToast: (message: string, type: 'error' | 'success' | 'warning', title?: string) => void;
}

export const PublicConcernPage: React.FC<PublicConcernPageProps> = ({ onBackToApp, onShowToast }) => {
  const [reporterType, setReporterType] = useState('BYSTANDER_ANONYMOUS');
  const [reporterContact, setReporterContact] = useState('');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().split('T')[0]);
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('BULLYING');
  const [urgency, setUrgency] = useState('ROUTINE');
  const [narrative, setNarrative] = useState('');

  // Result state
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Status Check state
  const [lookupCode, setLookupCode] = useState('');
  const [trackingResult, setTrackingResult] = useState<any | null>(null);
  const [trackingError, setTrackingError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!narrative.trim() || !location.trim()) {
      onShowToast('Please fill in the incident location and narrative description.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.submitPublicIncident({
        reporter_type: reporterType,
        reporter_contact: reporterContact,
        incident_date: incidentDate,
        location,
        category,
        urgency,
        narrative,
      });

      setSubmittedCode(res.tracking_code);
      onShowToast('Concern report submitted. Guidance counselors notified.', 'success', 'Report Filed');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to submit report', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    setTrackingError('');
    setTrackingResult(null);

    try {
      const res = await api.trackPublicIncident(lookupCode.trim().toUpperCase());
      setTrackingResult(res);
    } catch (err: any) {
      setTrackingError('No report found matching that tracking code.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-6 sm:py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        {/* Navigation & Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <button
            onClick={onBackToApp}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3.5 py-2 rounded-xl shadow-xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Portal</span>
          </button>
          <div className="flex items-center gap-2.5 text-xs text-slate-600 font-medium bg-white px-3.5 py-1.5 rounded-xl border border-slate-200 shadow-2xs">
            <CampusLogo className="w-5 h-5 shrink-0" />
            <span className="font-semibold text-slate-800">Campus Sentinel</span>
            <span className="text-slate-400">|</span>
            <span className="text-slate-500">Public Concern & Safety Portal</span>
          </div>
        </div>

        {/* Responsive 2-Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 8 columns: Urgent Banner, Incident Form & Status Lookup */}
          <div className="lg:col-span-8 space-y-6">
            {/* Emergency Notice Banner */}
            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 sm:p-5 text-rose-950 space-y-2 shadow-xs">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                <span>URGENT SAFETY NOTICE — ACTIVE EMERGENCIES</span>
              </div>
              <p className="text-xs leading-relaxed text-rose-900">
                This web portal is monitored during school hours. If there is an <strong>active threat, weapon sighting, or immediate violence occurring right now on campus</strong>, do not wait for this form:
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1 text-xs font-bold text-rose-800">
                <a
                  href="tel:+63289818500,4000"
                  className="flex items-center gap-1.5 bg-rose-200/70 hover:bg-rose-200 px-3 py-1.5 rounded-lg transition"
                >
                  <Phone className="w-3.5 h-3.5 text-rose-700" />
                  <span>Campus Security: (02) 8981-8500 loc. 4000</span>
                </a>
                <a
                  href="tel:911"
                  className="flex items-center gap-1.5 bg-rose-200/70 hover:bg-rose-200 px-3 py-1.5 rounded-lg transition"
                >
                  <Phone className="w-3.5 h-3.5 text-rose-700" />
                  <span>Emergency Services: 911</span>
                </a>
              </div>
            </div>

            {/* Submission Confirmation Card */}
            {submittedCode ? (
              <div className="bg-white rounded-2xl p-6 sm:p-8 border border-slate-200 shadow-md text-center space-y-5 animate-in fade-in duration-300">
                <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-slate-900">Concern Report Successfully Submitted</h2>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Your report has been securely routed to the UPIS Guidance Office and assigned counselor triage queue.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 max-w-xs mx-auto">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Your Tracking Code</div>
                  <div className="text-2xl font-mono font-black text-indigo-700 tracking-wider mt-1">
                    {submittedCode}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">Save this code to check the triage status anytime</div>
                </div>

                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <button
                    onClick={() => {
                      setSubmittedCode(null);
                      setNarrative('');
                      setLocation('');
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
                  >
                    Submit Another Report
                  </button>
                  <button
                    onClick={onBackToApp}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-xs transition"
                  >
                    Return to Campus Sentinel
                  </button>
                </div>
              </div>
            ) : (
              /* Public Report Form */
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-8 space-y-6">
                <div className="border-b border-slate-100 pb-4">
                  <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                    <Shield className="w-6 h-6 text-indigo-600 shrink-0" />
                    <span>File a Student Concern or Incident Report</span>
                  </h1>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Open to students, teachers, parents, and community members. You may report anonymously or provide contact details for counselor follow-up.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Your Identity / Role</label>
                      <select
                        value={reporterType}
                        onChange={(e) => setReporterType(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs bg-white"
                      >
                        <option value="BYSTANDER_ANONYMOUS">Anonymous Bystander / Student</option>
                        <option value="STUDENT">Student (Self / Peer)</option>
                        <option value="PARENT">Parent or Guardian</option>
                        <option value="TEACHER">Faculty / Staff Member</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Contact Email or Phone (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="Leave blank if reporting completely anonymously"
                        value={reporterContact}
                        onChange={(e) => setReporterContact(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Incident Date</label>
                      <input
                        type="date"
                        required
                        value={incidentDate}
                        onChange={(e) => setIncidentDate(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs"
                      />
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Campus Location</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Bldg B Restroom, Cafeteria, Courtyard"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs"
                      />
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Incident Category</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs bg-white"
                      >
                        <option value="BULLYING">Bullying / Peer Harassment</option>
                        <option value="PHYSICAL_VIOLENCE">Physical Violence / Fight</option>
                        <option value="WEAPON_THREAT">Weapon / Firearm Threat</option>
                        <option value="VERBAL_THREAT">Verbal / Online Threat</option>
                        <option value="SELF_HARM">Self-Harm or Mental Crisis</option>
                        <option value="SUBSTANCE">Substance / Vaping Concern</option>
                        <option value="OTHER">Other Behavioral Concern</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Perceived Urgency Level</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { id: 'ROUTINE', label: 'Routine', desc: 'Needs regular check-in' },
                        { id: 'ELEVATED', label: 'Elevated', desc: 'Priority follow-up' },
                        { id: 'CRITICAL_IMMEDIATE', label: 'Critical / Urgent', desc: 'Possible immediate danger' },
                      ].map(u => (
                        <button
                          type="button"
                          key={u.id}
                          onClick={() => setUrgency(u.id)}
                          className={`p-3 rounded-xl border text-left transition ${
                            urgency === u.id
                              ? u.id === 'CRITICAL_IMMEDIATE'
                                ? 'border-rose-600 bg-rose-50 ring-2 ring-rose-400'
                                : 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-400'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="font-bold text-slate-900">{u.label}</div>
                          <div className="text-[10px] text-slate-500">{u.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Detailed Narrative of Concern or Incident
                    </label>
                    <textarea
                      rows={5}
                      required
                      placeholder="Provide facts: what happened, students involved or witnessed, words spoken, physical signs..."
                      value={narrative}
                      onChange={(e) => setNarrative(e.target.value)}
                      className="w-full p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden resize-none text-xs"
                    />
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>
                      All reports are encrypted and held strictly under Republic Act 10173 (Data Privacy Act of 2012).
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition disabled:opacity-50"
                  >
                    {isSubmitting ? 'Submitting Report...' : 'Submit Incident / Concern Report'}
                  </button>
                </form>
              </div>
            )}

            {/* Status Tracker Box */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-sm">Check Status of a Previously Filed Report</h3>
              </div>

              <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Enter your Tracking Code (e.g. CS-2026-9041)"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  className="flex-1 text-xs p-2.5 rounded-xl border border-slate-200 uppercase font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl shadow-xs transition"
                >
                  Lookup
                </button>
              </form>

              {trackingError && <div className="text-xs text-rose-600">{trackingError}</div>}

              {trackingResult && (
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5 animate-in fade-in duration-200">
                  <div className="flex justify-between items-center font-bold">
                    <span className="font-mono text-indigo-700 text-sm">{trackingResult.tracking_code}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      trackingResult.status === 'SUBSTANTIATED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : trackingResult.status === 'INVESTIGATING'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-indigo-100 text-indigo-800'
                    }`}>
                      Status: {trackingResult.status}
                    </span>
                  </div>
                  <div className="text-slate-700">Category: <span className="font-medium">{trackingResult.category}</span></div>
                  <div className="text-slate-400 text-[10px]">
                    Filed on: {new Date(trackingResult.created_at).toLocaleString()}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right 4 columns: Aesthetic Support & Security Sidebar */}
          <div className="lg:col-span-4 space-y-6">
            {/* 1. Emergency Hotlines Card */}
            <div className="bg-white rounded-2xl border border-rose-200 shadow-xs p-5 space-y-4">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm border-b border-rose-100 pb-3">
                <Phone className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Emergency Quick-Dial Hotlines</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                If anyone is in immediate physical danger or needs acute crisis intervention, contact responders directly:
              </p>
              <div className="space-y-2.5">
                {/* 911 */}
                <a
                  href="tel:911"
                  className="flex items-center justify-between p-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 transition text-rose-900 group"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-xs flex items-center gap-1.5">
                      <span>National Emergency Services</span>
                    </div>
                    <div className="text-[11px] text-rose-700 font-medium">Police, Fire, Medical Response</div>
                  </div>
                  <span className="font-black text-sm font-mono bg-white px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 group-hover:bg-rose-600 group-hover:text-white transition">
                    911
                  </span>
                </a>

                {/* UPIS Campus Security */}
                <a
                  href="tel:+63289818500,4000"
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition text-slate-900 group"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-xs flex items-center gap-1.5">
                      <span>UPIS Campus Security Detachment</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium">Main Gate & Patrol Post</div>
                  </div>
                  <span className="font-bold text-xs font-mono bg-white px-2 py-1 rounded-lg border border-slate-200 text-slate-700 group-hover:bg-indigo-600 group-hover:text-white transition whitespace-nowrap">
                    (02) 8981-8500 loc. 4000
                  </span>
                </a>

                {/* NCMH Crisis Hotline */}
                <a
                  href="tel:1553"
                  className="flex items-center justify-between p-3 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 transition text-purple-950 group"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-xs flex items-center gap-1.5">
                      <span>NCMH Crisis Hotline</span>
                    </div>
                    <div className="text-[11px] text-purple-700 font-medium">Mental Health Support & Crisis Care</div>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-sm font-mono bg-white px-2.5 py-1 rounded-lg border border-purple-200 text-purple-700 group-hover:bg-purple-600 group-hover:text-white transition block">
                      1553
                    </span>
                    <span className="text-[10px] text-purple-600 font-mono mt-0.5 block">0917-899-USAP</span>
                  </div>
                </a>
              </div>
            </div>

            {/* 2. Confidentiality & Safe Reporting Card (RA 10173) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
              <div className="flex items-center gap-2 text-indigo-900 font-bold text-sm border-b border-slate-100 pb-3">
                <Lock className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Confidentiality & Safe Reporting (RA 10173)</span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Identity Protection Guarantee</span>
                  </div>
                  <p className="text-slate-500 leading-relaxed text-[11px]">
                    Reports filed under bystander/anonymous mode retain zero identifying telemetry or network logs. Protected under Republic Act 10173 (Data Privacy Act of 2012).
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <HeartHandshake className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Anti-Retaliation Policy</span>
                  </div>
                  <p className="text-slate-500 leading-relaxed text-[11px]">
                    UPIS enforces a strict anti-retaliation policy. Good-faith reporting of peer wellness concerns, safety risks, or harassment is protected under student conduct guidelines.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="font-bold text-slate-800 text-xs">What Happens Next?</div>
                  <div className="space-y-2 text-[11px]">
                    <div className="flex items-start gap-2.5">
                      <div className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0 text-[10px]">
                        1
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">Triage:</span>
                        <span className="text-slate-500 ml-1">Routed to guidance counselors with immediate priority categorization.</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <div className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0 text-[10px]">
                        2
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">Counselor Review:</span>
                        <span className="text-slate-500 ml-1">Assessed with early detection behavioral matrix and student welfare protocols.</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <div className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0 text-[10px]">
                        3
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">Action:</span>
                        <span className="text-slate-500 ml-1">Proactive mediation, confidential check-in, or parent support coordination.</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Campus Wellness Principles Card */}
            <div className="bg-linear-to-br from-indigo-950 via-indigo-900 to-slate-900 rounded-2xl p-5 text-white shadow-md space-y-3">
              <div className="flex items-center gap-3">
                <CampusLogo className="w-10 h-10 shrink-0" />
                <div>
                  <h4 className="font-black text-sm text-amber-300">UPIS Care & Community</h4>
                  <p className="text-[11px] text-indigo-200">University of the Philippines Integrated School</p>
                </div>
              </div>
              <p className="text-xs text-indigo-100 leading-relaxed italic">
                "Every student deserves a safe, nurturing space to learn and grow. When you speak up for yourself or a classmate, you help keep our campus a compassionate sanctuary for all."
              </p>
              <div className="pt-1 flex items-center gap-2 text-[10px] text-amber-200 font-medium border-t border-indigo-800/60 pt-2.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Guidance & Counseling Services Unit — UPIS High School</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
