import React, { useState } from 'react';
import {
  AlertCircle,
  HeartHandshake,
  KeyRound,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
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

const HIGHLIGHTS = [
  {
    title: 'Wellness & Kudos',
    description: 'Encourage daily mood check-ins and celebrate peer kindness across grade levels.',
    icon: Sparkles,
    badgeClass: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
  },
  {
    title: 'Early Behavioral Radar',
    description: 'Spot attendance and wellbeing trends early so advisers can reach out with care.',
    icon: Radar,
    badgeClass: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  },
  {
    title: 'Guided Student Care',
    description: 'Support confidential counselor follow-ups, family coordination, and safe resolution.',
    icon: HeartHandshake,
    badgeClass: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
  },
];

function formatSystemTitle(rawTitle?: string): string {
  const trimmed = (rawTitle || '').trim();
  if (!trimmed) return 'Campus Sentinel';
  if (trimmed === trimmed.toUpperCase()) {
    return trimmed
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return trimmed;
}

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

  const schoolName = settings.school_name || 'University of the Philippines Integrated School';
  const systemDisplayTitle = formatSystemTitle(settings.system_title);
  const academicYear = settings.academic_year || '2026-2027';
  const academicQuarter = settings.academic_quarter || 'Quarter 2';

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
    <div
      className="min-h-screen relative overflow-hidden flex flex-col justify-center px-4 py-8 sm:px-8 lg:px-12"
      style={{
        background:
          'radial-gradient(900px circle at 12% 10%, rgba(243, 198, 35, 0.16), transparent 55%), radial-gradient(850px circle at 88% 90%, rgba(1, 68, 33, 0.45), transparent 55%), linear-gradient(135deg, #7B1113 0%, #580A0D 52%, #013318 100%)',
      }}
    >
      <div className="relative z-10 w-full max-w-[1180px] mx-auto animate-fade-slide">
        <div className="duo-card overflow-hidden grid grid-cols-1 lg:grid-cols-12 border-2 border-white/25 shadow-2xl bg-[var(--surface)]">
          {/* Leftmost Panel: UPIS Logo, Institutional Title & Highlights */}
          <section
            className="lg:col-span-6 p-7 sm:p-10 lg:p-11 text-white flex flex-col justify-between gap-7 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border)]"
            style={{
              background:
                'radial-gradient(600px circle at 90% 10%, rgba(243, 198, 35, 0.14), transparent 55%), linear-gradient(165deg, #7B1113 0%, #5D0B0E 65%, #460709 100%)',
            }}
          >
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center px-4 py-1.5 rounded-full bg-[var(--up-gold)] text-[var(--up-gold-ink)] text-sm font-extrabold tracking-wide shadow-xs">
                  AY {academicYear} · {academicQuarter}
                </span>
                {settings.school_short_name && (
                  <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-white/15 border border-white/25 text-white text-sm font-extrabold">
                    {settings.school_short_name} Student Care
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-5 pt-1">
                <div className="shrink-0">
                  <CampusLogo size={104} animated />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-[26px] sm:text-[32px] font-extrabold leading-tight text-white">
                    {schoolName}
                  </h1>
                  <p className="text-lg sm:text-xl font-extrabold text-[var(--up-gold)] leading-snug">
                    {systemDisplayTitle}: School Behavior Monitoring System
                  </p>
                </div>
              </div>

              {settings.system_tagline && (
                <p className="text-[17px] text-white/85 leading-relaxed">
                  {settings.system_tagline}
                </p>
              )}
            </div>

            <div className="space-y-3">
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-white/10 border border-white/20 backdrop-blur-xs p-4 flex items-start gap-3.5 transition-colors hover:bg-white/15"
                  >
                    <div
                      className={`w-11 h-11 rounded-xl border-2 flex items-center justify-center shrink-0 ${item.badgeClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="space-y-0.5">
                      <h2 className="text-[17px] font-extrabold text-white">{item.title}</h2>
                      <p className="text-base text-white/80 leading-snug">{item.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Rightmost Panel: Portal Sign-In, MFA Challenge, Conditional Sandbox & Public Link */}
          <section className="lg:col-span-6 bg-[var(--surface)] flex flex-col justify-between">
            <div>
              <div className="h-2.5 w-full flex">
                <div className="flex-1 bg-[var(--up-maroon)]" />
                <div className="flex-1 bg-[var(--up-gold)]" />
                <div className="flex-1 bg-[var(--up-green)]" />
              </div>

              <div className="p-7 sm:p-10 lg:p-11 space-y-6">
                {mfaState.mode === 'NONE' ? (
                  <>
                    <div className="space-y-2">
                      <h2 className="text-2xl sm:text-[28px] font-extrabold text-[var(--ink)]">
                        Portal Sign-In
                      </h2>
                      <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                        Sign in with your verified{' '}
                        {settings.school_short_name ? `${settings.school_short_name} ` : ''}
                        institutional Google account to continue.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleGoogleSignIn}
                      className="duo-btn duo-btn-green w-full min-h-[56px] px-6 py-3.5 text-lg font-extrabold"
                    >
                      <span className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0">
                        <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.02 21.14 7.18 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.02 14.03c-.25-.74-.39-1.54-.39-2.36s.14-1.62.39-2.36V6.17H1.01C.37 7.45 0 8.88 0 10.36s.37 2.91 1.01 4.19l4.01-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.18 0 3.02 2.86 1.01 7.03l4.01 3.14C6 7.36 8.75 4.75 12 4.75Z"
                          />
                        </svg>
                      </span>
                      <span>{loading ? 'Verifying with Google...' : 'Sign in with Google'}</span>
                    </button>

                    {authConfig.demo_mode === true && (
                      <div className="rounded-2xl border-2 border-[var(--up-gold)] bg-[var(--up-gold-soft)] p-4 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--up-gold-ink)]">
                          <ShieldCheck className="w-5 h-5 shrink-0" />
                          <span>Sandbox Demo Accounts (DEMO_MODE)</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {DEMO_ACCOUNTS.map((acc) => (
                            <button
                              key={acc.email}
                              type="button"
                              disabled={loading}
                              onClick={() => void submitGooglePayload({ email: acc.email })}
                              className="duo-btn duo-btn-outline w-full min-h-[48px] px-4 py-2.5 justify-between text-left text-base"
                            >
                              <span className="font-extrabold text-[var(--ink)]">{acc.label}</span>
                              <span className="text-sm font-semibold text-[var(--ink-muted)] truncate ml-2">
                                {acc.email}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-5 border-t-2 border-[var(--border)] space-y-3">
                      <p className="text-base font-bold text-[var(--ink-muted)] text-center">
                        Need emergency hotlines or want to track a concern?
                      </p>
                      <button
                        type="button"
                        onClick={onNavigatePublic}
                        className="duo-btn duo-btn-outline w-full min-h-[52px] px-5 py-3 text-base font-extrabold text-[var(--up-maroon)]"
                      >
                        <ShieldAlert className="w-5 h-5 text-[var(--up-maroon)] shrink-0" />
                        <span>Public Safety Hotlines &amp; Concern Portal</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <form onSubmit={handleMFAVerify} className="space-y-5">
                    <div className="flex items-center gap-3 text-[var(--up-maroon)]">
                      <div className="w-11 h-11 rounded-xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] flex items-center justify-center shrink-0">
                        <Smartphone className="w-6 h-6" />
                      </div>
                      <h2 className="text-2xl font-extrabold text-[var(--ink)]">
                        {mfaState.mode === 'MFA_SETUP_REQUIRED'
                          ? 'Set Up Authenticator'
                          : 'Two-Step Verification'}
                      </h2>
                    </div>

                    <p className="text-[17px] text-[var(--ink-muted)]">
                      Account: <strong className="text-[var(--ink)]">{mfaState.email}</strong>
                    </p>

                    {mfaState.mode === 'MFA_SETUP_REQUIRED' && mfaState.qrCode && (
                      <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4 text-center space-y-3">
                        <p className="text-[17px] text-[var(--ink)] font-medium">
                          Scan this QR code with Google Authenticator or Microsoft Authenticator:
                        </p>
                        <img
                          src={mfaState.qrCode}
                          alt="Authenticator QR Code"
                          className="w-44 h-44 mx-auto rounded-xl border-2 border-[var(--border)] bg-white p-1.5"
                        />
                        {mfaState.secret && (
                          <div className="text-base text-[var(--ink)] font-mono bg-white border-2 border-[var(--border)] rounded-xl px-3 py-2 select-all break-all">
                            Secret: {mfaState.secret}
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="login-totp-code"
                        className="block text-base font-bold text-[var(--ink)] mb-1.5"
                      >
                        6-Digit Authenticator Code
                      </label>
                      <div className="relative">
                        <KeyRound className="w-5 h-5 text-[var(--ink-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          id="login-totp-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          autoFocus
                          value={totpCode}
                          onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                          placeholder="000000"
                          className="w-full min-h-[52px] pl-12 pr-4 py-2.5 rounded-xl border-2 bg-white text-lg font-mono font-bold tracking-[0.25em]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMfaState({ mode: 'NONE', ticket: '', email: '' });
                          setTotpCode('');
                        }}
                        className="duo-btn duo-btn-outline min-h-[48px] px-5 py-2.5 text-base"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="duo-btn duo-btn-maroon flex-1 min-h-[52px] px-6 py-3 text-base font-extrabold"
                      >
                        {loading ? 'Verifying Code...' : 'Verify & Enter Portal'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            <div className="px-7 sm:px-10 lg:px-11 pb-7">
              <p className="pt-4 border-t-2 border-[var(--border)] text-base text-[var(--ink-muted)] text-center leading-relaxed flex items-center justify-center gap-2">
                <AlertCircle className="w-5 h-5 text-[var(--up-maroon)] shrink-0" />
                <span>
                  Student records are protected with strict role-based privacy controls and counselor oversight.
                </span>
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
