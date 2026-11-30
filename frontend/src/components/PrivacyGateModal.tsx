import { useState } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import type { ConsentRecord } from '../types';
import { api } from '../services/api';

interface PrivacyGateModalProps {
  consent: ConsentRecord | null;
  schoolName: string;
  onAssentGranted: (record: ConsentRecord) => void;
  onLogout: () => void;
  onError: (msg: string) => void;
}

export function PrivacyGateModal({
  consent,
  schoolName,
  onAssentGranted,
  onLogout,
  onError,
}: PrivacyGateModalProps) {
  const [submitting, setSubmitting] = useState(false);

  const status = consent?.status || 'PENDING';
  const assentDone = Boolean(consent?.student_assent);

  if (status === 'GIVEN' && assentDone) {
    return null;
  }

  const handleRecordAssent = async () => {
    setSubmitting(true);
    try {
      const res = await api.student.recordAssent();
      onAssentGranted(res.consent_record);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to record student assent.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center p-4 animate-fade-slide">
      <div className="w-full max-w-xl rounded-2xl bg-white/95 backdrop-blur-sm border border-indigo-100 shadow-2xl overflow-hidden">
        <div className="px-6 py-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-900 text-white flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-white/10">
            {status === 'GIVEN' ? <ShieldCheck className="w-6 h-6 text-emerald-300" /> : <Lock className="w-6 h-6 text-amber-300" />}
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Data Privacy Notice &amp; RA 10173 Gate</h1>
            <p className="text-xs text-slate-300">{schoolName}</p>
          </div>
        </div>

        <div className="p-6 space-y-4 text-sm text-slate-700 leading-relaxed">
          {status !== 'GIVEN' ? (
            <>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-amber-950 text-xs space-y-1.5">
                <p className="font-bold">Parental / Guardian Consent Required ({status})</p>
                <p>
                  Under the Data Privacy Act of 2012 (Republic Act No. 10173), Campus Sentinel wellness,
                  Kudos Wall, Vent Space, and peer support features require signed parent or legal guardian
                  consent verified by the school registrar or Guidance Office.
                </p>
              </div>
              <p className="text-xs text-slate-500">
                Please have your parent or guardian submit the signed institutional consent form. Once recorded by
                the System Administrator, your student workspace unlocks automatically.
              </p>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-emerald-900 text-xs">
                <strong>Parental Consent Verified</strong> ({consent?.given_by || 'Parent/Guardian'} · {consent?.notice_version || 'v1.0-RA10173'})
              </div>
              <div className="space-y-2 text-xs text-slate-600 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <p className="font-semibold text-slate-900">Your Rights &amp; How Campus Sentinel Protects You:</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong>Wellness is Not Punitive:</strong> Your mood logs and Vent Space reflections are read only by your
                    assigned Grade-Level Guidance Counselor to offer support—never used as disciplinary evidence.
                  </li>
                  <li>
                    <strong>Safety Routing:</strong> If a Kudos post contains distressing or harmful words, it is quietly routed
                    to your Guidance Counselor privately instead of posting publicly.
                  </li>
                  <li>
                    <strong>Named Concerns:</strong> Concern reports identify your account to your Guidance Counselor, but your
                    identity is never shared with teachers unless you explicitly consent.
                  </li>
                </ul>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={handleRecordAssent}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Recording Student Assent...' : 'I Understand & Give My Student Assent'}
              </button>
            </>
          )}

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface FeatureDisclosureBannerProps {
  title: string;
  body: string;
  accepted: boolean;
  onAccept: () => void;
}

export function FeatureDisclosureBanner({ title, body, accepted, onAccept }: FeatureDisclosureBannerProps) {
  if (accepted) return null;
  return (
    <div className="rounded-xl bg-sky-50 border border-sky-200 p-4 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1">
        <div className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-sky-600" />
          {title}
        </div>
        <p className="text-xs text-sky-800 leading-relaxed">{body}</p>
      </div>
      <button
        type="button"
        onClick={onAccept}
        className="shrink-0 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
      >
        Acknowledge Notice
      </button>
    </div>
  );
}
