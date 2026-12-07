import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';

export type SessionModalMode = 'IDLE' | 'CHALLENGE';

interface SessionTimeoutModalProps {
  mode: SessionModalMode | null;
  extending: boolean;
  onExtend: () => void;
  onLogout: () => void;
}

export function SessionTimeoutModal({
  mode,
  extending,
  onExtend,
  onLogout,
}: SessionTimeoutModalProps) {
  if (!mode) return null;

  const isChallenge = mode === 'CHALLENGE';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 sm:p-6 animate-fade-slide"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-timeout-title"
    >
      <div className="duo-card max-w-lg w-full overflow-hidden shadow-2xl">
        <div
          className={`px-6 py-5 flex items-center gap-3.5 text-white ${
            isChallenge ? 'bg-[var(--up-maroon)]' : 'bg-[var(--up-green)]'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            {isChallenge ? (
              <ShieldAlert className="w-6 h-6 text-[var(--up-gold)]" />
            ) : (
              <Clock className="w-6 h-6 text-[var(--up-gold)]" />
            )}
          </div>
          <div>
            <h2 id="session-timeout-title" className="text-xl font-extrabold tracking-tight">
              {isChallenge ? 'Security Verification Expired' : 'Are You Still There?'}
            </h2>
            <p className="text-sm font-semibold text-white/85">
              {isChallenge ? 'Browser session check needed' : '15-minute inactivity check'}
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-6 bg-[var(--surface)]">
          <p className="text-[17px] leading-relaxed text-[var(--ink)]">
            {isChallenge
              ? 'Your browser security verification expired while the page was inactive. Extend your session to refresh verification and continue working, or log out.'
              : 'You have been inactive for 15 minutes. Would you like to extend your session and keep working, or log out safely?'}
          </p>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              disabled={extending}
              onClick={onExtend}
              className="duo-btn duo-btn-green flex-1 min-h-[48px] px-5 py-3 text-base font-extrabold inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-5 h-5 ${extending ? 'animate-spin' : ''}`} />
              {extending
                ? 'Extending...'
                : isChallenge
                ? 'Extend & Refresh Session'
                : 'Extend Session'}
            </button>

            <button
              type="button"
              disabled={extending}
              onClick={onLogout}
              className="duo-btn duo-btn-outline flex-1 min-h-[48px] px-5 py-3 text-base font-extrabold inline-flex items-center justify-center gap-2 text-[var(--up-maroon)] border-[var(--up-maroon-border)] hover:bg-[var(--up-maroon-soft)]"
            >
              <LogOut className="w-5 h-5" />
              Log Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
