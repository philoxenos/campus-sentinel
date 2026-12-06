import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, X } from 'lucide-react';
import type { User } from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';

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

export function ProfileModal({
  user,
  isFirstTime = false,
  onClose,
  onUpdated,
  onError,
}: ProfileModalProps) {
  const { settings } = useSettings();
  const [firstName, setFirstName] = useState(user.first_name || '');
  const [lastName, setLastName] = useState(user.last_name || '');
  const [phone, setPhone] = useState(user.phone_number || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarURL, setAvatarURL] = useState(user.avatar_url || AVATAR_PRESETS[0]);
  const [saving, setSaving] = useState(false);

  const systemTitle = settings.system_title?.trim();
  const schoolShort = settings.school_short_name?.trim();
  const portalLabel = systemTitle
    ? schoolShort
      ? `${schoolShort} ${systemTitle}`
      : systemTitle
    : schoolShort || 'this portal';

  useEffect(() => {
    if (isFirstTime || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isFirstTime, onClose]);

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-xs p-4"
      onClick={!isFirstTime && onClose ? onClose : undefined}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        className="duo-card w-full max-w-xl max-h-[92vh] overflow-y-auto animate-duo-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 bg-[var(--up-maroon)] text-white border-b-4 border-[var(--up-maroon-lip)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="profile-modal-title" className="text-2xl font-extrabold leading-tight">
              {isFirstTime ? 'Complete Your School Profile' : 'Edit Profile & Account'}
            </h2>
            <p className="text-base text-rose-100 mt-0.5 truncate">
              {user.email} · {user.role}
            </p>
          </div>
          {!isFirstTime && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile modal"
              className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center text-rose-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-6 h-6" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-5">
          {isFirstTime && (
            <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-4 text-[17px] text-[var(--up-gold-ink)] font-medium leading-relaxed">
              Welcome to {portalLabel}! Confirm your display name and profile picture below to continue to your workspace.
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <img
              src={avatarURL || AVATAR_PRESETS[0]}
              alt="Profile Avatar"
              className="w-20 h-20 rounded-full border-4 border-[var(--up-gold)] bg-[var(--canvas)] object-cover shrink-0"
            />
            <div className="flex-1 space-y-2.5">
              <span className="block text-base font-bold text-[var(--ink)]">Quick Avatar Presets</span>
              <div className="flex flex-wrap items-center gap-2.5">
                {AVATAR_PRESETS.map((preset, idx) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAvatarURL(preset)}
                    aria-label={`Select avatar preset ${idx + 1}`}
                    className={`min-h-[48px] min-w-[48px] w-12 h-12 rounded-full overflow-hidden border-2 transition-transform cursor-pointer ${
                      avatarURL === preset
                        ? 'border-[var(--up-maroon)] ring-2 ring-[var(--up-gold)] scale-105'
                        : 'border-[var(--border)] opacity-85 hover:opacity-100'
                    }`}
                  >
                    <img src={preset} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
              <input
                type="url"
                aria-label="Custom avatar image URL"
                value={avatarURL}
                onChange={(e) => setAvatarURL(e.target.value)}
                placeholder="Or paste custom avatar image URL..."
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-first-name" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                First Name *
              </label>
              <input
                id="profile-first-name"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              />
            </div>
            <div>
              <label htmlFor="profile-last-name" className="block text-base font-bold text-[var(--ink)] mb-1.5">
                Last Name *
              </label>
              <input
                id="profile-last-name"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="profile-phone" className="block text-base font-bold text-[var(--ink)] mb-1.5">
              Contact / Phone Number (Optional)
            </label>
            <input
              id="profile-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g., 0917-000-0000"
              className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
            />
          </div>

          <div>
            <label htmlFor="profile-bio" className="block text-base font-bold text-[var(--ink)] mb-1.5">
              School Role Note / Bio
            </label>
            <input
              id="profile-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Department, Advisory Section, or short note..."
              className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t-2 border-[var(--border)]">
            <div className="flex items-center gap-2 text-sm font-bold">
              {user.totp_enabled ? (
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--up-green-soft)] border border-[var(--up-green-border)] text-[var(--up-green)]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>2FA TOTP Active</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--canvas)] border border-[var(--border)] text-[var(--ink-muted)]">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>Standard Google SSO Session</span>
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="duo-btn duo-btn-green min-h-[48px] px-6 py-2.5 text-base font-extrabold"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>{saving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
