import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ConsentRecord, ModuleKey, User } from './types';
import { api, getAuthToken, removeAuthToken, setAuthToken, setSecurityChallengeHandler } from './services/api';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { getDefaultModuleForUser, hasModuleAccess } from './config/modules';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { SidebarShell } from './components/SidebarShell';
import { ProfileModal } from './components/ProfileModal';
import { PrivacyGateModal } from './components/PrivacyGateModal';
import { DailyWidgetBanner } from './components/DailyWidgetBanner';
import { SafetyHotlinesModal } from './components/SafetyHotlinesModal';
import { SessionTimeoutModal, type SessionModalMode } from './components/SessionTimeoutModal';
import { ReportsPanel } from './components/ReportsPanel';
import { PermissionMatrixPanel } from './components/PermissionMatrixPanel';
import { LoginPage } from './pages/LoginPage';
import { PublicConcernPage } from './pages/PublicConcernPage';
import { StudentPortal } from './pages/StudentPortal';
import { TeacherPortal } from './pages/TeacherPortal';
import { CounselorPortal } from './pages/CounselorPortal';
import { PrincipalPortal } from './pages/PrincipalPortal';
import { AdminPortal } from './pages/AdminPortal';

const COMFORT_XL_STORAGE_KEY = 'campus_sentinel_comfort_xl';
const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes of inactivity before prompting Extend / Log Out

class PortalErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error.message || 'An unexpected interface error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="duo-card max-w-lg w-full p-7 space-y-4 text-center">
            <h2 className="text-xl font-extrabold text-[var(--up-maroon)]">
              Something went wrong rendering this view
            </h2>
            <p className="text-base text-[var(--ink-muted)] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="duo-btn duo-btn-maroon min-h-[48px] px-5 py-2.5 text-base"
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
  const [publicRoute, setPublicRoute] = useState(
    () => window.location.hash === '#/public'
  );
  const [selectedModule, setSelectedModule] = useState<{
    userId: number;
    role: User['role'];
    key: ModuleKey;
  } | null>(null);
  const [comfortXL, setComfortXL] = useState(() => {
    try {
      return localStorage.getItem(COMFORT_XL_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [dailyWidgetOpen, setDailyWidgetOpen] = useState(false);
  const [hotlinesOpen, setHotlinesOpen] = useState(false);
  const [sessionModalMode, setSessionModalMode] = useState<SessionModalMode | null>(null);
  const [extendingSession, setExtendingSession] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Record<string, number>>({});
  const lastActivityRef = useRef<number>(0);

  useEffect(() => {
    document.documentElement.classList.toggle('comfort-xl', comfortXL);
    try {
      localStorage.setItem(COMFORT_XL_STORAGE_KEY, String(comfortXL));
    } catch {
      // Ignore storage access errors in restricted browsers
    }
  }, [comfortXL]);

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
    const onHashChange = () =>
      setPublicRoute(window.location.hash === '#/public');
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

  const activeModule: ModuleKey = user
    ? selectedModule &&
      selectedModule.userId === user.id &&
      selectedModule.role === user.role &&
      hasModuleAccess(user, selectedModule.key)
      ? selectedModule.key
      : getDefaultModuleForUser(user)
    : 'wellness_kudos';

  const handleSelectModule = (key: ModuleKey) => {
    if (!user || !hasModuleAccess(user, key)) return;
    setSelectedModule({ userId: user.id, role: user.role, key });
  };

  useEffect(() => {
    if (!user) {
      setSecurityChallengeHandler(null);
      return;
    }

    lastActivityRef.current = Date.now();
    setSecurityChallengeHandler(() => {
      setSessionModalMode('CHALLENGE');
    });

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 4000) {
        lastActivityRef.current = now;
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const idleElapsed = Date.now() - lastActivityRef.current;
        if (idleElapsed >= IDLE_TIMEOUT_MS) {
          setSessionModalMode((prev) => prev || 'IDLE');
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const idleInterval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        setSessionModalMode((prev) => prev || 'IDLE');
      }
    }, 15000);

    return () => {
      setSecurityChallengeHandler(null);
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(idleInterval);
    };
  }, [user]);

  const handleLogout = () => {
    removeAuthToken();
    setUser(null);
    setSelectedModule(null);
    setProfileModalOpen(false);
    setDailyWidgetOpen(false);
    setHotlinesOpen(false);
    setSessionModalMode(null);
  };

  const handleExtendSession = async () => {
    if (sessionModalMode === 'CHALLENGE') {
      window.location.reload();
      return;
    }
    setExtendingSession(true);
    try {
      const res = await api.auth.refreshSession();
      setAuthToken(res.token);
      setUser(res.user);
      lastActivityRef.current = Date.now();
      setSessionModalMode(null);
      addToast('success', 'Session extended cleanly.');
    } catch {
      setSessionModalMode('CHALLENGE');
    } finally {
      setExtendingSession(false);
    }
  };

  const handleDemoSwitch = async (email: string) => {
    try {
      const res = await api.auth.demoSwitch(email);
      setAuthToken(res.token);
      setSelectedModule(null);
      setUser(res.user);
      addToast(
        'success',
        `Switched sandbox session to ${res.user.first_name} ${res.user.last_name} (${res.user.role}).`
      );
    } catch (err) {
      addToast(
        'error',
        err instanceof Error ? err.message : 'Unable to switch persona.'
      );
    }
  };

  const handleAssentGranted = (record: ConsentRecord) => {
    if (!user) return;
    setUser({ ...user, consent_record: record });
    addToast('success', 'Student assent recorded. Welcome to your Wellness Hub!');
  };

  const renderWorkspaceModule = (
    currentUser: User,
    currentModule: ModuleKey
  ): React.ReactNode => {
    if (
      currentUser.role === 'STUDENT' &&
      (currentUser.consent_record?.status !== 'GIVEN' ||
        !currentUser.consent_record?.student_assent)
    ) {
      return (
        <PrivacyGateModal
          consent={currentUser.consent_record || null}
          schoolName={settings.school_name || 'Campus Sentinel'}
          onAssentGranted={handleAssentGranted}
          onLogout={handleLogout}
          onError={handleError}
        />
      );
    }

    if (!hasModuleAccess(currentUser, currentModule)) {
      return (
        <div className="max-w-2xl mx-auto my-12 px-4">
          <div className="duo-card p-8 text-center space-y-4 animate-fade-slide">
            <h2 className="text-2xl font-extrabold text-[var(--up-maroon)]">
              No Active Modules Enabled
            </h2>
            <p className="text-base text-[var(--ink-muted)] leading-relaxed">
              Your account does not currently have any workspace modules assigned. Please contact your school registrar or system administrator for access.
            </p>
          </div>
        </div>
      );
    }

    switch (currentModule) {
      case 'wellness_kudos':
      case 'wellness_vent':
      case 'wellness_concerns':
      case 'wellness_mood':
        return (
          <StudentPortal
            user={currentUser}
            activeModule={currentModule}
            onUserUpdate={setUser}
            onSuccess={handleSuccess}
            onError={handleError}
          />
        );

      case 'teacher_monitoring':
      case 'teacher_concerns':
      case 'incident_file':
      case 'incident_glc':
      case 'incident_swc':
        return (
          <TeacherPortal
            user={currentUser}
            activeModule={currentModule}
            onSuccess={handleSuccess}
            onError={handleError}
          />
        );

      case 'counselor_dashboard':
      case 'counselor_vent':
      case 'counselor_concerns':
      case 'counselor_cases':
      case 'counselor_incidents':
      case 'counselor_audit':
        return (
          <CounselorPortal
            user={currentUser}
            activeModule={currentModule}
            onSuccess={handleSuccess}
            onError={handleError}
          />
        );

      case 'principal_overview':
      case 'principal_incidents':
        return (
          <PrincipalPortal
            activeModule={currentModule}
            onSuccess={handleSuccess}
            onError={handleError}
          />
        );

      case 'reports_analytics':
        return (
          <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 animate-fade-slide">
            <ReportsPanel onError={handleError} />
          </div>
        );

      case 'rbac_manage':
        return (
          <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 animate-fade-slide">
            <PermissionMatrixPanel
              currentUser={currentUser}
              onSuccess={handleSuccess}
              onError={handleError}
            />
          </div>
        );

      case 'admin_users':
      case 'admin_consents':
      case 'admin_classes':
      case 'admin_settings':
      case 'admin_libraries':
      case 'admin_retention':
      case 'admin_audit':
        return (
          <AdminPortal
            user={currentUser}
            activeModule={currentModule}
            onSuccess={handleSuccess}
            onError={handleError}
          />
        );
    }
  };

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center text-base font-bold text-[var(--ink-muted)]">
        Verifying session...
      </div>
    );
  }

  return (
    <div className="min-h-screen text-[var(--ink)]">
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
            setSelectedModule(null);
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
          <SidebarShell
            user={user}
            activeModule={activeModule}
            onSelectModule={handleSelectModule}
            comfortXL={comfortXL}
            onToggleComfortXL={() => setComfortXL((prev) => !prev)}
            onOpenProfile={() => setProfileModalOpen(true)}
            onOpenDailyWidget={() => setDailyWidgetOpen(true)}
            onOpenHotlines={() => setHotlinesOpen(true)}
            onDemoSwitch={(email) => void handleDemoSwitch(email)}
            onLogout={handleLogout}
          >
            <PortalErrorBoundary>
              {renderWorkspaceModule(user, activeModule)}
            </PortalErrorBoundary>
          </SidebarShell>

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

          <SessionTimeoutModal
            mode={sessionModalMode}
            extending={extendingSession}
            onExtend={() => void handleExtendSession()}
            onLogout={handleLogout}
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
