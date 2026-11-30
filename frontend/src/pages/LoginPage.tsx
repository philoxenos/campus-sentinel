import React, { useState } from 'react';
import { AlertCircle, KeyRound, ShieldCheck, Smartphone } from 'lucide-react';
import type { User } from '../types';
import { api, setAuthToken } from '../services/api';
import { CampusLogo } from '../components/CampusLogo';
import { useSettings } from '../contexts/SettingsContext';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

interface LoginPageProps {
  onLoginSuccess: (user: User) => void;
  onNavigatePublic: () => void;
  onError: (msg: string) => void;
}

const DEMO_ACCOUNTS = [
  { label: 'System Admin', email: 'admin@sentinel.edu' },
  { label: 'School Principal', email: 'principal@sentinel.edu' },
  { label: 'Guidance Counselor (G7–8)', email: 'counselor.lim@sentinel.edu' },
  { label: 'Guidance Counselor (G9–10)', email: 'counselor.santos@sentinel.edu' },
  { label: 'Teacher + GLC (Grade 9)', email: 'glc.reyes@sentinel.edu' },
  { label: 'Teacher + SWC (Grade 9)', email: 'adviser.cruz@sentinel.edu' },
  { label: 'Student (Juan G9)', email: 'student.juan@sentinel.edu' },
];

export function LoginPage({ onLoginSuccess, onNavigatePublic, onError }: LoginPageProps) {
  const { settings, authConfig } = useSettings();
  const [loading, setLoading] = useState(false);

  const [mfaState, setMfaState] = useState<{
    mode: 'NONE' | 'MFA_SETUP_REQUIRED' | 'MFA_REQUIRED';
    ticket: string;
    email: string;
    secret?: string;
    qrCode?: string;
  }>({ mode: 'NONE', ticket: '', email: '' });
  const [totpCode, setTotpCode] = useState('');

  const submitGooglePayload = async (payload: { id_token?: string; access_token?: string; email?: string }) => {
    setLoading(true);
    try {
      const res = await api.auth.googleLogin(payload);
      if (res.status === 'OK' && res.token && res.user) {
        setAuthToken(res.token);
        onLoginSuccess(res.user);
        return;
      }
      if ((res.status === 'MFA_SETUP_REQUIRED' || res.status === 'MFA_REQUIRED') && res.mfa_ticket) {
        setMfaState({
          mode: res.status,
          ticket: res.mfa_ticket,
          email: res.email || '',
          secret: res.secret,
          qrCode: res.qr_code,
        });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = () => {
    const clientId = authConfig.google_client_id;
    const oauth2 = window.google?.accounts?.oauth2;

    if (!clientId || !oauth2) {
      onError(
        clientId
          ? 'Google Sign-In library is still loading. Please allow accounts.google.com scripts and retry.'
          : 'GOOGLE_CLIENT_ID is not configured on the backend server.'
      );
      return;
    }

    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          onError(resp.error || 'Google authentication was cancelled.');
          return;
        }
        void submitGooglePayload({ access_token: resp.access_token });
      },
    });
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  };

  const handleMFAVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totpCode.trim().length < 6) {
      onError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.auth.verifyMFA(mfaState.ticket, totpCode.trim());
      setAuthToken(res.token);
      onLoginSuccess(res.user);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Invalid TOTP verification code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 flex flex-col justify-center items-center p-4 sm:p-8">
      <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-indigo-500/20 blur-3xl animate-float-slow" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-sky-500/20 blur-3xl animate-float-slow" />
      <div className="relative z-10 w-full max-w-md bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-white/20 overflow-hidden animate-fade-slide">
        <div className="px-6 py-7 bg-gradient-to-r from-indigo-950 via-indigo-900 to-blue-900 text-white text-center space-y-2 border-b border-indigo-800/40">
          <div className="flex justify-center">
            <CampusLogo size={54} />
          </div>
          <h1 className="text-xl font-bold tracking-tight">{settings.system_title || 'CAMPUS SENTINEL'}</h1>
          <p className="text-xs text-slate-300">
            {settings.school_name || 'Institutional Student Welfare & Early Warning System'}
          </p>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-medium text-indigo-200">
            AY {settings.academic_year || '2026-2027'} · {settings.academic_quarter || 'Quarter 2'}
          </span>
        </div>

        <div className="p-6 space-y-5">
          {mfaState.mode === 'NONE' ? (
            <>
              <div className="text-center space-y-1">
                <h2 className="text-sm font-bold text-slate-900">Institutional Google Sign-In</h2>
                <p className="text-xs text-slate-500">
                  Access is restricted to verified institutional accounts authorized in the Campus Sentinel directory.
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm shadow-xs transition-all cursor-pointer disabled:opacity-50"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.02 21.14 7.18 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.02 14.03c-.25-.74-.39-1.54-.39-2.36s.14-1.62.39-2.36V6.17H1.01C.37 7.45 0 8.88 0 10.36s.37 2.91 1.01 4.19l4.01-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.18 0 3.02 2.86 1.01 7.03l4.01 3.14C6 7.36 8.75 4.75 12 4.75Z" />
                </svg>
                {loading ? 'Verifying with Google...' : 'Sign in with Google'}
              </button>

              {authConfig.demo_mode && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <ShieldCheck className="w-4 h-4 text-amber-700" />
                    Sandbox Demo Personas (DEMO_MODE Active)
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.email}
                        type="button"
                        disabled={loading}
                        onClick={() => void submitGooglePayload({ email: acc.email })}
                        className="w-full text-left px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100/70 border border-amber-200/80 text-xs flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-semibold text-slate-800">{acc.label}</span>
                        <span className="text-[11px] text-slate-500">{acc.email}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={onNavigatePublic}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:text-amber-800 cursor-pointer"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  Emergency Hotlines &amp; Concern Tracking
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleMFAVerify} className="space-y-4">
              <div className="flex items-center gap-2 text-indigo-700">
                <Smartphone className="w-5 h-5" />
                <h2 className="text-sm font-bold">
                  {mfaState.mode === 'MFA_SETUP_REQUIRED' ? 'Set Up 2-Factor Authenticator' : 'Enter 2-Factor Verification Code'}
                </h2>
              </div>

              <p className="text-xs text-slate-600">
                Account: <strong>{mfaState.email}</strong>
              </p>

              {mfaState.mode === 'MFA_SETUP_REQUIRED' && mfaState.qrCode && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center space-y-2.5">
                  <p className="text-xs text-slate-700">
                    Scan this QR code with Google Authenticator or Microsoft Authenticator:
                  </p>
                  <img
                    src={mfaState.qrCode}
                    alt="TOTP QR Code"
                    className="w-40 h-40 mx-auto rounded-lg border border-slate-200 bg-white p-1"
                  />
                  {mfaState.secret && (
                    <div className="text-[11px] text-slate-500 font-mono bg-white border border-slate-200 rounded px-2 py-1 select-all">
                      Secret: {mfaState.secret}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">6-Digit Authenticator Code</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMfaState({ mode: 'NONE', ticket: '', email: '' });
                    setTotpCode('');
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Verifying Code...' : 'Verify & Enter Portal'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <p className="relative z-10 mt-6 text-[11px] text-indigo-200/80 text-center max-w-md">
        Protected under RA 10173 (Philippine Data Privacy Act of 2012). Campus Sentinel is a decision-support platform
        operating under strict role-based isolation.
      </p>
    </div>
  );
}
