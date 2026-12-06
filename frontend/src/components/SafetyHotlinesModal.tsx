import { Mail, MapPin, PhoneCall, ShieldAlert, X } from 'lucide-react';
import { useSettings } from '../contexts/SettingsContext';

interface SafetyHotlinesModalProps {
  open: boolean;
  onClose: () => void;
}

export function SafetyHotlinesModal({ open, onClose }: SafetyHotlinesModalProps) {
  const { settings } = useSettings();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="safety-hotlines-title"
        className="duo-card w-full max-w-2xl max-h-[92vh] overflow-y-auto animate-duo-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 bg-[var(--up-maroon)] text-white border-b-4 border-[var(--up-maroon-lip)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="min-w-0">
              <h2 id="safety-hotlines-title" className="text-2xl font-extrabold leading-tight">
                Emergency Safety &amp; Crisis Hotlines
              </h2>
              <p className="text-base text-rose-100 truncate">
                {settings.school_name || 'Campus Emergency Response'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety hotlines modal"
            className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center text-rose-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          <div className="rounded-2xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] p-4 text-[17px] text-[var(--ink)] leading-relaxed">
            If anyone on campus is experiencing an active physical threat, medical emergency, or immediate self-harm
            risk, contact emergency responders directly below rather than waiting for portal review.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border-2 border-[var(--up-maroon-border)] bg-[var(--up-maroon-soft)] p-4 space-y-1.5">
              <div className="text-sm font-extrabold uppercase tracking-wide text-[var(--up-maroon)]">
                National Emergency
              </div>
              <div className="font-mono text-2xl font-extrabold text-[var(--ink)] tabular-nums break-words">
                {settings.emergency_national || 'Local Emergency'}
              </div>
              <div className="text-base text-[var(--ink-muted)]">Police · Fire · Medical</div>
            </div>

            <div className="rounded-2xl border-2 border-[var(--up-gold)] bg-[var(--up-gold-soft)] p-4 space-y-1.5">
              <div className="text-sm font-extrabold uppercase tracking-wide text-[var(--up-gold-ink)]">
                Campus Security
              </div>
              <div className="font-mono text-lg font-extrabold text-[var(--ink)] tabular-nums break-words">
                {settings.emergency_campus_security || 'Campus Security Desk'}
              </div>
              <div className="text-base text-[var(--ink-muted)]">Gate &amp; Patrol Dispatch</div>
            </div>

            <div className="rounded-2xl border-2 border-[var(--up-green-border)] bg-[var(--up-green-soft)] p-4 space-y-1.5">
              <div className="text-sm font-extrabold uppercase tracking-wide text-[var(--up-green)]">
                Crisis Mental Health
              </div>
              <div className="font-mono text-lg font-extrabold text-[var(--ink)] tabular-nums break-words">
                {settings.emergency_crisis_hotline || '24/7 Crisis Line'}
              </div>
              <div className="text-base text-[var(--ink-muted)]">24/7 Crisis Hopeline</div>
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-5 space-y-3">
            <div className="text-lg font-extrabold text-[var(--ink)] flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-[var(--up-green)] shrink-0" />
              <span>Guidance &amp; Counseling Office Support</span>
            </div>
            {settings.guidance_office_location || settings.guidance_office_email ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[17px] text-[var(--ink)]">
                {settings.guidance_office_location && (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-5 h-5 text-[var(--up-maroon)] shrink-0 mt-1" />
                    <span>{settings.guidance_office_location}</span>
                  </div>
                )}
                {settings.guidance_office_email && (
                  <div className="flex items-start gap-2.5">
                    <Mail className="w-5 h-5 text-[var(--up-green)] shrink-0 mt-1" />
                    <a
                      href={`mailto:${settings.guidance_office_email}`}
                      className="font-bold text-[var(--up-maroon)] underline underline-offset-4 hover:text-[var(--up-maroon-hover)] break-all"
                    >
                      {settings.guidance_office_email}
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[17px] text-[var(--ink-muted)]">
                Contact the school administration office for Guidance Counseling hours and office details.
              </p>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-2.5 text-base font-extrabold"
            >
              Close Safety Info
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
