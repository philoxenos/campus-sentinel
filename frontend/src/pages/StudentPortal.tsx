import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Flag,
  HeartHandshake,
  Lock,
  MessageSquareHeart,
  RefreshCw,
  Send,
  Smile,
  Sparkles,
} from 'lucide-react';
import type {
  ComfortItem,
  ComfortPreference,
  ConcernReport,
  DailyMood,
  DirectoryStudent,
  KudosWallPost,
  ModuleKey,
  User,
  VentEntry,
  VentThread,
} from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';
import { FeatureDisclosureBanner } from '../components/PrivacyGateModal';
import { StudentDirectoryPicker } from '../components/StudentDirectoryPicker';

interface StudentPortalProps {
  user: User;
  activeModule?: ModuleKey;
  onUserUpdate: (u: User) => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type Tab = 'KUDOS' | 'VENT' | 'CONCERN' | 'MOOD';

export function StudentPortal({ user, onUserUpdate, onSuccess, onError }: StudentPortalProps) {
  const { settings } = useSettings();
  const moodEnabled = settings.enable_student_self_mood !== 'false';
  const [tab, setTab] = useState<Tab>('KUDOS');

  // Parse accepted disclosures
  const acceptedDisclosures: Record<string, string> = (() => {
    try {
      return user.disclosures_accepted_json ? JSON.parse(user.disclosures_accepted_json) : {};
    } catch {
      return {};
    }
  })();

  const handleAcceptDisclosure = async (key: string) => {
    try {
      const res = await api.auth.acceptDisclosure(key);
      onUserUpdate({ ...user, disclosures_accepted_json: res.disclosures_accepted_json });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save acknowledgment.');
    }
  };

  // Kudos Wall state
  const [kudos, setKudos] = useState<KudosWallPost[]>([]);
  const [kudosRecipient, setKudosRecipient] = useState('');
  const [kudosMessage, setKudosMessage] = useState('');
  const [kudosCategory, setKudosCategory] = useState('APPRECIATION');
  const [kudosPosting, setKudosPosting] = useState(false);

  // Vent Space state
  const [ventThread, setVentThread] = useState<VentThread | null>(null);
  const [ventEntries, setVentEntries] = useState<VentEntry[]>([]);
  const [ventInput, setVentInput] = useState('');
  const [comfortItem, setComfortItem] = useState<ComfortItem | null>(null);
  const [lastEmotion, setLastEmotion] = useState('GENERAL');
  const [ventPosting, setVentPosting] = useState(false);

  // Peer Concern state
  const [myConcerns, setMyConcerns] = useState<ConcernReport[]>([]);
  const [concernStudent, setConcernStudent] = useState<DirectoryStudent | null>(null);
  const [concernCategory, setConcernCategory] = useState('BULLYING');
  const [concernLocation, setConcernLocation] = useState('');
  const [concernDetails, setConcernDetails] = useState('');
  const [concernSubmitting, setConcernSubmitting] = useState(false);

  // Optional Self-Mood state
  const [moods, setMoods] = useState<DailyMood[]>([]);
  const [moodScore, setMoodScore] = useState(4);
  const [moodNote, setMoodNote] = useState('');
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadTab = useCallback(async (activeTab: Tab) => {
    try {
      if (activeTab === 'KUDOS') {
        const res = await api.student.getKudos();
        setKudos(res.posts || []);
      } else if (activeTab === 'VENT') {
        const res = await api.student.getVent();
        setVentThread(res.thread);
        setVentEntries(res.entries || []);
        setComfortItem(res.comfort_item || null);
      } else if (activeTab === 'CONCERN') {
        const res = await api.concerns.getMine();
        setMyConcerns(res.concerns || []);
      } else if (activeTab === 'MOOD' && moodEnabled) {
        const res = await api.student.getMoods();
        setMoods(res.moods || []);
      }
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Unable to load portal data.');
    }
  }, [moodEnabled]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTab(tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadTab]);

  const handlePostKudos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kudosRecipient.trim() || !kudosMessage.trim()) return;
    setKudosPosting(true);
    try {
      const res = await api.student.postKudos({
        recipient_name: kudosRecipient.trim(),
        message: kudosMessage.trim(),
        category: kudosCategory,
      });
      setKudosRecipient('');
      setKudosMessage('');
      onSuccess(res.message);
      await loadTab('KUDOS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed posting message.');
    } finally {
      setKudosPosting(false);
    }
  };

  const handlePreferenceChange = async (pref: ComfortPreference) => {
    try {
      const res = await api.student.updateVentPreference(pref);
      setVentThread(res.thread);
      setComfortItem(res.comfort_item || null);
      onSuccess(`Comfort preference updated to ${pref.replace('_', ' ').toLowerCase()}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed updating preference.');
    }
  };

  const handlePostVent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ventInput.trim()) return;
    setVentPosting(true);
    try {
      const res = await api.student.postVentEntry(ventInput.trim());
      setVentEntries((prev) => [...prev, res.entry]);
      setLastEmotion(res.entry.matched_emotion || 'GENERAL');
      if (res.comfort_item) setComfortItem(res.comfort_item);
      setVentInput('');
      onSuccess('Saved privately to your Guidance Counselor thread.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed saving reflection.');
    } finally {
      setVentPosting(false);
    }
  };

  const handleShowAnotherComfort = async () => {
    if (!ventThread || ventThread.comfort_preference === 'NONE') return;
    try {
      const res = await api.student.getAnotherComfort(
        ventThread.comfort_preference,
        lastEmotion,
        comfortItem?.id || 0
      );
      if (res.comfort_item) setComfortItem(res.comfort_item);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to rotate message.');
    }
  };

  const handleSubmitConcern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concernStudent || !concernDetails.trim()) {
      onError('Select the student involved and describe what you observed.');
      return;
    }
    setConcernSubmitting(true);
    try {
      const created = await api.concerns.create({
        subject_student_id: concernStudent.id,
        category: concernCategory,
        location: concernLocation.trim(),
        observation_details: concernDetails.trim(),
      });
      setMyConcerns((prev) => [created, ...prev]);
      setConcernStudent(null);
      setConcernLocation('');
      setConcernDetails('');
      onSuccess(`Concern submitted (${created.tracking_code}). Only your Guidance Counselor sees your name.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed filing concern.');
    } finally {
      setConcernSubmitting(false);
    }
  };

  const handleSubmitMood = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.student.logMood({ score: moodScore, note: moodNote.trim() });
      setMoodNote('');
      onSuccess('Daily mood check-in recorded privately.');
      await loadTab('MOOD');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed recording mood.');
    }
  };

  const MOOD_CHOICES = [
    { score: 5, label: 'Thriving', emoji: '😄' },
    { score: 4, label: 'Good', emoji: '🙂' },
    { score: 3, label: 'Neutral', emoji: '😐' },
    { score: 2, label: 'Struggling', emoji: '😔' },
    { score: 1, label: 'Heavy / Distressed', emoji: '😢' },
  ];

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-sky-200/80 bg-gradient-to-r from-white via-sky-50/60 to-indigo-50/70 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Student Wellness &amp; Safe Community Hub
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {user.student_profile?.class
              ? `Grade ${user.student_profile.class.grade_level} · Section ${user.student_profile.class.section_name} (${user.student_profile.student_id_number})`
              : user.email}
          </p>
        </div>

        <nav className="flex flex-wrap gap-2">
          {[
            { id: 'KUDOS' as Tab, label: settings.board_title || 'Kudos Wall', icon: MessageSquareHeart },
            { id: 'VENT' as Tab, label: 'Vent Space', icon: Lock },
            { id: 'CONCERN' as Tab, label: 'Report a Concern', icon: Flag },
            ...(moodEnabled ? [{ id: 'MOOD' as Tab, label: 'Daily Mood (Optional)', icon: Smile }] : []),
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Kudos Wall Tab */}
      {tab === 'KUDOS' && (
        <div className="space-y-4">
          <FeatureDisclosureBanner
            title="Community Wall Privacy & Support Notice (RA 10173)"
            body="Your post displays anonymously to peers to encourage kindness. Our automated safety filter never punishes students—it quietly routes distressing or harmful notes directly to your Guidance Counselor."
            accepted={Boolean(acceptedDisclosures.kudos_wall)}
            onAccept={() => void handleAcceptDisclosure('kudos_wall')}
          />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handlePostKudos} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit shadow-xs">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                Share Encouragement on {settings.board_title || 'Kudos Wall'}
              </h2>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">To (Peer, Classmate, or Teacher) *</label>
                <input
                  type="text"
                  required
                  value={kudosRecipient}
                  onChange={(e) => setKudosRecipient(e.target.value)}
                  placeholder="e.g., Grade 9 Diamond, Study Group, Teacher..."
                  className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={kudosCategory}
                  onChange={(e) => setKudosCategory(e.target.value)}
                  className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="APPRECIATION">Appreciation</option>
                  <option value="GRATITUDE">Gratitude</option>
                  <option value="SUPPORT">Encouragement / Support</option>
                  <option value="KINDNESS">Random Kindness</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Message *</label>
                <textarea
                  required
                  rows={4}
                  value={kudosMessage}
                  onChange={(e) => setKudosMessage(e.target.value)}
                  placeholder="Write an uplifting note or reflection..."
                  className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <button
                type="submit"
                disabled={kudosPosting}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {kudosPosting ? 'Sharing...' : 'Post Anonymously'}
              </button>
            </form>

            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3.5 h-fit">
              {kudos.length === 0 ? (
                <div className="col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                  Be the first to share a positive message on the wall today.
                </div>
              ) : (
                kudos.map((post) => (
                  <div key={post.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 shadow-xs">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-bold text-slate-900 truncate">To: {post.recipient_name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {post.category}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">{post.message}</p>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center justify-between border-t border-slate-100 pt-2">
                      <span>From: Anonymous Peer</span>
                      <span>{new Date(post.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vent Space Tab */}
      {tab === 'VENT' && (
        <div className="space-y-4">
          <FeatureDisclosureBanner
            title="Vent Space — Not Grounds for a Disciplinary Case"
            body="Your Vent Space is strictly private between you and your Grade-Level Guidance Counselor. Expressing stress, sadness, or frustration here NEVER creates a disciplinary sanction."
            accepted={Boolean(acceptedDisclosures.vent_space)}
            onAccept={() => void handleAcceptDisclosure('vent_space')}
          />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col h-[520px] shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Confidential Guidance Thread</h2>
                  <p className="text-[11px] text-slate-500">Accessible ONLY to your assigned Guidance Counselor</p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <Lock className="w-3 h-3" /> Private 1-on-1
                </span>
              </div>

              <div className="flex-1 overflow-y-auto py-4 space-y-3">
                {ventEntries.filter((e) => e.source === 'VENT_DIRECT' || e.sender_id !== user.id).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 text-center px-6">
                    This is a judgment-free reflection space. Write freely whenever you need support or someone to listen.
                  </div>
                ) : (
                  ventEntries.map((entry) => {
                    const isSelf = entry.sender_id === user.id;
                    return (
                      <div key={entry.id} className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm ${isSelf
                            ? 'bg-indigo-600 text-white rounded-br-xs'
                            : 'bg-emerald-50 border border-emerald-200 text-slate-800 rounded-bl-xs'
                            }`}
                        >
                          {!isSelf && (
                            <div className="text-[10px] font-bold text-emerald-700 mb-0.5">Guidance Counselor Reply</div>
                          )}
                          <p className="leading-relaxed whitespace-pre-wrap">{entry.content}</p>
                          <div className={`text-[10px] mt-1 ${isSelf ? 'text-indigo-200' : 'text-slate-400'}`}>
                            {new Date(entry.created_at).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handlePostVent} className="pt-3 border-t border-slate-100 flex gap-2">
                <input
                  type="text"
                  value={ventInput}
                  onChange={(e) => setVentInput(e.target.value)}
                  placeholder="Share how you're feeling or ask for counselor check-in..."
                  className="flex-1 text-sm px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
                <button
                  type="submit"
                  disabled={ventPosting || !ventInput.trim()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </div>

            {/* Opt-In Comfort Support Panel (NONE by default) */}
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-rose-500" />
                  Comfort Message (Opt-In)
                </h3>
                <p className="text-xs text-slate-500">
                  Choose whether you&apos;d like tailored reflections alongside your journal—off by default.
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'NONE' as ComfortPreference, label: 'Off (Journal Only)' },
                    { id: 'BIBLE_VERSE' as ComfortPreference, label: 'Bible Verse (WEB)' },
                    { id: 'GENERAL_QUOTE' as ComfortPreference, label: 'Encouraging Word' },
                    { id: 'MINDFULNESS' as ComfortPreference, label: 'Mindful Grounding' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void handlePreferenceChange(opt.id)}
                      className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${(ventThread?.comfort_preference || 'NONE') === opt.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {comfortItem && ventThread?.comfort_preference !== 'NONE' && (
                  <div className="mt-3 rounded-xl bg-gradient-to-br from-indigo-50 to-emerald-50/70 border border-indigo-200 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                        Matched: {comfortItem.emotion}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleShowAnotherComfort()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Show Another
                      </button>
                    </div>
                    {comfortItem.title && (
                      <p className="text-xs font-bold text-slate-900">{comfortItem.title}</p>
                    )}
                    <p className="text-sm text-slate-800 italic leading-relaxed">&ldquo;{comfortItem.text}&rdquo;</p>
                    {(comfortItem.reference || comfortItem.attribution) && (
                      <p className="text-xs font-semibold text-slate-600">
                        — {comfortItem.reference || comfortItem.attribution}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Named Peer Concern Reporting Tab */}
      {tab === 'CONCERN' && (
        <div className="space-y-4">
          <FeatureDisclosureBanner
            title="Accountable Peer Concern Notice"
            body="Concern reports record your name solely for Guidance Counselor triage and follow-up. Teachers and peers will NEVER see who submitted a report unless you grant consent."
            accepted={Boolean(acceptedDisclosures.concern_form)}
            onAccept={() => void handleAcceptDisclosure('concern_form')}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSubmitConcern} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
              <h2 className="text-sm font-bold text-slate-900">Report a Peer Safety or Welfare Concern</h2>
              <StudentDirectoryPicker
                selectedId={concernStudent?.id ?? null}
                onSelect={setConcernStudent}
                label="Classmate / Student Concerned *"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Concern Type *</label>
                  <select
                    value={concernCategory}
                    onChange={(e) => setConcernCategory(e.target.value)}
                    className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="BULLYING">Bullying / Harassment</option>
                    <option value="WELFARE">Emotional Distress / Self-Harm Risk</option>
                    <option value="SAFETY">Physical Conflict / Threat</option>
                    <option value="ABSENTEEISM">Extended Absence / Withdrawal</option>
                    <option value="OTHER">Other Concern</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={concernLocation}
                    onChange={(e) => setConcernLocation(e.target.value)}
                    placeholder="e.g., Stairwell, Canteen, Online"
                    className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Observed Details *</label>
                <textarea
                  required
                  rows={4}
                  value={concernDetails}
                  onChange={(e) => setConcernDetails(e.target.value)}
                  placeholder="Describe what happened or why you're concerned..."
                  className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <button
                type="submit"
                disabled={concernSubmitting}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {concernSubmitting ? 'Submitting to Guidance Office...' : 'Submit Named Concern Report'}
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">Your Submitted Concerns</h3>
              {myConcerns.length === 0 ? (
                <p className="text-xs text-slate-400">You have not filed any concern reports.</p>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                  {myConcerns.map((rpt) => (
                    <div key={rpt.id} className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">{rpt.tracking_code}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {rpt.status}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-800">
                        {rpt.subject_student_name} · {rpt.category}
                      </div>
                      <p className="text-xs text-slate-600">{rpt.observation_details}</p>
                      <div className="text-[10px] text-slate-400">{new Date(rpt.created_at).toLocaleString()}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Optional Self-Mood Tab */}
      {tab === 'MOOD' && moodEnabled && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSubmitMood} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Optional Daily Mood Check-In</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Non-punitive wellness self-tracking visible only to your Guidance Counselor.
              </p>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {MOOD_CHOICES.map((m) => (
                <button
                  key={m.score}
                  type="button"
                  onClick={() => setMoodScore(m.score)}
                  className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${moodScore === m.score
                    ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/20'
                    : 'border-slate-200 hover:bg-slate-50'
                    }`}
                >
                  <div className="text-xl">{m.emoji}</div>
                  <div className="text-[10px] font-semibold text-slate-700 mt-1">{m.label}</div>
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Optional Reflection Note</label>
              <input
                type="text"
                value={moodNote}
                onChange={(e) => setMoodNote(e.target.value)}
                placeholder="What shaped your day?"
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Save Check-In for Today
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">Recent 30-Day Mood Log</h3>
            {moods.length === 0 ? (
              <p className="text-xs text-slate-400">No check-ins logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {moods.map((m) => (
                  <div key={m.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono text-slate-500 mr-2">{m.check_date}</span>
                      <span className="font-semibold text-slate-800">{m.note || 'No note'}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-bold tabular-nums">
                      {m.score} / 5
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
