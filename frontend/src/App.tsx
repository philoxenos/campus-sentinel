import { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { ToastContainer } from './components/Toast';
import type { ToastMessage } from './components/Toast';
import { ProfileModal } from './components/ProfileModal';
import { LoginPage } from './pages/LoginPage';
import { StudentPortal } from './pages/StudentPortal';
import { TeacherPortal } from './pages/TeacherPortal';
import { CounselorPortal } from './pages/CounselorPortal';
import { AdminPortal } from './pages/AdminPortal';
import { PublicConcernPage } from './pages/PublicConcernPage';
import { api, getAuthToken, setAuthToken, removeAuthToken } from './services/api';
import type { User, Role } from './types';
import { normalizeRole } from './types';

export function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentRole, setCurrentRole] = useState<Role>('PUBLIC');
  const [isAdminSession, setIsAdminSession] = useState<boolean>(() => {
    return sessionStorage.getItem('campus_sentinel_admin_session') === 'true';
  });
  const [isPublicMode, setIsPublicMode] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isFirstTimeProfile, setIsFirstTimeProfile] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkCurrentUser();
  }, []);

  const checkCurrentUser = async () => {
    const token = getAuthToken();
    if (token) {
      try {
        const user = await api.getMe();
        let role = normalizeRole(user.role);
        if (user.email?.toLowerCase() === 'gersanibalerwin@gmail.com') {
          role = 'ADMIN';
        }
        const mappedUser = { ...user, role };
        setCurrentUser(mappedUser);
        setCurrentRole(role);
        if (role === 'ADMIN') {
          setIsAdminSession(true);
          sessionStorage.setItem('campus_sentinel_admin_session', 'true');
        } else {
          setIsAdminSession(false);
          sessionStorage.removeItem('campus_sentinel_admin_session');
        }

        // If first-time user who hasn't completed personal profile
        if (user.profile_completed === false) {
          setIsFirstTimeProfile(true);
          setIsProfileModalOpen(true);
        }
      } catch {
        removeAuthToken();
        sessionStorage.removeItem('campus_sentinel_admin_session');
        setIsAdminSession(false);
        setCurrentUser(null);
        setCurrentRole('PUBLIC');
      }
    }
    setLoading(false);
  };

  const handleShowToast = (
    message: string,
    type: 'error' | 'success' | 'warning' = 'error',
    title?: string
  ) => {
    const id = Date.now().toString() + Math.random().toString();
    setToasts((prev) => [...prev, { id, message, type, title }]);

    setTimeout(() => {
      handleDismissToast(id);
    }, 4500);
  };

  const handleDismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleViewAsRole = async (targetRole: Role) => {
    setIsPublicMode(false);
    const roleKeyMap: Record<Role, string> = {
      ADMIN: 'admin',
      COUNSELOR: 'counselor',
      GLC: 'glc',
      TEACHER: 'teacher',
      STUDENT: 'student',
      PUBLIC: 'public',
    };

    const roleKey = roleKeyMap[targetRole] || 'admin';
    try {
      const res = await api.demoSwitch(roleKey);
      setAuthToken(res.token);
      const mappedRole = normalizeRole(res.user.role);
      const updatedUser = { ...res.user, role: mappedRole };
      setCurrentUser(updatedUser);
      setCurrentRole(mappedRole);
      handleShowToast(
        `Viewing portal as ${mappedRole}: ${updatedUser.first_name} ${updatedUser.last_name}`,
        'success',
        'Role Perspective'
      );
    } catch (err: any) {
      // Graceful fallback: switch role perspective client-side
      setCurrentRole(targetRole);
      handleShowToast(`Viewing portal as ${targetRole}`, 'warning', 'Role Perspective');
    }
  };

  const handleRoleSwitch = async (roleKey: string) => {
    setIsPublicMode(false);
    try {
      const res = await api.demoSwitch(roleKey);
      setAuthToken(res.token);
      const mappedRole = normalizeRole(res.user.role);
      const updatedUser = { ...res.user, role: mappedRole };
      setCurrentUser(updatedUser);
      setCurrentRole(mappedRole);
      if (mappedRole === 'ADMIN') {
        setIsAdminSession(true);
        sessionStorage.setItem('campus_sentinel_admin_session', 'true');
      } else {
        setIsAdminSession(false);
        sessionStorage.removeItem('campus_sentinel_admin_session');
      }
      handleShowToast(
        `Switched to persona: ${res.user.first_name} ${res.user.last_name} (${mappedRole})`,
        'success',
        'Persona Switch'
      );
    } catch (err: any) {
      handleShowToast(err.message || 'Failed to switch persona', 'error');
    }
  };

  const handleLogout = () => {
    removeAuthToken();
    sessionStorage.removeItem('campus_sentinel_admin_session');
    setIsAdminSession(false);
    setCurrentUser(null);
    setCurrentRole('PUBLIC');
    setIsPublicMode(false);
    handleShowToast('You have signed out successfully.', 'success');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Initializing Campus Sentinel...
      </div>
    );
  }

  // Render Public Concern Form
  if (isPublicMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar
          currentUser={currentUser}
          currentRole="PUBLIC"
          isAdminSession={isAdminSession}
          onViewAsRole={handleViewAsRole}
          onRoleSwitch={handleRoleSwitch}
          onLogout={handleLogout}
          onNavigatePublic={() => setIsPublicMode(true)}
        />
        <PublicConcernPage
          onBackToApp={() => setIsPublicMode(false)}
          onShowToast={handleShowToast}
        />
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
      </div>
    );
  }

  // If not authenticated, render Login Page
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar
          currentUser={null}
          currentRole="PUBLIC"
          isAdminSession={false}
          onViewAsRole={handleViewAsRole}
          onRoleSwitch={handleRoleSwitch}
          onLogout={handleLogout}
          onNavigatePublic={() => setIsPublicMode(true)}
        />
        <LoginPage
          onLoginSuccess={(user) => {
            let role = normalizeRole(user.role);
            if (user.email?.toLowerCase() === 'gersanibalerwin@gmail.com') {
              role = 'ADMIN';
            }
            const mappedUser = { ...user, role };
            setCurrentUser(mappedUser);
            setCurrentRole(role);
            if (role === 'ADMIN') {
              setIsAdminSession(true);
              sessionStorage.setItem('campus_sentinel_admin_session', 'true');
            } else {
              setIsAdminSession(false);
              sessionStorage.removeItem('campus_sentinel_admin_session');
            }

            // Check if first-time user profile setup is required
            if (user.profile_completed === false) {
              setIsFirstTimeProfile(true);
              setIsProfileModalOpen(true);
            }
          }}
          onNavigatePublic={() => setIsPublicMode(true)}
          onShowToast={handleShowToast}
        />
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      {/* Universal Header with Campus Branding & Role Controls */}
      <Navbar
        currentUser={currentUser}
        currentRole={currentRole}
        isAdminSession={isAdminSession}
        onViewAsRole={handleViewAsRole}
        onRoleSwitch={handleRoleSwitch}
        onLogout={handleLogout}
        onNavigatePublic={() => setIsPublicMode(true)}
        onOpenEditProfile={() => {
          setIsFirstTimeProfile(false);
          setIsProfileModalOpen(true);
        }}
      />

      {/* Main Role-Specific View */}
      <main className="flex-1 pb-16">
        {currentRole === 'STUDENT' && (
          <StudentPortal currentUser={currentUser} onShowToast={handleShowToast} />
        )}

        {currentRole === 'TEACHER' && (
          <TeacherPortal currentUser={currentUser} onShowToast={handleShowToast} />
        )}

        {(currentRole === 'COUNSELOR' || currentRole === 'GLC') && (
          <CounselorPortal currentUser={currentUser} onShowToast={handleShowToast} />
        )}

        {currentRole === 'ADMIN' && (
          <AdminPortal currentUser={currentUser} onShowToast={handleShowToast} />
        )}
      </main>

      {/* Edit Profile / First-Time Profile Creation Modal */}
      {currentUser && (
        <ProfileModal
          currentUser={currentUser}
          isOpen={isProfileModalOpen}
          isFirstTime={isFirstTimeProfile}
          onClose={() => setIsProfileModalOpen(false)}
          onProfileUpdated={(updatedUser) => {
            let role = normalizeRole(updatedUser.role);
            if (updatedUser.email?.toLowerCase() === 'gersanibalerwin@gmail.com') {
              role = 'ADMIN';
            }
            setCurrentUser({ ...updatedUser, role });
            setIsProfileModalOpen(false);
            setIsFirstTimeProfile(false);
          }}
          onShowToast={handleShowToast}
        />
      )}

      {/* Global Toast Container */}
      <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}

export default App;
