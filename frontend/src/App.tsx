import { useCallback, useEffect, useState } from 'react';
import type { ConsentRecord, User } from './types';
import { api, getAuthToken, removeAuthToken, setAuthToken } from './services/api';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { Navbar } from './components/Navbar';
import { ProfileModal } from './components/ProfileModal';
import { PrivacyGateModal } from './components/PrivacyGateModal';
import { DailyWidgetBanner } from './components/DailyWidgetBanner';
import { LoginPage } from './pages/LoginPage';
import { PublicConcernPage } from './pages/PublicConcernPage';
import { StudentPortal } from './pages/StudentPortal';
import { TeacherPortal } from './pages/TeacherPortal';
import { CounselorPortal } from './pages/CounselorPortal';
import { PrincipalPortal } from './pages/PrincipalPortal';
import { AdminPortal } from './pages/AdminPortal';

function SentinelShell() {
  const { settings } = useSettings();
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [publicRoute, setPublicRoute] = useState(() => window.location.hash === '#/public');
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [dailyWidgetOpen, setDailyWidgetOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const onHashChange = () => setPublicRoute(window.location.hash === '#/public');
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setInitializing(false);
      return;
    }
    api.auth
      .getMe()
      .then((res) => setUser(res.user))
      .catch(() => removeAuthToken())
      .finally(() => setInitializing(false));
  }, []);

  const handleLogout = () => {
    removeAuthToken();
    setUser(null);
    setProfileModalOpen(false);
    setDailyWidgetOpen(false);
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
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {publicRoute ? (
        <PublicConcernPage
          onBackToLogin={() => {
            window.location.hash = '';
            setPublicRoute(false);
          }}
          onSuccess={(m) => addToast('success', m)}
          onError={(m) => addToast('error', m)}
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
          onError={(m) => addToast('error', m)}
        />
      ) : (
        <>
          <Navbar
            user={user}
            onLogout={handleLogout}
            onOpenProfile={() => setProfileModalOpen(true)}
            onOpenDailyWidget={() => setDailyWidgetOpen(true)}
            onDemoSwitch={(email) => void handleDemoSwitch(email)}
            onNavigatePublic={() => {
              window.location.hash = '#/public';
              setPublicRoute(true);
            }}
          />

          <main>
            {user.role === 'STUDENT' &&
            (user.consent_record?.status !== 'GIVEN' || !user.consent_record?.student_assent) ? (
              <PrivacyGateModal
                consent={user.consent_record || null}
                schoolName={settings.school_name || 'Campus Sentinel'}
                onAssentGranted={handleAssentGranted}
                onLogout={handleLogout}
                onError={(m) => addToast('error', m)}
              />
            ) : user.role === 'STUDENT' ? (
              <StudentPortal
                user={user}
                onUserUpdate={setUser}
                onSuccess={(m) => addToast('success', m)}
                onError={(m) => addToast('error', m)}
              />
            ) : user.role === 'TEACHER' ? (
              <TeacherPortal
                user={user}
                onSuccess={(m) => addToast('success', m)}
                onError={(m) => addToast('error', m)}
              />
            ) : user.role === 'COUNSELOR' ? (
              <CounselorPortal
                user={user}
                onSuccess={(m) => addToast('success', m)}
                onError={(m) => addToast('error', m)}
              />
            ) : user.role === 'PRINCIPAL' ? (
              <PrincipalPortal
                onSuccess={(m) => addToast('success', m)}
                onError={(m) => addToast('error', m)}
              />
            ) : (
              <AdminPortal
                user={user}
                onSuccess={(m) => addToast('success', m)}
                onError={(m) => addToast('error', m)}
              />
            )}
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
              onError={(m) => addToast('error', m)}
            />
          )}

          <DailyWidgetBanner
            open={dailyWidgetOpen}
            onClose={() => setDailyWidgetOpen(false)}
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
