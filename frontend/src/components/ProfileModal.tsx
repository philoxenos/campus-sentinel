import React, { useState } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, X } from 'lucide-react';
import type { User } from '../types';
import { api } from '../services/api';

interface ProfileModalProps {
  user: User;
  isFirstTime?: boolean;
  onClose?: () => void;
  onUpdated: (user: User) => void;
  onError: (msg: string) => void;
}

const AVATAR_PRESETS = [
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Campus1',
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Campus2',
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Campus3',
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Campus4',
  'https://api.dicebear.com/7.x/bottts/svg?seed=Guardian',
];

export function ProfileModal({ user, isFirstTime = false, onClose, onUpdated, onError }: ProfileModalProps) {
  const [firstName, setFirstName] = useState(user.first_name || '');
  const [lastName, setLastName] = useState(user.last_name || '');
  const [phone, setPhone] = useState(user.phone_number || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarURL, setAvatarURL] = useState(user.avatar_url || AVATAR_PRESETS[0]);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      onError('First and last names are required.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.auth.updateProfile({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: phone.trim(),
        bio: bio.trim(),
        avatar_url: avatarURL.trim(),
      });
      onUpdated(res.user);
      if (onClose) onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isFirstTime ? 'Complete Your Institutional Profile' : 'Edit Profile & Account'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{user.email} · {user.role}</p>
          </div>
          {!isFirstTime && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {isFirstTime && (
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs text-indigo-900">
              Welcome to Campus Sentinel! Confirm your display name and profile picture below to continue to your dashboard.
            </div>
          )}

          <div className="flex items-center gap-4">
            <img
              src={avatarURL || AVATAR_PRESETS[0]}
              alt="Profile Avatar"
              className="w-16 h-16 rounded-full border-2 border-indigo-100 bg-slate-100 object-cover shrink-0"
            />
            <div className="flex-1 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Quick Avatar Presets</label>
              <div className="flex items-center gap-2">
                {AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAvatarURL(preset)}
                    className={`w-8 h-8 rounded-full overflow-hidden border-2 transition-all cursor-pointer ${
                      avatarURL === preset ? 'border-indigo-600 scale-105' : 'border-slate-200 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img src={preset} alt="Preset" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
              <input
                type="url"
                value={avatarURL}
                onChange={(e) => setAvatarURL(e.target.value)}
                placeholder="Or paste custom avatar image URL..."
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">First Name *</label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Last Name *</label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Contact / Phone Number (Optional)</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g., 0917-000-0000"
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Institutional Role Note / Bio</label>
            <input
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Department, Advisory Section, or short note..."
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              {user.totp_enabled ? (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>2FA TOTP Active</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4 text-slate-400" />
                  <span>Standard Google SSO Session</span>
                </>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
