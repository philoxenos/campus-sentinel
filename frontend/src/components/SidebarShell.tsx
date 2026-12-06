import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { ModuleKey, User } from '../types';
import { CampusLogo } from './CampusLogo';
import { useSettings } from '../contexts/SettingsContext';
import { getPermittedDomainsForUser, hasModuleAccess, MODULE_BY_KEY } from '../config/modules';

const SIDEBAR_COLLAPSED_KEY = 'campus_sentinel_sidebar_collapsed';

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

export interface SidebarShellProps {
  user: User;
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
  comfortXL: boolean;
  onToggleComfortXL: () => void;
  onOpenProfile: () => void;
  onOpenDailyWidget: () => void;
  onOpenHotlines: () => void;
  onDemoSwitch: (email: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

interface CollapsedTooltipState {
  label: string;
  domain: string;
  top: number;
  left: number;
}

export function SidebarShell({
  user,
  activeModule,
  onSelectModule,
  comfortXL,
  onToggleComfortXL,
  onOpenProfile,
  onOpenDailyWidget,
  onOpenHotlines,
  onDemoSwitch,
  onLogout,
  children,
}: SidebarShellProps) {
  const { settings, authConfig } = useSettings();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tooltip, setTooltip] = useState<CollapsedTooltipState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const permittedDomains = useMemo(() => getPermittedDomainsForUser(user), [user]);
  const hasActiveAccess = hasModuleAccess(user, activeModule);
  const activeInfo = hasActiveAccess ? MODULE_BY_KEY[activeModule] : undefined;
  const ActiveIcon = activeInfo?.icon;
  const canDemoSwitch =
    authConfig.demo_mode && (user.hierarchy_rank >= 4 || user.role === 'ADMIN');

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const toggleCollapsed = () => {
    setTooltip(null);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore storage access errors in restricted browsers
      }
      return next;
    });
  };

  const handleSelectNav = (key: ModuleKey) => {
    onSelectModule(key);
    setMobileOpen(false);
    setTooltip(null);
  };

  const renderRoleBadge = () => {
    const extras: string[] = [];
    if (user.role === 'TEACHER') {
      if (user.is_glc) {
        extras.push(user.glc_grade_level ? `GLC G${user.glc_grade_level}` : 'GLC');
      }
      if (user.is_swc_member) {
        extras.push(user.swc_grade_level ? `SWC G${user.swc_grade_level}` : 'SWC');
      }
    }
    if (
      user.role === 'COUNSELOR' &&
      user.assigned_grade_start &&
      user.assigned_grade_end
    ) {
      extras.push(`G${user.assigned_grade_start}–${user.assigned_grade_end}`);
    }
    const baseLabel = user.is_super_admin ? 'SUPER ADMIN' : user.role;
    const suffix = extras.length > 0 ? ` · ${extras.join(' · ')}` : '';

    const palette: Record<string, string> = {
      STUDENT:
        'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
      TEACHER:
        'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
      COUNSELOR:
        'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
      PRINCIPAL:
        'bg-amber-50 text-amber-900 border-amber-300',
      ADMIN:
        'bg-[var(--up-maroon)] text-white border-[var(--up-maroon-lip)]',
    };

    const badgeClasses = user.is_super_admin
      ? 'bg-[var(--up-gold)] text-[var(--up-gold-ink)] border-[var(--up-gold-lip)]'
      : palette[user.role] || 'bg-stone-100 text-stone-800 border-stone-300';

    return (
      <span
        className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider border-2 shrink-0 ${badgeClasses}`}
      >
        {baseLabel}
        {suffix}
      </span>
    );
  };

  const renderNavContent = (isCollapsed: boolean) => (
    <>
      <div
        className={`bg-gradient-to-br from-[#7B1113] via-[#680D0F] to-[#4F090B] text-white border-b-4 border-[var(--up-gold)] shrink-0 ${
          isCollapsed ? 'px-3 py-4 flex justify-center' : 'px-5 py-5'
        }`}
      >
        <div
          className={`flex items-center ${
            isCollapsed ? 'justify-center' : 'gap-3.5'
          } min-w-0`}
        >
          <CampusLogo
            size={isCollapsed ? 44 : 48}
            animated
            className="shrink-0 drop-shadow-sm"
          />
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-black tracking-tight leading-tight truncate text-white">
                {settings.system_title || 'CAMPUS SENTINEL'}
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--up-gold)] truncate">
                <span>{settings.school_short_name || 'UPIS'}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.academic_year || '2026-2027'}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <nav
        aria-label="Workspace modules"
        className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5"
      >
        {permittedDomains.length === 0 ? (
          <div className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)] p-4 text-center">
            {!isCollapsed && (
              <p className="text-base font-bold text-[var(--ink-muted)]">
                No modules assigned to this account.
              </p>
            )}
          </div>
        ) : (
          permittedDomains.map((domain, idx) => (
            <div key={domain.id} className="space-y-1.5">
              {isCollapsed ? (
                <>
                  {idx > 0 && (
                    <div className="mx-2 my-3 border-t-2 border-[var(--border)]" />
                  )}
                  <span className="sr-only">{domain.label}</span>
                </>
              ) : (
                <div className="px-3 pb-1 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${domain.accentDotClass}`}
                      aria-hidden="true"
                    />
                    {domain.label}
                  </span>
                  <span className="text-xs font-extrabold text-[var(--ink-muted)] tabular-nums">
                    {domain.modules.length}
                  </span>
                </div>
              )}

              <ul className="space-y-1.5">
                {domain.modules.map((mod) => {
                  const Icon = mod.icon;
                  const isActive = mod.key === activeModule;
                  return (
                    <li key={mod.key}>
                      <button
                        type="button"
                        onClick={() => handleSelectNav(mod.key)}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={isCollapsed ? mod.label : undefined}
                        title={isCollapsed ? mod.label : undefined}
                        onMouseEnter={(e) => {
                          if (!isCollapsed) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          setTooltip({
                            label: mod.label,
                            domain: mod.domainLabel,
                            top: rect.top + rect.height / 2,
                            left: rect.right + 12,
                          });
                        }}
                        onFocus={(e) => {
                          if (!isCollapsed) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          setTooltip({
                            label: mod.label,
                            domain: mod.domainLabel,
                            top: rect.top + rect.height / 2,
                            left: rect.right + 12,
                          });
                        }}
                        onMouseLeave={() => setTooltip(null)}
                        onBlur={() => setTooltip(null)}
                        className={`group w-full min-h-[48px] flex items-center rounded-2xl border-2 text-base font-bold transition-all cursor-pointer ${
                          isCollapsed
                            ? 'justify-center px-2 py-3'
                            : 'gap-3.5 py-3 px-4 text-left'
                        } ${
                          isActive
                            ? 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon)] border-b-4 shadow-xs'
                            : 'bg-transparent text-[var(--ink)] border-transparent hover:bg-[var(--canvas)] hover:border-[var(--border)]'
                        }`}
                      >
                        <Icon
                          className={`w-5 h-5 shrink-0 transition-colors ${
                            isActive
                              ? 'text-[var(--up-maroon)]'
                              : 'text-[var(--ink-muted)] group-hover:text-[var(--up-maroon)]'
                          }`}
                        />
                        {!isCollapsed && (
                          <span className="truncate leading-snug">{mod.label}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </nav>
    </>
  );

  const avatarSrc =
    user.avatar_url ||
    `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
      user.first_name || 'User'
    )}`;

  return (
    <div className="min-h-screen flex bg-transparent text-[var(--ink)]">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 bg-white border-r-2 border-[var(--border)] transition-[width] duration-200 z-30 ${
          collapsed ? 'lg:w-[96px]' : 'lg:w-[320px]'
        }`}
      >
        {renderNavContent(collapsed)}

        <div className="p-3.5 border-t-2 border-[var(--border)] bg-[var(--canvas)]/70 shrink-0">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
            title={collapsed ? 'Expand Menu' : 'Collapse Menu'}
            className="duo-btn duo-btn-outline w-full min-h-[48px] px-3 text-base font-extrabold"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-5 h-5 shrink-0 text-[var(--up-maroon)]" />
            ) : (
              <>
                <PanelLeftClose className="w-5 h-5 shrink-0 text-[var(--up-maroon)]" />
                <span>Collapse Menu</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Collapsed Rail Floating Tooltip */}
      {collapsed && tooltip && (
        <div
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
          className="fixed z-50 pointer-events-none -translate-y-1/2 hidden lg:block px-3.5 py-2 rounded-2xl bg-stone-900 text-white shadow-2xl border-2 border-stone-700 whitespace-nowrap"
        >
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--up-gold)]">
            {tooltip.domain}
          </div>
          <div className="text-base font-extrabold leading-snug">{tooltip.label}</div>
        </div>
      )}

      {/* Mobile Drawer Navigation */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-stone-950/55 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            className="relative z-10 w-[300px] max-w-[85vw] h-full bg-white border-r-2 border-[var(--border)] flex flex-col shadow-2xl animate-fade-slide"
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3.5 z-20 min-h-[48px] min-w-[48px] rounded-2xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            {renderNavContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {settings.maintenance_banner && (
          <div className="bg-[var(--up-gold-soft)] border-b-2 border-[var(--up-gold)] px-4 py-2 text-base font-bold text-[var(--up-gold-ink)] text-center">
            {settings.maintenance_banner}
          </div>
        )}

        {/* Slim Top Header Bar */}
        <header className="sticky top-0 z-20 min-h-[72px] bg-white/95 backdrop-blur-md border-b-2 border-[var(--border)] px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden duo-btn duo-btn-outline min-h-[48px] min-w-[48px] px-2.5 shrink-0"
            >
              <Menu className="w-6 h-6 text-[var(--up-maroon)]" />
            </button>

            {ActiveIcon && (
              <div className="hidden sm:flex w-11 h-11 rounded-2xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] items-center justify-center text-[var(--up-maroon)] shrink-0">
                <ActiveIcon className="w-5 h-5" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display text-lg sm:text-xl font-black text-[var(--ink)] tracking-tight truncate">
                  {activeInfo ? activeInfo.label : 'No Active Modules'}
                </h1>
                {renderRoleBadge()}
              </div>
              <p className="text-sm font-semibold text-[var(--ink-muted)] truncate hidden sm:block">
                {activeInfo?.domainLabel || settings.system_title || 'Workspace'} ·{' '}
                {settings.school_short_name || 'UPIS'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {canDemoSwitch && (
              <div className="hidden xl:flex items-center gap-2 min-h-[48px] px-3 rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] border-b-4">
                <Shield className="w-4 h-4 text-[var(--up-gold-ink)] shrink-0" />
                <select
                  aria-label="Sandbox Persona Switcher"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      onDemoSwitch(e.target.value);
                    }
                  }}
                  className="min-h-[48px] bg-transparent text-base font-extrabold text-[var(--up-gold-ink)] focus:outline-none cursor-pointer pr-1"
                >
                  <option value="">Switch Persona...</option>
                  {DEMO_PERSONAS.filter((p) => p.email !== user.email).map((p) => (
                    <option key={p.email} value={p.email}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleComfortXL}
              aria-pressed={comfortXL}
              title={
                comfortXL
                  ? 'Comfort XL larger text enabled (click to reset)'
                  : 'Switch to Comfort XL larger text'
              }
              className={`min-h-[48px] px-3.5 rounded-2xl border-2 border-b-4 font-extrabold text-base inline-flex items-center gap-2 cursor-pointer transition-all ${
                comfortXL
                  ? 'bg-[var(--up-gold)] border-[var(--up-gold-lip)] text-[var(--up-gold-ink)]'
                  : 'bg-white border-[var(--border)] border-b-[var(--border-lip)] text-[var(--ink)] hover:bg-[var(--canvas)]'
              }`}
            >
              <span className="font-display text-lg font-black leading-none">Aa</span>
              <span className="hidden 2xl:inline text-sm font-extrabold">
                {comfortXL ? 'Comfort XL' : 'Text Size'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenDailyWidget}
              title="Open Daily Reflection"
              className="min-h-[48px] px-3.5 rounded-2xl border-2 border-b-4 bg-[var(--up-green-soft)] border-[var(--up-green-border)] border-b-[var(--up-green)] text-[var(--up-green)] hover:bg-emerald-100/80 font-extrabold text-base inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-5 h-5 shrink-0" />
              <span className="hidden md:inline">Daily Reflection</span>
            </button>

            <button
              type="button"
              onClick={onOpenHotlines}
              title="Open Safety & Crisis Hotlines"
              className="min-h-[48px] px-3.5 rounded-2xl border-2 border-b-4 bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)] border-b-[var(--up-maroon)] text-[var(--up-maroon)] hover:bg-rose-100/80 font-extrabold text-base inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span className="hidden sm:inline">Hotlines</span>
            </button>

            {/* Profile Dropdown */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Open account menu"
                className="min-h-[48px] pl-2 pr-3 py-1 rounded-2xl border-2 border-b-4 border-[var(--border)] border-b-[var(--border-lip)] bg-white hover:bg-[var(--canvas)] flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <img
                  src={avatarSrc}
                  alt={`${user.first_name} ${user.last_name}`}
                  className="w-8 h-8 rounded-full object-cover bg-stone-100 ring-2 ring-[var(--up-maroon-border)] shrink-0"
                />
                <div className="hidden md:block text-left leading-tight max-w-[160px]">
                  <div className="text-sm font-extrabold text-[var(--ink)] truncate">
                    {user.first_name} {user.last_name}
                  </div>
                  <div className="text-xs font-semibold text-[var(--ink-muted)] truncate">
                    {user.email}
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 rounded-2xl bg-white shadow-2xl border-2 border-[var(--border)] border-b-4 py-2 z-50 animate-duo-pop"
                >
                  <div className="px-4 py-3 border-b-2 border-[var(--border)] space-y-1.5">
                    <div className="text-base font-extrabold text-[var(--ink)] truncate">
                      {user.first_name} {user.last_name}
                    </div>
                    <div className="text-sm font-medium text-[var(--ink-muted)] truncate">
                      {user.email}
                    </div>
                    <div className="pt-0.5">{renderRoleBadge()}</div>
                  </div>

                  <div className="py-1.5 px-2 space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenProfile();
                      }}
                      className="w-full min-h-[48px] px-3 py-2 rounded-xl text-left text-base font-bold text-[var(--ink)] hover:bg-[var(--canvas)] flex items-center gap-3 cursor-pointer"
                    >
                      <UserIcon className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
                      Edit Profile
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenDailyWidget();
                      }}
                      className="w-full min-h-[48px] px-3 py-2 rounded-xl text-left text-base font-bold text-[var(--ink)] hover:bg-[var(--canvas)] flex items-center gap-3 cursor-pointer md:hidden"
                    >
                      <Sparkles className="w-5 h-5 text-[var(--up-green)] shrink-0" />
                      Daily Reflection
                    </button>
                  </div>

                  {canDemoSwitch && (
                    <div className="xl:hidden px-4 py-2.5 border-t-2 border-[var(--border)] space-y-1.5">
                      <label
                        htmlFor="mobile-demo-switch"
                        className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--up-gold-ink)]"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        Sandbox Persona
                      </label>
                      <select
                        id="mobile-demo-switch"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            setMenuOpen(false);
                            onDemoSwitch(e.target.value);
                          }
                        }}
                        className="w-full min-h-[48px] px-3 rounded-xl border-2 border-[var(--up-gold)] bg-[var(--up-gold-soft)] text-base font-bold text-[var(--up-gold-ink)] cursor-pointer"
                      >
                        <option value="">Switch Persona...</option>
                        {DEMO_PERSONAS.filter((p) => p.email !== user.email).map(
                          (p) => (
                            <option key={p.email} value={p.email}>
                              {p.label}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  )}

                  <div className="my-1 border-t-2 border-[var(--border)]" />

                  <div className="px-2 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full min-h-[48px] px-3 py-2 rounded-xl text-left text-base font-extrabold text-[var(--up-maroon)] hover:bg-[var(--up-maroon-soft)] flex items-center gap-3 cursor-pointer"
                    >
                      <LogOut className="w-5 h-5 shrink-0" />
                      Log Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 pb-12">{children}</main>
      </div>
    </div>
  );
}
