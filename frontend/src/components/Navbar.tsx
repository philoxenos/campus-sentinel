import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  LogOut,
  Shield,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import type { User } from '../types';
import { CampusLogo } from './CampusLogo';
import { useSettings } from '../contexts/SettingsContext';

interface NavbarProps {
  user: User | null;
  onLogout: () => void;
  onOpenProfile: () => void;
  onOpenDailyWidget: () => void;
  onOpenHotlines: () => void;
  onDemoSwitch: (email: string) => void;
}

const DEMO_PERSONAS = [
  { label: 'Admin (Registrar)', email: 'admin@sentinel.edu' },
  { label: 'Principal (Institutional)', email: 'principal@sentinel.edu' },
  { label: 'Counselor (Grades 7-8)', email: 'counselor.lim@sentinel.edu' },
  { label: 'Counselor (Grades 9-10)', email: 'counselor.santos@sentinel.edu' },
  { label: 'Counselor (Grades 11-12)', email: 'counselor.mendoza@sentinel.edu' },
  { label: 'Teacher + GLC (G9)', email: 'glc.reyes@sentinel.edu' },
  { label: 'Teacher + SWC (G9)', email: 'adviser.cruz@sentinel.edu' },
  { label: 'Teacher + GLC & SWC (G10)', email: 'adviser.delrosario@sentinel.edu' },
  { label: 'Student (G9)', email: 'student.juan@sentinel.edu' },
];

export function Navbar({
  user,
  onLogout,
  onOpenProfile,
  onOpenDailyWidget,
  onOpenHotlines,
  onDemoSwitch,
}: NavbarProps) {
  const { settings, authConfig } = useSettings();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const roleBadge = () => {
    if (!user) return null;
    const extras: string[] = [];
    if (user.role === 'TEACHER') {
      if (user.is_glc) extras.push(user.glc_grade_level ? `GLC G${user.glc_grade_level}` : 'GLC');
      if (user.is_swc_member) extras.push(user.swc_grade_level ? `SWC G${user.swc_grade_level}` : 'SWC');
    }
    if (user.role === 'COUNSELOR' && user.assigned_grade_start && user.assigned_grade_end) {
      extras.push(`G${user.assigned_grade_start}–${user.assigned_grade_end}`);
    }
    const suffix = extras.length > 0 ? ` · ${extras.join(' · ')}` : '';
    const palette: Record<string, string> = {
      STUDENT: 'bg-sky-50 text-sky-700 border-sky-200',
      TEACHER: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      COUNSELOR: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      PRINCIPAL: 'bg-amber-50 text-amber-800 border-amber-200',
      ADMIN: 'bg-rose-50 text-rose-700 border-rose-200',
    };
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${palette[user.role] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
        {user.role}
        {suffix}
      </span>
    );
  };

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-indigo-100 shadow-2xs">
      <div className="h-1 w-full bg-gradient-to-r from-indigo-600 via-sky-500 to-emerald-500" />
      {settings.maintenance_banner && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-xs font-medium text-amber-900 text-center">
          {settings.maintenance_banner}
        </div>
      )}
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <CampusLogo size={40} className="shrink-0 drop-shadow-xs" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold bg-gradient-to-r from-slate-900 via-indigo-900 to-slate-800 bg-clip-text text-transparent tracking-tight text-base truncate">
                {settings.system_title || 'CAMPUS SENTINEL'}
              </span>
              {settings.school_short_name && (
                <span className="hidden sm:inline-block text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {settings.school_short_name} · {settings.academic_year || '2026-2027'}
                </span>
              )}
              {roleBadge()}
            </div>
            <p className="text-xs text-slate-500 truncate hidden md:block">
              {settings.system_tagline || 'School Behavioral Monitoring & Early Warning System'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {user && authConfig.demo_mode && user.role === 'ADMIN' && (
            <div className="hidden lg:flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
              <Shield className="w-3.5 h-3.5 text-amber-700" />
              <select
                aria-label="Sandbox Persona Switcher"
                value={user.email}
                onChange={(e) => onDemoSwitch(e.target.value)}
                className="bg-transparent text-xs font-medium text-amber-900 focus:outline-none cursor-pointer"
              >
                <option value={user.email}>Switch Sandbox Role...</option>
                {DEMO_PERSONAS.map((p) => (
                  <option key={p.email} value={p.email}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {user && (
            <button
              type="button"
              onClick={onOpenDailyWidget}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-gradient-to-r from-indigo-50 to-sky-50 text-indigo-700 hover:from-indigo-100 hover:to-sky-100 text-xs font-semibold transition-all cursor-pointer shadow-2xs"
              title="Open Daily Verse & Word of the Day"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden sm:inline">Daily Reflection</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHotlines}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50/90 text-rose-800 hover:bg-rose-100 text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
            <span className="hidden sm:inline">Safety &amp; Hotlines</span>
          </button>

          {user && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-full border border-slate-200 hover:border-indigo-300 bg-white transition-all cursor-pointer shadow-2xs"
              >
                <img
                  src={user.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(user.first_name || 'User')}`}
                  alt={`${user.first_name} ${user.last_name}`}
                  className="w-7 h-7 rounded-full object-cover bg-slate-100 ring-1 ring-indigo-100"
                />
                <div className="hidden md:block text-left leading-tight">
                  <div className="text-xs font-semibold text-slate-800">
                    {user.first_name} {user.last_name}
                  </div>
                  <div className="text-[10px] text-slate-500 max-w-[140px] truncate">{user.email}</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white shadow-xl border border-slate-200 py-1.5 z-50 animate-fade-slide">
                  <div className="px-3 py-2 border-b border-slate-100">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {user.first_name} {user.last_name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenProfile();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                    Edit Profile &amp; Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenDailyWidget();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    Daily Verse &amp; Word
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
