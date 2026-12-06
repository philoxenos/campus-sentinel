import { useState } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import type { ConsentRecord } from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';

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
  const { settings } = useSettings();
  const [submitting, setSubmitting] = useState(false);
  const portalTitle = settings.system_title?.trim() || 'this portal';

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
    <div className="min-h-[82vh] flex items-center justify-center p-4 sm:p-6 animate-fade-slide">
      <div className="duo-card w-full max-w-2xl overflow-hidden">
        <div className="px-6 py-5 bg-[var(--up-maroon)] text-white border-b-4 border-[var(--up-maroon-lip)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            {status === 'GIVEN' ? (
              <ShieldCheck className="w-7 h-7 text-[var(--up-gold)]" />
            ) : (
              <Lock className="w-7 h-7 text-[var(--up-gold)]" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-[26px] font-extrabold leading-tight">
              Student Privacy &amp; Family Consent
            </h1>
            <p className="text-base text-rose-100 truncate">{schoolName}</p>
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-5 text-[17px] text-[var(--ink)] leading-relaxed">
          {status !== 'GIVEN' ? (
            <>
              <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-5 space-y-2">
                <p className="text-lg font-extrabold text-[var(--up-gold-ink)]">
                  Parent or Guardian Consent Required ({status})
                </p>
                <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                  To protect student privacy and uphold national data privacy standards, {portalTitle} wellness,
                  Kudos Wall, Vent Space, and peer support features require signed parent or legal guardian consent
                  verified by the school registrar or Guidance Office.
                </p>
              </div>
              <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                Please ask your parent or guardian to submit the signed school consent form. Once recorded by your
                school administrator, your student workspace unlocks automatically.
              </p>
            </>
          ) : (
            <>
              <div className="rounded-2xl bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] p-4 text-[17px] text-[var(--up-green)] font-bold">
                Parent / Guardian Consent Verified ({consent?.given_by || 'Parent/Guardian'})
              </div>
              <div className="space-y-3 bg-[var(--canvas)] p-5 rounded-2xl border-2 border-[var(--border)]">
                <p className="text-lg font-extrabold text-[var(--ink)]">
                  Your Rights &amp; How {portalTitle} Protects You:
                </p>
                <ul className="list-disc pl-6 space-y-2.5 text-[17px] text-[var(--ink)] leading-relaxed">
                  <li>
                    <strong>Wellness is Not Punitive:</strong> Your mood logs and Vent Space reflections are read only by
                    your assigned Grade-Level Guidance Counselor to offer support—never used as disciplinary evidence.
                  </li>
                  <li>
                    <strong>Safety Routing:</strong> If a Kudos post contains distressing or harmful words, it is quietly
                    routed to your Guidance Counselor privately instead of posting publicly.
                  </li>
                  <li>
                    <strong>Named Concerns:</strong> Concern reports identify your account to your Guidance Counselor,
                    but your identity is never shared with teachers unless you explicitly consent.
                  </li>
                </ul>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={handleRecordAssent}
                className="duo-btn duo-btn-green w-full min-h-[54px] px-6 py-3 text-lg font-extrabold"
              >
                {submitting ? 'Recording Student Assent...' : 'I Understand & Give My Student Assent'}
              </button>
            </>
          )}

          <div className="pt-3 border-t-2 border-[var(--border)] flex justify-end">
            <button
              type="button"
              onClick={onLogout}
              className="duo-btn duo-btn-outline min-h-[48px] px-5 py-2.5 text-base"
            >
              <LogOut className="w-5 h-5" />
              <span>Sign Out</span>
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

export function FeatureDisclosureBanner({
  title,
  body,
  accepted,
  onAccept,
}: FeatureDisclosureBannerProps) {
  if (accepted) return null;
  return (
    <div className="duo-card bg-[var(--up-gold-soft)] border-[var(--up-gold)] p-5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="text-lg font-extrabold text-[var(--ink)] flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-[var(--up-green)] shrink-0" />
          <span>{title}</span>
        </div>
        <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">{body}</p>
      </div>
      <button
        type="button"
        onClick={onAccept}
        className="duo-btn duo-btn-maroon shrink-0 min-h-[48px] px-5 py-2.5 text-base font-extrabold"
      >
        Acknowledge Notice
      </button>
    </div>
  );
}
