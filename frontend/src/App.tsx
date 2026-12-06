import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ConsentRecord, User } from './types';
import { api, getAuthToken, removeAuthToken, setAuthToken } from './services/api';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { Navbar } from './components/Navbar';
import { ProfileModal } from './components/ProfileModal';
import { PrivacyGateModal } from './components/PrivacyGateModal';
import { DailyWidgetBanner } from './components/DailyWidgetBanner';
import { SafetyHotlinesModal } from './components/SafetyHotlinesModal';
import { LoginPage } from './pages/LoginPage';
import { PublicConcernPage } from './pages/PublicConcernPage';
import { StudentPortal } from './pages/StudentPortal';
import { TeacherPortal } from './pages/TeacherPortal';
import { CounselorPortal } from './pages/CounselorPortal';
import { PrincipalPortal } from './pages/PrincipalPortal';
import { AdminPortal } from './pages/AdminPortal';

class PortalErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected interface error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 p-6 shadow-xl space-y-3 text-center">
            <h2 className="text-base font-bold text-rose-800">Something went wrong rendering this view</h2>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Recover View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function SentinelShell() {
  const { settings } = useSettings();
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(() => Boolean(getAuthToken()));
  const [publicRoute, setPublicRoute] = useState(() => window.location.hash === '#/public');
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [dailyWidgetOpen, setDailyWidgetOpen] = useState(false);
  const [hotlinesOpen, setHotlinesOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Record<string, number>>({});

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current[id];
    if (timer) {
      window.clearTimeout(timer);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (type: ToastMessage['type'], message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = type === 'error' ? 5500 : 3800;
      setToasts((prev) => {
        if (prev.some((t) => t.type === type && t.message === message)) {
          return prev;
        }
        return [...prev.slice(-3), { id, type, message, durationMs }];
      });
      timersRef.current[id] = window.setTimeout(() => {
        dismissToast(id);
      }, durationMs);
    },
    [dismissToast]
  );

  const handleSuccess = useCallback((m: string) => addToast('success', m), [addToast]);
  const handleError = useCallback((m: string) => addToast('error', m), [addToast]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  useEffect(() => {
    const onHashChange = () => setPublicRoute(window.location.hash === '#/public');
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    let active = true;
    api.auth
      .getMe()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => removeAuthToken())
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    removeAuthToken();
    setUser(null);
    setProfileModalOpen(false);
    setDailyWidgetOpen(false);
    setHotlinesOpen(false);
  };

  const handleDemoSwitch = async (email: string) => {
    try {
      const res = await api.auth.demoSwitch(email);
      setAuthToken(res.token);
      setUser(res.user);
      addToast('success', `Switched sandbox session to ${res.user.first_name} ${res.user.last_name} (${res.user.role}).`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to switch persona.');
    }
  };

  const handleAssentGranted = (record: ConsentRecord) => {
    if (!user) return;
    setUser({ ...user, consent_record: record });
    addToast('success', 'Student assent recorded. Welcome to your Wellness Hub!');
  };

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }

  return (
    <div className="min-h-screen text-slate-900">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {!user && publicRoute ? (
        <PublicConcernPage
          onBackToLogin={() => {
            window.location.hash = '';
            setPublicRoute(false);
          }}
          onSuccess={handleSuccess}
          onError={handleError}
        />
      ) : !user ? (
        <LoginPage
          onLoginSuccess={(u) => {
            setUser(u);
            addToast('success', `Welcome back, ${u.first_name} ${u.last_name}!`);
          }}
          onNavigatePublic={() => {
            window.location.hash = '#/public';
            setPublicRoute(true);
          }}
          onError={handleError}
        />
      ) : (
        <>
          <Navbar
            user={user}
            onLogout={handleLogout}
            onOpenProfile={() => setProfileModalOpen(true)}
            onOpenDailyWidget={() => setDailyWidgetOpen(true)}
            onOpenHotlines={() => setHotlinesOpen(true)}
            onDemoSwitch={(email) => void handleDemoSwitch(email)}
          />

          <main className="pb-12">
            <PortalErrorBoundary>
              {user.role === 'STUDENT' &&
                (user.consent_record?.status !== 'GIVEN' || !user.consent_record?.student_assent) ? (
                <PrivacyGateModal
                  consent={user.consent_record || null}
                  schoolName={settings.school_name || 'Campus Sentinel'}
                  onAssentGranted={handleAssentGranted}
                  onLogout={handleLogout}
                  onError={handleError}
                />
              ) : user.role === 'STUDENT' ? (
                <StudentPortal
                  user={user}
                  onUserUpdate={setUser}
                  onSuccess={handleSuccess}
                  onError={handleError}
                />
              ) : user.role === 'TEACHER' ? (
                <TeacherPortal
                  user={user}
                  onSuccess={handleSuccess}
                  onError={handleError}
                />
              ) : user.role === 'COUNSELOR' ? (
                <CounselorPortal
                  user={user}
                  onSuccess={handleSuccess}
                  onError={handleError}
                />
              ) : user.role === 'PRINCIPAL' ? (
                <PrincipalPortal
                  onSuccess={handleSuccess}
                  onError={handleError}
                />
              ) : (
                <AdminPortal
                  user={user}
                  onSuccess={handleSuccess}
                  onError={handleError}
                />
              )}
            </PortalErrorBoundary>
          </main>

          {(profileModalOpen || !user.profile_completed) && (
            <ProfileModal
              user={user}
              isFirstTime={!user.profile_completed}
              onClose={() => setProfileModalOpen(false)}
              onUpdated={(updated) => {
                setUser(updated);
                addToast('success', 'Profile saved cleanly.');
              }}
              onError={handleError}
            />
          )}

          <DailyWidgetBanner
            open={dailyWidgetOpen}
            onClose={() => setDailyWidgetOpen(false)}
          />

          <SafetyHotlinesModal
            open={hotlinesOpen}
            onClose={() => setHotlinesOpen(false)}
          />
        </>
      )}
    </div>
  );
}

export function App() {
  return (
    <SettingsProvider>
      <SentinelShell />
    </SettingsProvider>
  );
}

export default App;
