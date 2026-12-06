import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import type {
  PermissionDefinition,
  RBACMatrixResponse,
  RBACMatrixUser,
  Role,
  User,
} from '../types';
import { api } from '../services/api';

export interface PermissionMatrixPanelProps {
  currentUser: User;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const DOMAIN_TABS = [
  { id: 'ALL', label: 'All Domains' },
  { id: 'Wellness', label: 'Wellness' },
  { id: 'Monitoring', label: 'Monitoring' },
  { id: 'Counseling', label: 'Counseling' },
  { id: 'Principal', label: 'Principal' },
  { id: 'Administration', label: 'Administration' },
] as const;

const ROLE_FILTERS: Array<{ id: 'ALL' | Role; label: string }> = [
  { id: 'ALL', label: 'All Roles' },
  { id: 'ADMIN', label: 'Admin' },
  { id: 'PRINCIPAL', label: 'Principal' },
  { id: 'COUNSELOR', label: 'Counselor' },
  { id: 'TEACHER', label: 'Teacher' },
  { id: 'STUDENT', label: 'Student' },
];

const ROLE_BADGE_MAP: Record<Role, string> = {
  ADMIN: 'bg-[var(--up-maroon)] text-white border-[var(--up-maroon-lip)]',
  PRINCIPAL: 'bg-amber-50 text-amber-900 border-amber-300',
  COUNSELOR: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
  TEACHER: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  STUDENT: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
};

function getBaselineDefaultsForUser(
  u: RBACMatrixUser,
  roleDefaults: Record<string, Record<string, boolean>>
): Record<string, boolean> {
  const base = { ...(roleDefaults[u.role] || {}) };
  if (u.role === 'TEACHER') {
    base.incident_glc = Boolean(u.is_glc);
    base.incident_swc = Boolean(u.is_swc_member);
  }
  return base;
}

function getLockStatusMeta(u: RBACMatrixUser) {
  switch (u.lock_reason) {
    case 'SELF':
      return {
        label: 'Your Account — Protected',
        badgeClass: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
        Icon: Lock,
      };
    case 'FULL_ACCESS_ROLE':
      return {
        label: 'Full Access — Role Inherited',
        badgeClass: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
        Icon: Crown,
      };
    case 'EQUAL_OR_HIGHER_RANK':
      return {
        label: 'Higher / Equal Role — Read Only',
        badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
        Icon: Lock,
      };
    default:
      if (!u.can_edit_permissions) {
        return {
          label: 'Protected — Read Only',
          badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
          Icon: Lock,
        };
      }
      return {
        label: 'Editable',
        badgeClass: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
        Icon: ShieldCheck,
      };
  }
}

export function PermissionMatrixPanel({
  currentUser,
  onSuccess,
  onError,
}: PermissionMatrixPanelProps) {
  const [matrix, setMatrix] = useState<RBACMatrixResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingUserIds, setSavingUserIds] = useState<Record<number, boolean>>({});

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL');
  const [domainTab, setDomainTab] = useState<string>('ALL');
  const [drafts, setDrafts] = useState<Record<number, Record<string, boolean>>>({});

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadMatrix = useCallback(async (quiet = false) => {
    if (quiet) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await api.rbac.getMatrix();
      setMatrix(res);
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Unable to load permission matrix.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMatrix(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadMatrix]);

  const actorEffective = useMemo(() => {
    if (!matrix) return currentUser.effective_permissions || {};
    const actorRow = matrix.users.find((u) => u.id === matrix.actor_id);
    return actorRow?.effective_permissions || currentUser.effective_permissions || {};
  }, [matrix, currentUser.effective_permissions]);

  const catalog: PermissionDefinition[] = useMemo(
    () => matrix?.permission_catalog || [],
    [matrix]
  );

  const visibleColumns = useMemo(() => {
    if (domainTab === 'ALL') return catalog;
    return catalog.filter((d) => d.group === domainTab);
  }, [catalog, domainTab]);

  const domainCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: catalog.length };
    for (const def of catalog) {
      counts[def.group] = (counts[def.group] || 0) + 1;
    }
    return counts;
  }, [catalog]);

  const roleCounts = useMemo(() => {
    const list = matrix?.users || [];
    const counts: Record<string, number> = { ALL: list.length };
    for (const u of list) {
      counts[u.role] = (counts[u.role] || 0) + 1;
    }
    return counts;
  }, [matrix]);

  const filteredUsers = useMemo(() => {
    const list = matrix?.users || [];
    const q = search.trim().toLowerCase();
    return list.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      const fullName = `${u.first_name} ${u.last_name}`.toLowerCase();
      const roleLabel = u.is_super_admin ? 'super_admin admin' : u.role.toLowerCase();
      return (
        fullName.includes(q) ||
        u.email.toLowerCase().includes(q) ||
        roleLabel.includes(q)
      );
    });
  }, [matrix, roleFilter, search]);

  const dirtyUserCount = useMemo(() => {
    if (!matrix) return 0;
    return matrix.users.reduce((acc, u) => {
      const draft = drafts[u.id];
      if (!draft) return acc;
      const changed = catalog.some(
        (d) =>
          draft[d.key] !== undefined &&
          draft[d.key] !== Boolean(u.effective_permissions?.[d.key])
      );
      return changed ? acc + 1 : acc;
    }, 0);
  }, [matrix, drafts, catalog]);

  const handleTogglePermission = (u: RBACMatrixUser, key: string) => {
    if (!u.can_edit_permissions || !actorEffective[key]) return;
    setDrafts((prev) => {
      const savedVal = Boolean(u.effective_permissions?.[key]);
      const currentDraft = prev[u.id] || {};
      const currentVal =
        currentDraft[key] !== undefined ? currentDraft[key] : savedVal;
      const nextVal = !currentVal;
      const updatedUserDraft = { ...currentDraft, [key]: nextVal };

      // Prune entries that match saved server state so dirty state stays exact.
      if (nextVal === savedVal) {
        delete updatedUserDraft[key];
      }
      if (Object.keys(updatedUserDraft).length === 0) {
        const nextAll = { ...prev };
        delete nextAll[u.id];
        return nextAll;
      }
      return { ...prev, [u.id]: updatedUserDraft };
    });
  };

  const handleDiscardUserDraft = (userId: number) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  };

  const handleSaveUser = async (u: RBACMatrixUser) => {
    const userDraft = drafts[u.id];
    if (!userDraft || !u.can_edit_permissions || savingUserIds[u.id]) return;

    const changedPayload: Record<string, boolean> = {};
    for (const def of catalog) {
      if (
        userDraft[def.key] !== undefined &&
        userDraft[def.key] !== Boolean(u.effective_permissions?.[def.key])
      ) {
        changedPayload[def.key] = userDraft[def.key];
      }
    }
    if (Object.keys(changedPayload).length === 0) return;

    setSavingUserIds((prev) => ({ ...prev, [u.id]: true }));
    try {
      await api.rbac.updateUserPermissions(u.id, { permissions: changedPayload });
      handleDiscardUserDraft(u.id);
      await loadMatrix(true);
      onSuccess(
        `Saved ${Object.keys(changedPayload).length} permission update${
          Object.keys(changedPayload).length === 1 ? '' : 's'
        } for ${u.first_name} ${u.last_name}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving permission changes.');
    } finally {
      setSavingUserIds((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
    }
  };

  const handleResetToDefaults = async (u: RBACMatrixUser) => {
    if (!u.can_reset_to_default || savingUserIds[u.id]) return;
    setSavingUserIds((prev) => ({ ...prev, [u.id]: true }));
    try {
      await api.rbac.updateUserPermissions(u.id, { reset_to_default: true });
      handleDiscardUserDraft(u.id);
      await loadMatrix(true);
      onSuccess(`Restored ${u.role} role defaults for ${u.first_name} ${u.last_name}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed restoring role defaults.');
    } finally {
      setSavingUserIds((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
    }
  };

  if (loading && !matrix) {
    return (
      <div className="duo-card p-8 text-center text-base font-bold text-[var(--ink-muted)]">
        Loading User Permission Matrix...
      </div>
    );
  }

  const editableCount = (matrix?.users || []).filter((u) => u.can_edit_permissions).length;
  const customOverrideCount = (matrix?.users || []).filter(
    (u) => Object.keys(u.custom_permissions || {}).length > 0
  ).length;
  const actorRank = matrix?.actor_rank ?? currentUser.hierarchy_rank;

  return (
    <div className="w-full space-y-6 animate-fade-slide">
      {/* Header & Downward Hierarchy Explanation */}
      <div className="duo-card overflow-hidden">
        <div className="bg-gradient-to-r from-[var(--up-maroon-soft)] via-white to-[var(--up-gold-soft)] p-6 sm:p-7 border-b-2 border-[var(--border)] flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--up-maroon)] border-2 border-[var(--up-maroon-lip)] flex items-center justify-center text-white shrink-0 shadow-xs">
              <KeyRound className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-extrabold text-[var(--ink)] tracking-tight">
                  User Permission Matrix
                </h1>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold uppercase tracking-wider bg-[var(--up-green-soft)] text-[var(--up-green)] border-2 border-[var(--up-green-border)]">
                  <ShieldCheck className="w-4 h-4" />
                  Your Rank: {actorRank}
                </span>
                {dirtyUserCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold)] text-[var(--up-gold-ink)] border-2 border-[var(--up-gold-lip)]">
                    {dirtyUserCount} Row{dirtyUserCount === 1 ? '' : 's'} With Unsaved Changes
                  </span>
                )}
              </div>
              <p className="text-base text-[var(--ink-muted)] leading-relaxed max-w-4xl">
                Downward Hierarchy Rule: You can customize module access only for accounts strictly below your own hierarchy rank, and you can only grant or revoke modules that your own account holds. Your account, equal/higher ranks, and Admin accounts are protected as read-only.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="px-4 py-2.5 rounded-2xl bg-white border-2 border-[var(--border)] text-center min-w-[110px]">
              <div className="text-[13px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Editable
              </div>
              <div className="text-xl font-black text-[var(--up-green)] tabular-nums">
                {editableCount}
              </div>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-white border-2 border-[var(--border)] text-center min-w-[110px]">
              <div className="text-[13px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Customized
              </div>
              <div className="text-xl font-black text-[var(--up-maroon)] tabular-nums">
                {customOverrideCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadMatrix(true)}
              disabled={refreshing}
              className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2.5 text-base"
            >
              <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Search, Role Filters, and Domain Group Tabs */}
        <div className="p-5 sm:p-6 space-y-5 bg-[var(--canvas)]/60">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="relative w-full lg:max-w-md">
              <Search className="w-5 h-5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search accounts by name, email, or role"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, or role..."
                className="w-full min-h-[48px] pl-11 pr-4 py-2.5 rounded-2xl border-2 border-[var(--border)] bg-white text-base font-medium"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by role">
              {ROLE_FILTERS.map((rf) => {
                const active = roleFilter === rf.id;
                const count = roleCounts[rf.id] ?? 0;
                return (
                  <button
                    key={rf.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRoleFilter(rf.id)}
                    className={`duo-btn min-h-[48px] px-4 py-2 text-base ${
                      active ? 'duo-btn-maroon' : 'duo-btn-outline'
                    }`}
                  >
                    <span>{rf.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[13px] font-extrabold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[var(--canvas)] text-[var(--ink-muted)] border border-[var(--border)]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-2 pt-2 border-t-2 border-[var(--border)]"
            role="group"
            aria-label="Filter permission columns by domain"
          >
            {DOMAIN_TABS.map((dt) => {
              const active = domainTab === dt.id;
              const count = domainCounts[dt.id] ?? 0;
              return (
                <button
                  key={dt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDomainTab(dt.id)}
                  className={`duo-btn min-h-[48px] px-4 py-2 text-base ${
                    active ? 'duo-btn-green' : 'duo-btn-outline'
                  }`}
                >
                  <span>{dt.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[13px] font-extrabold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--canvas)] text-[var(--ink-muted)] border border-[var(--border)]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Legend Bar */}
      <div className="flex flex-wrap items-center gap-4 px-2 text-[14px] font-semibold text-[var(--ink-muted)]">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-4 h-4 rounded-full bg-[var(--up-green)] border border-[var(--up-green-lip)]" />
          Enabled Module
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-4 h-4 rounded bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)]" />
          Custom Override (Differs from Role Default)
        </span>
        <span className="inline-flex items-center gap-2">
          <Lock className="w-4 h-4 text-stone-500" />
          Locked (Protected Account or Unheld Key)
        </span>
      </div>

      {/* Matrix Table */}
      <div className="duo-card overflow-hidden">
        {filteredUsers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-lg font-extrabold text-[var(--ink)]">No matching accounts found</p>
            <p className="text-base text-[var(--ink-muted)]">
              Adjust your search text or role filter to view user permissions.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-base border-collapse">
              <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)]">
                <tr>
                  <th className="py-4 px-4 text-left align-bottom min-w-[330px] lg:sticky lg:left-0 lg:z-20 bg-[var(--canvas)] border-r-2 border-[var(--border)]">
                    <div className="text-base font-extrabold text-[var(--ink)]">
                      Account, Role &amp; Actions ({filteredUsers.length})
                    </div>
                    <div className="text-[13px] font-semibold text-[var(--ink-muted)] mt-0.5">
                      Save per row or restore role defaults
                    </div>
                  </th>
                  {visibleColumns.map((def) => {
                    const actorHolds = Boolean(actorEffective[def.key]);
                    return (
                      <th
                        key={def.key}
                        title={def.description}
                        className="py-4 px-4 text-center align-bottom min-w-[155px] border-r border-[var(--border)] last:border-r-0"
                      >
                        <div className="space-y-1.5">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[13px] font-bold bg-white text-[var(--ink-muted)] border border-[var(--border)]">
                            {def.group}
                          </span>
                          <div className="text-base font-extrabold text-[var(--ink)] leading-snug">
                            {def.label}
                          </div>
                          {!actorHolds && (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[13px] font-bold bg-stone-200 text-stone-700">
                              <Lock className="w-3.5 h-3.5" />
                              Unheld Key
                            </div>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y-2 divide-[var(--border)]">
                {filteredUsers.map((u) => {
                  const lockMeta = getLockStatusMeta(u);
                  const LockIcon = lockMeta.Icon;
                  const savedPerms = u.effective_permissions || {};
                  const userDraft = drafts[u.id] || {};
                  const baseline = getBaselineDefaultsForUser(u, matrix?.role_defaults || {});

                  const isDirty = catalog.some(
                    (d) =>
                      userDraft[d.key] !== undefined &&
                      userDraft[d.key] !== Boolean(savedPerms[d.key])
                  );
                  const isSaving = Boolean(savingUserIds[u.id]);
                  const hasCustomOverrides = Object.keys(u.custom_permissions || {}).length > 0;
                  const enabledCount = catalog.filter((d) => {
                    const val =
                      userDraft[d.key] !== undefined
                        ? userDraft[d.key]
                        : Boolean(savedPerms[d.key]);
                    return val;
                  }).length;

                  const stickyCellBg = isDirty
                    ? 'bg-[#FEF9E6]'
                    : !u.can_edit_permissions
                    ? 'bg-stone-50'
                    : 'bg-white';

                  return (
                    <tr
                      key={u.id}
                      className={`transition-colors ${
                        isDirty
                          ? 'bg-[var(--up-gold-soft)]/50'
                          : !u.can_edit_permissions
                          ? 'bg-stone-50/60'
                          : 'hover:bg-[var(--canvas)]/50'
                      }`}
                    >
                      <td
                        className={`py-4 px-4 align-top lg:sticky lg:left-0 lg:z-10 border-r-2 border-[var(--border)] ${stickyCellBg}`}
                      >
                        <div className="space-y-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-extrabold text-[var(--ink)]">
                                {u.first_name} {u.last_name}
                              </span>
                              {u.is_super_admin ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[13px] font-extrabold uppercase tracking-wider bg-[var(--up-gold)] text-[var(--up-gold-ink)] border-2 border-[var(--up-gold-lip)]">
                                  <Crown className="w-3.5 h-3.5" />
                                  SUPER_ADMIN
                                </span>
                              ) : (
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-extrabold uppercase tracking-wider border ${
                                    ROLE_BADGE_MAP[u.role] || 'bg-stone-100 text-stone-800 border-stone-300'
                                  }`}
                                >
                                  {u.role}
                                </span>
                              )}
                            </div>
                            <div className="text-[14px] text-[var(--ink-muted)] mt-0.5 break-all">
                              {u.email}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold border ${lockMeta.badgeClass}`}
                            >
                              <LockIcon className="w-3.5 h-3.5 shrink-0" />
                              {lockMeta.label}
                            </span>

                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[13px] font-bold bg-[var(--canvas)] text-[var(--ink)] border border-[var(--border)] tabular-nums">
                              {enabledCount}/{catalog.length} Enabled
                            </span>

                            {hasCustomOverrides && (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border border-[var(--up-gold)]">
                                Custom Overrides
                              </span>
                            )}

                            {isDirty && (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon)] text-white">
                                Unsaved Edits
                              </span>
                            )}
                          </div>

                          {u.can_edit_permissions && !u.can_reset_to_default && (
                            <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[13px] font-semibold text-amber-900">
                              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>
                                Reset locked: account holds overrides on modules outside your access.
                              </span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={!u.can_edit_permissions || !isDirty || isSaving}
                              onClick={() => void handleSaveUser(u)}
                              className="duo-btn duo-btn-green min-h-[48px] px-4 py-2 text-base"
                            >
                              <Save className="w-4 h-4" />
                              <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={!u.can_reset_to_default || isSaving}
                              onClick={() => void handleResetToDefaults(u)}
                              title={
                                !u.can_reset_to_default
                                  ? 'Resetting defaults is locked for this account.'
                                  : `Restore default permissions for ${u.role}`
                              }
                              className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base"
                            >
                              <RotateCcw className="w-4 h-4" />
                              <span>Reset Role Defaults</span>
                            </button>

                            {isDirty && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleDiscardUserDraft(u.id)}
                                className="duo-btn duo-btn-outline min-h-[48px] px-3.5 py-2 text-base"
                              >
                                <Undo2 className="w-4 h-4" />
                                <span>Discard</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>

                      {visibleColumns.map((def) => {
                        const savedVal = Boolean(savedPerms[def.key]);
                        const currentVal =
                          userDraft[def.key] !== undefined ? userDraft[def.key] : savedVal;
                        const isCellDirty =
                          userDraft[def.key] !== undefined && userDraft[def.key] !== savedVal;
                        const isCustomOverride = currentVal !== Boolean(baseline[def.key]);
                        const actorHoldsKey = Boolean(actorEffective[def.key]);
                        const switchDisabled = !u.can_edit_permissions || !actorHoldsKey || isSaving;

                        let lockHint = '';
                        if (!u.can_edit_permissions) {
                          lockHint = lockMeta.label;
                        } else if (!actorHoldsKey) {
                          lockHint = 'Locked: your account does not hold this permission key.';
                        }

                        return (
                          <td
                            key={def.key}
                            className={`py-4 px-4 text-center border-r border-[var(--border)] last:border-r-0 ${
                              isCellDirty
                                ? 'bg-[var(--up-maroon-soft)]/60'
                                : isCustomOverride
                                ? 'bg-[var(--up-gold-soft)]/55'
                                : ''
                            }`}
                          >
                            <div className="flex flex-col items-center justify-center gap-1.5">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={currentVal}
                                aria-label={`${def.label} for ${u.first_name} ${u.last_name}${
                                  lockHint ? ` (${lockHint})` : ''
                                }`}
                                disabled={switchDisabled}
                                title={lockHint || def.description}
                                onClick={() => handleTogglePermission(u, def.key)}
                                className={`relative inline-flex items-center w-[48px] h-[28px] rounded-full border-2 transition-colors ${
                                  currentVal
                                    ? 'bg-[var(--up-green)] border-[var(--up-green-lip)]'
                                    : 'bg-stone-300 border-stone-400'
                                } ${
                                  switchDisabled
                                    ? 'opacity-55 cursor-not-allowed'
                                    : 'cursor-pointer hover:brightness-105'
                                } ${isCellDirty ? 'ring-2 ring-[var(--up-maroon)] ring-offset-2' : ''}`}
                              >
                                <span
                                  className={`inline-block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                                    currentVal ? 'translate-x-[21px]' : 'translate-x-[2px]'
                                  }`}
                                />
                              </button>

                              {!actorHoldsKey && u.can_edit_permissions ? (
                                <span className="inline-flex items-center gap-1 text-[13px] font-bold text-stone-600">
                                  <Lock className="w-3.5 h-3.5" />
                                  Unheld
                                </span>
                              ) : isCellDirty ? (
                                <span className="text-[13px] font-extrabold text-[var(--up-maroon)]">
                                  {currentVal ? 'Granting' : 'Revoking'}
                                </span>
                              ) : isCustomOverride ? (
                                <span className="text-[13px] font-bold text-[var(--up-gold-ink)]">
                                  Custom
                                </span>
                              ) : (
                                <span className="text-[13px] font-semibold text-[var(--ink-muted)]">
                                  {currentVal ? 'On' : 'Off'}
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
