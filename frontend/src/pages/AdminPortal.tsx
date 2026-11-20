import React, { useState, useEffect } from 'react';
import { 
  Users, ShieldCheck, Activity, Search, RefreshCw, 
  UserX, UserCheck, AlertTriangle, CheckCircle2, Plus, KeyRound,
  Sliders, School, PhoneCall, ShieldAlert, Save, Download,
  Check
} from 'lucide-react';
import { api } from '../services/api';
import type { User, AuditLog, Role } from '../types';
import { normalizeRole } from '../types';

interface AdminPortalProps {
  currentUser: User;
  onShowToast: (message: string, type: 'error' | 'success' | 'warning', title?: string) => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({ currentUser, onShowToast }) => {
  const [activeTab, setActiveTab] = useState<'users' | 'settings' | 'audit'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [searchUser, setSearchUser] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deactivated'>('all');

  // Deactivation / Activation confirmation modal
  const [pendingStatusUser, setPendingStatusUser] = useState<User | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Enroll User Modal
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [enrollEmail, setEnrollEmail] = useState('');
  const [enrollFirstName, setEnrollFirstName] = useState('');
  const [enrollLastName, setEnrollLastName] = useState('');
  const [enrollRole, setEnrollRole] = useState<Role>('STUDENT');
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [resettingMfaUserId, setResettingMfaUserId] = useState<number | null>(null);

  // Super Admin System Configuration & Customization
  const [settings, setSettings] = useState<Record<string, string>>({
    school_name: 'University of the Philippines Integrated School',
    school_short_name: 'UPIS',
    system_title: 'CAMPUS SENTINEL',
    system_tagline: 'Academic Behavioral Monitoring & Student Safety System',
    academic_year: '2026-2027',
    academic_quarter: 'Quarter 2',
    emergency_campus_security: '(02) 8981-8500 loc. 4000',
    emergency_national: '911',
    emergency_crisis_hotline: '1553 (0917-899-USAP)',
    guidance_office_location: 'Room 204, Administration Bldg.',
    guidance_office_email: 'guidance@sentinel.edu',
    alert_absence_threshold: '3',
    allow_public_submissions: 'true',
    super_admin_email: 'gersanibalerwin@gmail.com',
  });
  const [stats, setStats] = useState<any>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [uList, logs, settingsRes, statsRes] = await Promise.all([
        api.getUsers().catch(() => []),
        api.getAuditLogs().catch(() => []),
        api.getSystemSettings().catch(() => ({ settings: {} })),
        api.getSystemStats().catch(() => null),
      ]);
      setUsers(uList);
      setAuditLogs(logs);
      if (settingsRes?.settings && Object.keys(settingsRes.settings).length > 0) {
        setSettings(prev => ({ ...prev, ...settingsRes.settings }));
      }
      if (statsRes) {
        setStats(statsRes);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRoleChange = async (userId: number, newRole: string) => {
    try {
      await api.updateUserRole(userId, newRole);
      setUsers(prev => prev.map(u => (u.id === userId ? { ...u, role: newRole as any } : u)));
      onShowToast(`User role updated to ${newRole}. Recorded in audit trail.`, 'success', 'RBAC Updated');
      const updatedLogs = await api.getAuditLogs();
      setAuditLogs(updatedLogs);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to update role', 'error');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!pendingStatusUser) return;
    const target = pendingStatusUser;
    const nextStatus = !target.is_active;

    setIsUpdatingStatus(true);
    try {
      const updated = await api.updateUserStatus(target.id, nextStatus);
      setUsers(prev => prev.map(u => (u.id === target.id ? { ...u, is_active: updated.is_active } : u)));
      const actionWord = nextStatus ? 'activated' : 'deactivated';
      onShowToast(
        `Account for ${target.first_name} ${target.last_name} (${target.email}) has been ${actionWord}. Recorded in audit trail.`,
        nextStatus ? 'success' : 'warning',
        `Account ${nextStatus ? 'Activated' : 'Deactivated'}`
      );
      setPendingStatusUser(null);
      const updatedLogs = await api.getAuditLogs();
      setAuditLogs(updatedLogs);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to update account status', 'error');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleEnrollUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollEmail.trim() || !enrollFirstName.trim() || !enrollLastName.trim()) {
      onShowToast('Please fill in all required fields (Email, First Name, Last Name).', 'error');
      return;
    }

    setIsEnrolling(true);
    try {
      const newUser = await api.createUser({
        email: enrollEmail.trim().toLowerCase(),
        first_name: enrollFirstName.trim(),
        last_name: enrollLastName.trim(),
        role: enrollRole,
      });

      setUsers(prev => [newUser, ...prev.filter(u => u.id !== newUser.id)]);
      onShowToast(
        `User ${newUser.first_name} ${newUser.last_name} enrolled successfully with role ${newUser.role}.`,
        'success',
        'User Enrolled'
      );
      setEnrollEmail('');
      setEnrollFirstName('');
      setEnrollLastName('');
      setEnrollRole('STUDENT');
      setShowEnrollModal(false);

      const updatedLogs = await api.getAuditLogs();
      setAuditLogs(updatedLogs);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to enroll user', 'error');
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleResetMFA = async (targetUser: User) => {
    setResettingMfaUserId(targetUser.id);
    try {
      await api.resetUserMFA(targetUser.id);
      onShowToast(
        `MFA has been reset for ${targetUser.first_name} ${targetUser.last_name}. They will scan a new QR code on their next login.`,
        'success',
        'MFA Reset'
      );
      const updatedLogs = await api.getAuditLogs();
      setAuditLogs(updatedLogs);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to reset MFA', 'error');
    } finally {
      setResettingMfaUserId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      await api.updateSystemSettings(settings);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 3000);
      onShowToast('System customization and campus settings saved successfully!', 'success', 'Settings Applied');
      const updatedLogs = await api.getAuditLogs();
      setAuditLogs(updatedLogs);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to save system settings', 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleExportAuditLogs = () => {
    if (auditLogs.length === 0) {
      onShowToast('No audit logs available to export.', 'warning');
      return;
    }
    const headers = ['ID', 'Timestamp', 'ActorEmail', 'ActorRole', 'ActionType', 'TargetResource', 'IPAddress', 'Metadata'];
    const rows = auditLogs.map(l => [
      l.id,
      new Date(l.created_at).toISOString(),
      `"${l.actor_email}"`,
      l.actor_role,
      l.action_type,
      l.target_resource,
      l.ip_address,
      `"${(l.metadata || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `campus-sentinel-audit-trail-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('Audit log export initiated successfully.', 'success', 'Export Complete');
  };

  const activeCount = users.filter(u => u.is_active !== false).length;
  const deactivatedCount = users.filter(u => u.is_active === false).length;

  const filteredUsers = users.filter(u => {
    if (statusFilter === 'active' && u.is_active === false) return false;
    if (statusFilter === 'deactivated' && u.is_active !== false) return false;

    if (!searchUser) return true;
    const q = searchUser.toLowerCase();
    const fullName = `${u.first_name || ''} ${u.last_name || ''}`.toLowerCase();
    const email = (u.email || '').toLowerCase();
    const role = (u.role || '').toLowerCase();
    return fullName.includes(q) || email.includes(q) || role.includes(q);
  });

  const superAdminUser = users.find(u => u.email?.toLowerCase() === 'gersanibalerwin@gmail.com') || 
    (currentUser.email?.toLowerCase() === 'gersanibalerwin@gmail.com' ? currentUser : null);
  const superAdminName = superAdminUser ? `${superAdminUser.first_name} ${superAdminUser.last_name}` : `${currentUser.first_name} ${currentUser.last_name}`;
  const superAdminEmail = superAdminUser ? superAdminUser.email : currentUser.email;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      
      {/* Super Admin Identification Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-4 sm:p-5 text-white shadow-md border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-rose-500/20 border border-rose-400/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-rose-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-widest text-rose-400">Super Administrator</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                Full Control
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight mt-0.5">
              {superAdminName} <span className="font-mono text-xs font-normal text-slate-300">({superAdminEmail})</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Authorized to manage role assignments, campus branding, emergency dispatch, and early warning thresholds.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400 font-mono text-[11px]">Active Session: {currentUser.email}</span>
        </div>
      </div>

      {/* Header & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <span>Administration & System Configuration</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Role-Based Access Control (RBAC), Campus Customization, and Immutable Data Privacy Audit Trail.
          </p>
        </div>

        <button
          onClick={loadData}
          className="w-full sm:w-auto px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2 sm:gap-4 text-xs sm:text-sm font-semibold overflow-x-auto pb-px no-scrollbar whitespace-nowrap">
        <button
          onClick={() => setActiveTab('users')}
          className={`pb-3 px-2 border-b-2 flex items-center gap-2 transition shrink-0 cursor-pointer ${
            activeTab === 'users'
              ? 'border-rose-600 text-rose-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>User Directory & Status ({users.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('settings')}
          className={`pb-3 px-2 border-b-2 flex items-center gap-2 transition shrink-0 cursor-pointer ${
            activeTab === 'settings'
              ? 'border-rose-600 text-rose-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>Campus Customization & Settings</span>
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`pb-3 px-2 border-b-2 flex items-center gap-2 transition shrink-0 cursor-pointer ${
            activeTab === 'audit'
              ? 'border-rose-600 text-rose-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Data Privacy Audit Trail ({auditLogs.length})</span>
        </button>
      </div>

      {/* Tab 1: Users Directory */}
      {activeTab === 'users' && (
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Registered Accounts Directory</h2>
              <p className="text-xs text-slate-500">
                Manage roles and account availability. Deactivated accounts cannot sign in via Google.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    statusFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({users.length})
                </button>
                <button
                  onClick={() => setStatusFilter('active')}
                  className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1 cursor-pointer ${
                    statusFilter === 'active'
                      ? 'bg-emerald-50 text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Active ({activeCount})</span>
                </button>
                <button
                  onClick={() => setStatusFilter('deactivated')}
                  className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1 cursor-pointer ${
                    statusFilter === 'deactivated'
                      ? 'bg-rose-50 text-rose-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                  <span>Deactivated ({deactivatedCount})</span>
                </button>
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search user or email..."
                  value={searchUser}
                  onChange={(e) => setSearchUser(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-rose-500 focus:outline-hidden"
                />
              </div>

              <button
                onClick={() => setShowEnrollModal(true)}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl shadow-xs transition flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Enroll User</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
            <table className="w-full text-xs text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="p-3">User</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Assigned Role (RBAC)</th>
                  <th className="p-3">Account Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400">
                      No accounts found matching your filter or search query.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isActive = u.is_active !== false;
                    const isSelf = currentUser && currentUser.id === u.id;
                    const isSuperAdminAccount = u.email?.toLowerCase() === 'gersanibalerwin@gmail.com';

                    return (
                      <tr key={u.id} className={`hover:bg-slate-50/70 transition ${!isActive ? 'bg-slate-50/40 text-slate-400' : ''}`}>
                        <td className="p-3 font-semibold text-slate-800 flex items-center gap-2">
                          <img
                            src={u.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.first_name}`}
                            alt=""
                            className={`w-7 h-7 rounded-full bg-slate-100 shrink-0 ${!isActive ? 'grayscale opacity-70' : ''}`}
                          />
                          <span className={!isActive ? 'text-slate-500 line-through' : ''}>
                            {u.first_name} {u.last_name}
                          </span>
                          {isSuperAdminAccount && (
                            <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded">
                              Super Admin
                            </span>
                          )}
                          {isSelf && !isSuperAdminAccount && (
                            <span className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded">
                              You
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 font-mono text-[11px]">{u.email}</td>
                        <td className="p-3">
                          <select
                            value={normalizeRole(u.role)}
                            disabled={!isActive || isSuperAdminAccount}
                            onChange={(e) => handleRoleChange(u.id, e.target.value)}
                            className="bg-white border border-slate-200 text-slate-700 text-xs rounded-lg p-1.5 focus:ring-1 focus:ring-indigo-500 disabled:opacity-50 font-medium"
                          >
                            <option value="ADMIN">ADMIN (System Administrator)</option>
                            <option value="COUNSELOR">COUNSELOR (Guidance Counselor)</option>
                            <option value="GLC">GLC (Grade Level Coordinator)</option>
                            <option value="TEACHER">TEACHER (Class Adviser)</option>
                            <option value="STUDENT">STUDENT (Student Portal)</option>
                          </select>
                        </td>
                        <td className="p-3">
                          {isActive ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold text-[11px] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              <span>Active</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-rose-700 font-semibold text-[11px] bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                              <span>Deactivated</span>
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Reset MFA Button */}
                            <button
                              type="button"
                              disabled={resettingMfaUserId === u.id || !isActive}
                              onClick={() => handleResetMFA(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition disabled:opacity-40 cursor-pointer"
                              title="Reset TOTP MFA - User will rescan QR on next sign-in"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                              <span>{resettingMfaUserId === u.id ? 'Resetting...' : 'Reset MFA'}</span>
                            </button>

                            {/* Deactivate / Reactivate Button */}
                            {isActive ? (
                              <button
                                disabled={isSelf || isSuperAdminAccount}
                                onClick={() => setPendingStatusUser(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition disabled:opacity-40 cursor-pointer"
                                title={isSelf || isSuperAdminAccount ? 'Super Admin cannot be deactivated' : 'Deactivate this user account'}
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>Deactivate</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => setPendingStatusUser(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition cursor-pointer"
                                title="Reactivate this user account"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Activate</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Super Admin System Customization & Settings */}
      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          
          {/* Quick System Diagnostics Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="text-slate-400 text-xs font-semibold">Registered Accounts</div>
              <div className="text-2xl font-black text-slate-900 mt-1">{stats?.total_users ?? users.length}</div>
              <div className="text-[10px] text-emerald-600 font-medium mt-0.5">{stats?.active_users ?? activeCount} currently active</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="text-slate-400 text-xs font-semibold">Concern Reports</div>
              <div className="text-2xl font-black text-indigo-600 mt-1">{stats?.total_incident_reports ?? '12'}</div>
              <div className="text-[10px] text-slate-500 font-medium mt-0.5">Triaged by counselors</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="text-slate-400 text-xs font-semibold">Counseling Cases</div>
              <div className="text-2xl font-black text-purple-600 mt-1">{stats?.total_counseling_cases ?? '8'}</div>
              <div className="text-[10px] text-purple-600 font-medium mt-0.5">Confidential care active</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="text-slate-400 text-xs font-semibold">Audit Logs (RA 10173)</div>
              <div className="text-2xl font-black text-slate-900 mt-1">{stats?.total_audit_logs ?? auditLogs.length}</div>
              <div className="text-[10px] text-slate-500 font-medium mt-0.5">Immutable event trail</div>
            </div>
          </div>

          {/* Section A: Campus Identity & Branding */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <School className="w-5 h-5 text-indigo-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">School Branding & Campus Identity</h3>
                <p className="text-[11px] text-slate-500">Customize the institution name, acronym, and system branding displayed across the portal.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Institution Name</label>
                <input
                  type="text"
                  value={settings.school_name || ''}
                  onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Institution Acronym / Short Name</label>
                <input
                  type="text"
                  value={settings.school_short_name || ''}
                  onChange={(e) => setSettings({ ...settings, school_short_name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">System Application Title</label>
                <input
                  type="text"
                  value={settings.system_title || ''}
                  onChange={(e) => setSettings({ ...settings, system_title: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">System Tagline</label>
                <input
                  type="text"
                  value={settings.system_tagline || ''}
                  onChange={(e) => setSettings({ ...settings, system_tagline: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Current Academic Year</label>
                <input
                  type="text"
                  value={settings.academic_year || ''}
                  onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Current Quarter / Term</label>
                <input
                  type="text"
                  value={settings.academic_quarter || ''}
                  onChange={(e) => setSettings({ ...settings, academic_quarter: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* Section B: Emergency Contacts & Hotlines */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <PhoneCall className="w-5 h-5 text-rose-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Emergency Hotlines & Campus Safety Dispatch</h3>
                <p className="text-[11px] text-slate-500">Configure authoritative emergency contacts shown on the public report sidebar and crisis links.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Campus Security Detachment Contact</label>
                <input
                  type="text"
                  value={settings.emergency_campus_security || ''}
                  onChange={(e) => setSettings({ ...settings, emergency_campus_security: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">National Emergency Number</label>
                <input
                  type="text"
                  value={settings.emergency_national || ''}
                  onChange={(e) => setSettings({ ...settings, emergency_national: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NCMH Mental Health Crisis Hotline</label>
                <input
                  type="text"
                  value={settings.emergency_crisis_hotline || ''}
                  onChange={(e) => setSettings({ ...settings, emergency_crisis_hotline: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Guidance Office Location</label>
                <input
                  type="text"
                  value={settings.guidance_office_location || ''}
                  onChange={(e) => setSettings({ ...settings, guidance_office_location: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* Section C: Safety & Early Warning Thresholds */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Behavioral & Early Warning Thresholds</h3>
                <p className="text-[11px] text-slate-500">Configure sensitivity rules for attendance alerts and public submissions.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Unexcused Absences Alert Trigger (Days)
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={settings.alert_absence_threshold || '3'}
                  onChange={(e) => setSettings({ ...settings, alert_absence_threshold: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">Students reaching this threshold will be flagged on the GLC / Counselor triage matrix.</span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Public Incident Reporting Availability
                </label>
                <select
                  value={settings.allow_public_submissions || 'true'}
                  onChange={(e) => setSettings({ ...settings, allow_public_submissions: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                >
                  <option value="true">Enabled (Accept Anonymous Student & Community Submissions)</option>
                  <option value="false">Disabled (School Hours Maintenance Mode)</option>
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">Controls whether the public submission form is open for community incident reports.</span>
              </div>
            </div>
          </div>

          {/* Save & Audit Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              {settingsSaved ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-600 font-bold">
                  <Check className="w-4 h-4" />
                  <span>All configuration changes successfully saved to database!</span>
                </span>
              ) : (
                <span>All modifications will be logged under {currentUser.first_name} {currentUser.last_name} ({currentUser.role}) in the security audit trail.</span>
              )}
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleExportAuditLogs}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Audit CSV</span>
              </button>

              <button
                type="submit"
                disabled={isSavingSettings}
                className="w-full sm:w-auto px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSavingSettings ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving Changes...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>Save System Configuration</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Tab 3: Audit Trail */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed flex-1">
              🛡️ <strong>Compliance Notice (Republic Act 10173 - Data Privacy Act):</strong> Every privileged administrative action, role update, account deactivation, or configuration change is recorded with immutable timestamps and IP tracking.
            </div>
            <button
              onClick={handleExportAuditLogs}
              className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-semibold text-xs rounded-xl transition flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
            <table className="w-full text-xs text-left border-collapse min-w-[750px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="p-3">Timestamp</th>
                  <th className="p-3">Actor Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Action Type</th>
                  <th className="p-3">Target Resource</th>
                  <th className="p-3">IP Address</th>
                  <th className="p-3">Metadata Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition">
                    <td className="p-3 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="p-3 font-semibold text-slate-800">{log.actor_email}</td>
                    <td className="p-3 font-bold text-slate-600 text-[10px]">{log.actor_role}</td>
                    <td className="p-3 font-mono font-semibold text-indigo-700 text-[11px] whitespace-nowrap">
                      {log.action_type}
                    </td>
                    <td className="p-3 text-slate-600">{log.target_resource}</td>
                    <td className="p-3 font-mono text-slate-400 text-[11px] whitespace-nowrap">{log.ip_address}</td>
                    <td className="p-3 text-slate-500 text-[11px] max-w-xs truncate" title={log.metadata}>{log.metadata || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Account Status Toggle */}
      {pendingStatusUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-5 animate-in fade-in duration-200">
            <div className="flex items-start gap-3">
              <div className={`p-2.5 rounded-xl shrink-0 ${pendingStatusUser.is_active !== false ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'}`}>
                {pendingStatusUser.is_active !== false ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-slate-900 text-base">
                  {pendingStatusUser.is_active !== false ? 'Deactivate User Account?' : 'Reactivate User Account?'}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {pendingStatusUser.is_active !== false ? (
                    <>
                      Are you sure you want to disable access for <strong>{pendingStatusUser.first_name} {pendingStatusUser.last_name}</strong> ({pendingStatusUser.email})?
                      This user will be immediately blocked from signing in or accessing school records.
                    </>
                  ) : (
                    <>
                      Reactivate login access for <strong>{pendingStatusUser.first_name} {pendingStatusUser.last_name}</strong> ({pendingStatusUser.email})?
                      They will be able to sign in and resume standard role permissions.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1 font-mono">
              <div><strong>User:</strong> {pendingStatusUser.first_name} {pendingStatusUser.last_name}</div>
              <div><strong>Email:</strong> {pendingStatusUser.email}</div>
              <div><strong>Role:</strong> {pendingStatusUser.role}</div>
              <div><strong>Target Status:</strong> {pendingStatusUser.is_active !== false ? '❌ DEACTIVATED / INACTIVE' : '✅ ACTIVE'}</div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => setPendingStatusUser(null)}
                className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={handleConfirmStatusToggle}
                className={`px-4 py-2 text-white text-xs font-semibold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer ${
                  pendingStatusUser.is_active !== false
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isUpdatingStatus ? (
                  <span>Updating...</span>
                ) : pendingStatusUser.is_active !== false ? (
                  <>
                    <UserX className="w-3.5 h-3.5" />
                    <span>Confirm Deactivation</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Confirm Reactivation</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Enroll User */}
      {showEnrollModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-5 animate-in fade-in duration-200">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <Plus className="w-5 h-5 text-rose-600" />
                  <span>Enroll New User</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Provision an institutional user account with assigned role permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEnrollUser} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Google Workspace / Institutional Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. user@upis.edu.ph"
                  value={enrollEmail}
                  onChange={(e) => setEnrollEmail(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-rose-500 focus:outline-hidden text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Maria"
                    value={enrollFirstName}
                    onChange={(e) => setEnrollFirstName(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-rose-500 focus:outline-hidden text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Santos"
                    value={enrollLastName}
                    onChange={(e) => setEnrollLastName(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-rose-500 focus:outline-hidden text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Initial Role *</label>
                <select
                  value={enrollRole}
                  onChange={(e) => setEnrollRole(e.target.value as Role)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-rose-500 focus:outline-hidden text-xs"
                >
                  <option value="STUDENT">STUDENT (Student Wellness & Kudos)</option>
                  <option value="TEACHER">TEACHER (Class Adviser Attendance & Observations)</option>
                  <option value="COUNSELOR">COUNSELOR (Full Confidential Incidents & Case Management)</option>
                  <option value="GLC">GLC (Grade Level Coordinator Early Warning Matrix)</option>
                  <option value="ADMIN">ADMIN (System Administrator)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isEnrolling}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                >
                  {isEnrolling ? 'Enrolling...' : 'Enroll Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
