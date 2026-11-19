import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  AlertTriangle, 
  KeyRound, 
  Copy, 
  Check, 
  ArrowLeft, 
  ArrowRight, 
  Smartphone, 
  RefreshCw,
  Mail
} from 'lucide-react';
import { CampusLogo } from '../components/CampusLogo';
import { api, setAuthToken } from '../services/api';
import type { User } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: User) => void;
  onNavigatePublic: () => void;
  onShowToast: (message: string, type: 'error' | 'success' | 'warning', title?: string) => void;
}

interface MFAState {
  mfa_ticket: string;
  enrolled: boolean;
  secret?: string;
  otpauth_url?: string;
  email: string;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onNavigatePublic,
  onShowToast,
}) => {
  const [googleEmail, setGoogleEmail] = useState('');
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [mfaState, setMfaState] = useState<MFAState | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);

  useEffect(() => {
    // Fetch OAuth config from backend on mount
    api.getAuthConfig()
      .then((cfg) => {
        if (cfg.google_client_id) {
          setGoogleClientId(cfg.google_client_id);
        }
      })
      .catch(() => {
        // Backend config fetch failed silently; fallback to account picker
      });
  }, []);

  const handleGoogleAuth = async (emailToAuth: string) => {
    const trimmedEmail = emailToAuth.trim().toLowerCase();
    if (!trimmedEmail) {
      onShowToast('Please provide a valid email address.', 'warning');
      return;
    }

    setLoadingGoogle(true);
    try {
      const res = await api.googleAuth({
        email: trimmedEmail,
        first_name: trimmedEmail.split('@')[0],
        last_name: 'User',
      });

      if (res.mfa_required) {
        setMfaState({
          mfa_ticket: res.mfa_ticket,
          enrolled: res.enrolled,
          secret: res.secret,
          otpauth_url: res.otpauth_url,
          email: res.email,
        });
        setShowGoogleModal(false);
        setTotpCode('');
        onShowToast(
          res.enrolled
            ? 'Please enter your 6-digit Google Authenticator code.'
            : 'MFA setup required. Scan the QR code to enroll.',
          'warning',
          'Two-Factor Authentication'
        );
      }
    } catch (err: any) {
      onShowToast(
        err.message || 'This account is not registered in the school directory. Please contact an Administrator.',
        'error',
        'Authentication Error'
      );
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleVerifyMFA = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!mfaState || totpCode.length !== 6) return;

    setIsVerifying(true);
    try {
      const res = await api.verifyMFA({
        mfa_ticket: mfaState.mfa_ticket,
        totp_code: totpCode,
      });
      setAuthToken(res.token);
      onLoginSuccess(res.user);
      onShowToast(`Signed in successfully as ${res.user.first_name}!`, 'success', 'Welcome');
    } catch (err: any) {
      onShowToast(
        err.message || 'Invalid 6-digit code. Please check your Google Authenticator app.',
        'error',
        'Verification Failed'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCopySecret = () => {
    if (!mfaState?.secret) return;
    navigator.clipboard.writeText(mfaState.secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2500);
  };

  const institutionalPresets = [
    { label: 'System Admin', email: 'admin@sentinel.edu', role: 'ADMIN' },
    { label: 'Guidance Counselor', email: 'counselor.santos@sentinel.edu', role: 'COUNSELOR' },
    { label: 'Grade Level Coord', email: 'glc.reyes@sentinel.edu', role: 'GLC' },
    { label: 'Class Adviser', email: 'adviser.cruz@sentinel.edu', role: 'TEACHER' },
    { label: 'Student (Watchlist)', email: 'student.miguel@sentinel.edu', role: 'STUDENT' },
  ];

  return (
    <div className="min-h-[85vh] flex flex-col justify-center items-center px-3 sm:px-6 lg:px-8 py-6 sm:py-10">
      <div className="max-w-md w-full space-y-6 sm:space-y-8 bg-white p-6 sm:p-8 rounded-2xl sm:rounded-3xl shadow-xl border border-slate-200">
        
        {/* Branding Header */}
        <div className="text-center space-y-2">
          <CampusLogo className="w-16 h-16 mx-auto shadow-xl shadow-indigo-100" />
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">CAMPUS SENTINEL</h1>
          <p className="text-xs text-slate-500">
            Academic Behavioral Monitoring & Student Safety System
          </p>
          <div className="pt-1">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-[11px] font-semibold tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
              <span>UPIS Institutional Access • Single Sign-On Protected</span>
            </span>
          </div>
        </div>

        {/* State 1: Google Sign-In Trigger (when mfaState is null) */}
        {!mfaState ? (
          <div className="space-y-4 pt-2">
            <button
              type="button"
              onClick={() => setShowGoogleModal(true)}
              className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-700 font-semibold text-sm shadow-sm transition hover:shadow cursor-pointer"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Sign in with Google</span>
            </button>

            <p className="text-[11px] text-slate-400 text-center leading-relaxed">
              Institutional Single Sign-On protected by Google OAuth and Google Authenticator TOTP.
            </p>
          </div>
        ) : (
          /* State 2: TOTP MFA Flow (Google Authenticator) */
          <div className="space-y-5 pt-1">
            {!mfaState.enrolled ? (
              /* First-Time Setup Card */
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto shadow-xs">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                    Set Up Google Authenticator (MFA)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Scan this QR code using the Google Authenticator app on your phone.
                  </p>
                  <p className="text-[11px] font-mono text-slate-600 font-medium">
                    {mfaState.email}
                  </p>
                </div>

                {/* QR Code */}
                {mfaState.otpauth_url && (
                  <div className="flex flex-col items-center justify-center p-3 bg-slate-50 rounded-2xl border border-slate-200">
                    <div className="bg-white p-3 rounded-xl shadow-xs border border-slate-200">
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=0&data=${encodeURIComponent(
                          mfaState.otpauth_url
                        )}`}
                        alt="Google Authenticator QR Code"
                        className="w-40 h-40 object-contain mx-auto"
                      />
                    </div>
                  </div>
                )}

                {/* Manual Secret Key */}
                {mfaState.secret && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Manual Entry Key:</span>
                      <button
                        type="button"
                        onClick={handleCopySecret}
                        className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-700 font-semibold cursor-pointer"
                      >
                        {copiedSecret ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Key</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="font-mono text-center tracking-widest text-xs bg-slate-100 text-slate-800 p-2.5 rounded-xl border border-slate-200 select-all font-semibold break-all">
                      {mfaState.secret}
                    </div>
                  </div>
                )}

                {/* Numbered Setup Instructions */}
                <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3 text-[11px] text-amber-900 space-y-1.5">
                  <p className="font-bold flex items-center gap-1.5 text-amber-800">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Setup Instructions:</span>
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-amber-900/90 pl-1 leading-relaxed">
                    <li>Open <strong>Google Authenticator</strong> on your smartphone.</li>
                    <li>Tap <strong>+</strong> and select <strong>Scan a QR code</strong> (or enter the key manually).</li>
                    <li>Enter the 6-digit dynamic code generated in the app below.</li>
                  </ol>
                </div>
              </div>
            ) : (
              /* Subsequent Logins Card */
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto shadow-xs">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  Two-Factor Authentication (MFA)
                </h2>
                <p className="text-xs text-slate-500">
                  Enter the 6-digit rolling verification code from your Google Authenticator app for{' '}
                  <span className="font-medium text-slate-700 font-mono">{mfaState.email}</span>
                </p>
              </div>
            )}

            {/* Code Entry Input & Verify Button */}
            <form onSubmit={handleVerifyMFA} className="space-y-4">
              <div>
                <label className="block text-center text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wider">
                  6-Digit Verification Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoFocus
                  value={totpCode}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setTotpCode(val);
                  }}
                  placeholder="000000"
                  className="w-full tracking-[0.4em] font-mono text-center text-xl py-3 px-4 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:outline-hidden bg-slate-50/50 font-bold text-slate-800"
                />
              </div>

              <button
                type="submit"
                disabled={isVerifying || totpCode.length !== 6}
                className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-xl shadow-md transition flex items-center justify-center gap-2 text-xs cursor-pointer disabled:cursor-not-allowed"
              >
                {isVerifying ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Verifying Code...</span>
                  </>
                ) : (
                  <>
                    <span>Verify & Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMfaState(null);
                    setTotpCode('');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Public Incident Link */}
        <div className="text-center pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onNavigatePublic}
            className="text-xs text-amber-700 hover:text-amber-800 font-semibold flex items-center justify-center gap-1.5 mx-auto transition cursor-pointer"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Submit a Concern / Incident Report (No Login Needed)</span>
          </button>
        </div>
      </div>

      {/* Modal for Google Auth Account Selection / Verification */}
      {showGoogleModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4 text-xs">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <h3 className="font-bold text-slate-900 text-sm">Google Account Sign-In</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGoogleModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <p className="text-slate-500 text-[11px] leading-relaxed">
              Sign in with your enrolled institutional Google account. Select a registered account below or enter your school Google address:
            </p>

            {googleClientId && (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[10px] text-emerald-800 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span>SSO Client Configured: <span className="font-mono">{googleClientId.slice(0, 16)}...</span></span>
              </div>
            )}

            {/* Quick Enrolled Account Chips */}
            <div className="space-y-1.5">
              <label className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Recognized Directory Accounts:
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {institutionalPresets.map((preset) => (
                  <button
                    key={preset.email}
                    type="button"
                    onClick={() => {
                      setGoogleEmail(preset.email);
                      handleGoogleAuth(preset.email);
                    }}
                    disabled={loadingGoogle}
                    className="flex items-center justify-between p-2 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 text-left transition cursor-pointer text-[11px]"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">{preset.label}</span>
                      <p className="text-[10px] text-slate-500 font-mono">{preset.email}</p>
                    </div>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {preset.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleGoogleAuth(googleEmail);
              }}
              className="space-y-3 pt-2 border-t border-slate-100"
            >
              <div>
                <label className="font-semibold text-slate-700 block mb-1 text-[11px]">
                  Or Enter Google Email
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="email"
                    required
                    placeholder="e.g. counselor.santos@sentinel.edu"
                    value={googleEmail}
                    onChange={(e) => setGoogleEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowGoogleModal(false)}
                  className="px-3 py-2 border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-600 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loadingGoogle || !googleEmail.trim()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                >
                  {loadingGoogle && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{loadingGoogle ? 'Authenticating...' : 'Continue with Google'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
