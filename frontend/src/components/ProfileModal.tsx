import React, { useState, useEffect } from 'react';
import { 
  User as UserIcon, 
  Camera, 
  Phone, 
  FileText, 
  Check, 
  RefreshCw, 
  Sparkles,
  ShieldCheck,
  X
} from 'lucide-react';
import { api } from '../services/api';
import type { User } from '../types';

interface ProfileModalProps {
  currentUser: User;
  isOpen: boolean;
  isFirstTime?: boolean;
  onClose: () => void;
  onProfileUpdated: (updatedUser: User) => void;
  onShowToast: (message: string, type: 'error' | 'success' | 'warning', title?: string) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  currentUser,
  isOpen,
  isFirstTime = false,
  onClose,
  onProfileUpdated,
  onShowToast,
}) => {
  const [firstName, setFirstName] = useState(currentUser.first_name || '');
  const [lastName, setLastName] = useState(currentUser.last_name || '');
  const [avatarUrl, setAvatarUrl] = useState(
    currentUser.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUser.first_name || 'User'}`
  );
  const [phoneNumber, setPhoneNumber] = useState(currentUser.phone_number || '');
  const [bio, setBio] = useState(currentUser.bio || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setFirstName(currentUser.first_name || '');
    setLastName(currentUser.last_name || '');
    setAvatarUrl(
      currentUser.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUser.first_name || 'User'}`
    );
    setPhoneNumber(currentUser.phone_number || '');
    setBio(currentUser.bio || '');
  }, [currentUser, isOpen]);

  if (!isOpen) return null;

  const avatarPresets = [
    { label: 'Admin Bot', url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Lerwin' },
    { label: 'Counselor Maria', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Maria' },
    { label: 'Coordinator Gabriel', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Gabriel' },
    { label: 'Teacher Elena', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Elena' },
    { label: 'Teacher Mark', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Mark' },
    { label: 'Student Miguel', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Miguel' },
    { label: 'Student Althea', url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Althea' },
  ];

  const handleRandomizeAvatar = () => {
    const seed = Math.random().toString(36).substring(7);
    setAvatarUrl(`https://api.dicebear.com/7.x/avataaars/svg?seed=${seed}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      onShowToast('Please provide both your First Name and Last Name.', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const updated = await api.updateProfile({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        avatar_url: avatarUrl.trim(),
        phone_number: phoneNumber.trim(),
        bio: bio.trim(),
      });

      onProfileUpdated({
        ...currentUser,
        ...updated,
        profile_completed: true,
      });

      onShowToast(
        isFirstTime ? 'Profile completed successfully! Welcome to Campus Sentinel.' : 'Your profile has been updated.',
        'success',
        isFirstTime ? 'Welcome!' : 'Profile Saved'
      );
      onClose();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to update profile', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50">
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-5 sm:p-7 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in duration-200 max-h-[92vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                <UserIcon className="w-4 h-4" />
              </span>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                {isFirstTime ? 'Complete Your Profile' : 'Edit Your Profile'}
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              {isFirstTime
                ? 'Welcome! Please review or encode your personal information and choose your profile picture.'
                : 'Modify your display name, contact phone number, and profile picture avatar.'}
            </p>
          </div>

          {!isFirstTime && (
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          
          {/* Avatar Preview & Selection */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
              Profile Picture / Avatar
            </label>

            <div className="flex items-center gap-4">
              <div className="relative group shrink-0">
                <img
                  src={avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${firstName || 'User'}`}
                  alt="Avatar Preview"
                  className="w-16 h-16 rounded-2xl bg-white border-2 border-indigo-200 shadow-sm object-cover"
                />
                <button
                  type="button"
                  onClick={handleRandomizeAvatar}
                  title="Generate Random Avatar"
                  className="absolute -bottom-1 -right-1 bg-indigo-600 text-white p-1 rounded-full shadow hover:bg-indigo-700 transition cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                </button>
              </div>

              <div className="flex-1 space-y-1.5">
                <div className="text-[11px] text-slate-500">Choose a quick preset or paste a custom photo URL:</div>
                <div className="flex flex-wrap gap-1.5">
                  {avatarPresets.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setAvatarUrl(preset.url)}
                      className={`text-[10px] font-medium px-2 py-1 rounded-lg border transition cursor-pointer ${
                        avatarUrl === preset.url
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Custom URL Input */}
            <div>
              <div className="relative">
                <Camera className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="url"
                  placeholder="Or enter custom image URL (https://...)"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* First & Last Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                First Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Lerwin"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs font-medium"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Last Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Gersaniba"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs font-medium"
              />
            </div>
          </div>

          {/* Phone Number */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Contact Phone / Mobile Number
            </label>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
              <input
                type="tel"
                placeholder="e.g. 0917-123-4567"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs"
              />
            </div>
          </div>

          {/* Bio / Title */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Bio / Role Description (Optional)
            </label>
            <div className="relative">
              <FileText className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="e.g. Grade 10 Section Adviser, Super Administrator"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden text-xs"
              />
            </div>
          </div>

          {/* Institutional Info (Read-Only) */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 flex flex-col sm:flex-row justify-between gap-2">
            <div>
              <span className="text-slate-400 block text-[10px]">Institutional Google Account:</span>
              <span className="font-mono font-medium text-slate-800">{currentUser.email}</span>
            </div>
            <div className="sm:text-right">
              <span className="text-slate-400 block text-[10px]">Assigned Role:</span>
              <span className="inline-flex items-center gap-1 font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100">
                <ShieldCheck className="w-3 h-3" />
                <span>{currentUser.role}</span>
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            {!isFirstTime && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmitting || !firstName.trim() || !lastName.trim()}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving Profile...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{isFirstTime ? 'Save & Proceed to Portal' : 'Save Changes'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
