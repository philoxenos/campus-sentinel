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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4 animate-fade-slide"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-gradient-to-r from-rose-700 via-rose-800 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/15">
              <ShieldAlert className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Emergency Safety &amp; Crisis Hotlines</h2>
              <p className="text-[11px] text-rose-100">
                {settings.school_name || 'Campus Emergency Response'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-rose-100 hover:text-white hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900 leading-relaxed">
            If anyone on campus is experiencing an active physical threat, medical emergency, or immediate self-harm risk,
            contact responders directly below rather than waiting for portal review.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-white to-rose-50/70 p-3.5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">National Emergency</div>
              <div className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                {settings.emergency_national || '911'}
              </div>
              <div className="text-[11px] text-slate-500">Police · Fire · Medical</div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-white to-amber-50/70 p-3.5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Campus Security</div>
              <div className="font-mono text-xs font-extrabold text-slate-900 tabular-nums break-words">
                {settings.emergency_campus_security || '(02) 8981-8500 loc. 4000'}
              </div>
              <div className="text-[11px] text-slate-500">Gate &amp; Patrol Dispatch</div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-white to-indigo-50/70 p-3.5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Crisis Mental Health</div>
              <div className="font-mono text-xs font-extrabold text-slate-900 tabular-nums break-words">
                {settings.emergency_crisis_hotline || '1553 (0917-899-USAP)'}
              </div>
              <div className="text-[11px] text-slate-500">24/7 NCMH Hopeline</div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <PhoneCall className="w-3.5 h-3.5 text-indigo-600" />
              Guidance &amp; Counseling Office Support
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
              {settings.guidance_office_location && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{settings.guidance_office_location}</span>
                </div>
              )}
              {settings.guidance_office_email && (
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <a href={`mailto:${settings.guidance_office_email}`} className="text-indigo-700 hover:underline font-medium">
                    {settings.guidance_office_email}
                  </a>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Close Safety Info
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
