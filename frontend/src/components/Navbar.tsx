import React from 'react';
import { LogOut, AlertTriangle, Eye } from 'lucide-react';
import { CampusLogo } from './CampusLogo';
import type { User, Role } from '../types';
import { normalizeRole } from '../types';

interface NavbarProps {
  currentUser: User | null;
  currentRole: Role;
  isAdminSession?: boolean;
  onViewAsRole?: (role: Role) => void;
  onRoleSwitch?: (roleKey: string) => void;
  onLogout: () => void;
  onNavigatePublic: () => void;
}

const ROLE_BADGES: Record<Role, { label: string; badgeClass: string }> = {
  STUDENT: {
    label: 'Student',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300 ring-1 ring-emerald-500/20',
  },
  TEACHER: {
    label: 'Teacher',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-300 ring-1 ring-blue-500/20',
  },
  COUNSELOR: {
    label: 'Guidance Counselor',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-300 ring-1 ring-purple-500/20',
  },
  GLC: {
    label: 'Grade Level Coordinator',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-300 ring-1 ring-amber-500/20',
  },
  ADMIN: {
    label: 'Admin',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-500/20',
  },
  PUBLIC: {
    label: 'Public Guest Portal',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300 ring-1 ring-slate-400/20',
  },
};

const ROLE_TO_DEMO_KEY: Record<Role, string> = {
  ADMIN: 'admin',
  COUNSELOR: 'counselor',
  GLC: 'glc',
  TEACHER: 'teacher',
  STUDENT: 'student',
  PUBLIC: 'public',
};

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  currentRole,
  isAdminSession = false,
  onViewAsRole,
  onRoleSwitch,
  onLogout,
  onNavigatePublic,
}) => {
  const canonicalRole = normalizeRole(currentRole);
  const activeBadge = ROLE_BADGES[canonicalRole] || ROLE_BADGES.PUBLIC;

  // Determine if active user is an administrator or currently viewing in an admin session
  const isRealAdmin = Boolean(
    isAdminSession ||
      currentUser?.role === 'ADMIN' ||
      (currentUser?.role as string) === 'SUPER_ADMIN' ||
      currentUser?.email?.toLowerCase() === 'gersanibalerwin@gmail.com'
  );

  const handleViewAsSelect = (selectedRole: Role) => {
    if (onViewAsRole) {
      onViewAsRole(selectedRole);
    } else if (onRoleSwitch) {
      onRoleSwitch(ROLE_TO_DEMO_KEY[selectedRole] || 'admin');
    }
  };

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-slate-200/90 shadow-xs">
      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6">
        <div className="flex justify-between h-16 items-center gap-2">
          {/* Logo & Title */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 min-w-0">
            <CampusLogo className="w-9 h-9 sm:w-11 sm:h-11 shrink-0 drop-shadow-sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap sm:flex-nowrap">
                <span className="font-extrabold text-sm sm:text-lg text-slate-900 tracking-tight whitespace-nowrap">
                  CAMPUS SENTINEL
                </span>
                <span
                  className={`text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${activeBadge.badgeClass}`}
                >
                  {activeBadge.label}
                </span>
              </div>
              <p className="hidden min-[420px]:block text-[10px] sm:text-[11px] text-slate-500 font-medium truncate max-w-[220px] sm:max-w-none">
                Academic Behavioral Monitoring &amp; Student Safety
              </p>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Admin "View As" Selector: Visible ONLY to logged-in Admins */}
            {isRealAdmin && (
              <div className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 text-xs transition shrink-0">
                <Eye className="w-3.5 h-3.5 text-indigo-600 shrink-0 hidden xs:inline" />
                <span className="text-[10px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider shrink-0">
                  View As:
                </span>
                <select
                  value={canonicalRole}
                  onChange={(e) => handleViewAsSelect(e.target.value as Role)}
                  className="bg-transparent font-semibold text-xs text-slate-800 focus:outline-hidden cursor-pointer"
                  aria-label="Admin View As Perspective"
                >
                  <option value="ADMIN">Admin</option>
                  <option value="COUNSELOR">Guidance Counselor</option>
                  <option value="GLC">Grade Level Coord (GLC)</option>
                  <option value="TEACHER">Teacher</option>
                  <option value="STUDENT">Student</option>
                </select>
              </div>
            )}

            {/* Public report shortcut button (Desktop/Tablet) */}
            <button
              onClick={onNavigatePublic}
              className="hidden lg:flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded-lg transition shrink-0"
              title="Open Public Incident Form"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Public Report</span>
            </button>

            {/* User Info & Avatar */}
            {currentUser && (
              <div className="flex items-center gap-2 sm:gap-3 pl-2 sm:pl-3 border-l border-slate-200 shrink-0">
                <img
                  src={
                    currentUser.avatar_url ||
                    `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUser.first_name}`
                  }
                  alt={currentUser.first_name}
                  className="w-8 h-8 rounded-full border border-slate-300 bg-slate-100 shrink-0"
                />
                <div className="hidden md:block text-left max-w-[140px] truncate">
                  <div className="text-xs font-semibold text-slate-800 leading-tight truncate">
                    {currentUser.first_name} {currentUser.last_name}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">{currentUser.email}</div>
                </div>
                <button
                  onClick={onLogout}
                  title="Sign Out"
                  aria-label="Sign Out"
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
