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

type StudentView = 'KUDOS' | 'VENT' | 'CONCERN' | 'MOOD';

const MODULE_VIEW_MAP: Partial<Record<ModuleKey, StudentView>> = {
  wellness_kudos: 'KUDOS',
  wellness_vent: 'VENT',
  wellness_concerns: 'CONCERN',
  wellness_mood: 'MOOD',
};

const MOOD_CHOICES = [
  { score: 5, label: 'Thriving', emoji: '😄' },
  { score: 4, label: 'Good', emoji: '🙂' },
  { score: 3, label: 'Neutral', emoji: '😐' },
  { score: 2, label: 'Struggling', emoji: '😔' },
  { score: 1, label: 'Heavy / Distressed', emoji: '😢' },
];

const CONCERN_STATUS_BADGE: Record<string, string> = {
  SUBMITTED: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  UNDER_REVIEW: 'bg-sky-50 text-sky-900 border-sky-300',
  ESCALATED: 'bg-orange-50 text-orange-900 border-orange-300',
  RESOLVED: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
  DISMISSED: 'bg-stone-100 text-stone-700 border-stone-300',
};

export function StudentPortal({
  user,
  activeModule = 'wellness_kudos',
  onUserUpdate,
  onSuccess,
  onError,
}: StudentPortalProps) {
  const { settings } = useSettings();
  const moodEnabled = settings.enable_student_self_mood !== 'false';
  const boardTitle = settings.board_title || 'Kudos Wall';
  const schoolShort = settings.school_short_name || 'Campus';
  const academicYear = settings.academic_year || '2026-2027';

  const activeView: StudentView = MODULE_VIEW_MAP[activeModule] || 'KUDOS';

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
  const [moodSubmitting, setMoodSubmitting] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadView = useCallback(async (view: StudentView, quiet = false) => {
    if (quiet) setRefreshing(true);
    try {
      if (view === 'KUDOS') {
        const res = await api.student.getKudos();
        setKudos(res.posts || []);
      } else if (view === 'VENT') {
        const res = await api.student.getVent();
        setVentThread(res.thread);
        setVentEntries(res.entries || []);
        setComfortItem(res.comfort_item || null);
      } else if (view === 'CONCERN') {
        const res = await api.concerns.getMine();
        setMyConcerns(res.concerns || []);
      } else if (view === 'MOOD') {
        const res = await api.student.getMoods();
        setMoods(res.moods || []);
      }
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Unable to load wellness data.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadView(activeView, false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeView, loadView]);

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
      await loadView('KUDOS', true);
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
      onSuccess(
        `Concern submitted (${created.tracking_code}). Only your Guidance Counselor sees your name.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed filing concern.');
    } finally {
      setConcernSubmitting(false);
    }
  };

  const handleSubmitMood = async (e: React.FormEvent) => {
    e.preventDefault();
    setMoodSubmitting(true);
    try {
      await api.student.logMood({ score: moodScore, note: moodNote.trim() });
      setMoodNote('');
      onSuccess('Daily mood check-in recorded privately.');
      await loadView('MOOD', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed recording mood.');
    } finally {
      setMoodSubmitting(false);
    }
  };

  const headerMeta: Record<
    StudentView,
    { title: string; badge: string; badgeClass: string; subtitle: string; Icon: typeof Sparkles }
  > = {
    KUDOS: {
      title: boardTitle,
      badge: 'Anonymous Community Kindness',
      badgeClass:
        'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
      subtitle: 'Celebrate peers, classmates, and teachers across the school community.',
      Icon: MessageSquareHeart,
    },
    VENT: {
      title: 'Private Vent Space',
      badge: 'Private 1-on-1 · Non-Disciplinary',
      badgeClass:
        'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
      subtitle:
        'Confidential reflection thread accessible only to your assigned Grade-Level Guidance Counselor.',
      Icon: Lock,
    },
    CONCERN: {
      title: 'Report a Peer Concern',
      badge: 'Protected Reporter Privacy',
      badgeClass: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
      subtitle:
        'Share safety or welfare concerns directly with the Guidance Office for supportive triage.',
      Icon: Flag,
    },
    MOOD: {
      title: 'Daily Mood Check-In',
      badge: 'Optional · Non-Punitive',
      badgeClass:
        'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
      subtitle: 'Track your daily emotional wellbeing privately with your Guidance Counselor.',
      Icon: Smile,
    },
  };

  const meta = headerMeta[activeView];
  const HeaderIcon = meta.Icon;
  const studentContextLabel = user.student_profile?.class
    ? `Grade ${user.student_profile.class.grade_level} · Section ${user.student_profile.class.section_name} (${user.student_profile.student_id_number})`
    : `${schoolShort} · ${academicYear} (${user.email})`;

  const visibleVentEntries = ventEntries.filter(
    (entry) => entry.source === 'VENT_DIRECT' || entry.sender_id !== user.id
  );

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Module Header Banner */}
      <div className="duo-card overflow-hidden">
        <div className="bg-gradient-to-r from-[var(--up-green-soft)] via-white to-[var(--up-gold-soft)] p-6 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--up-green)] border-2 border-[var(--up-green-lip)] flex items-center justify-center text-white shrink-0 shadow-xs">
              <HeaderIcon className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-[28px] font-extrabold text-[var(--ink)] tracking-tight leading-tight">
                  {meta.title}
                </h1>
                <span
                  className={`inline-flex items-center px-3.5 py-1 rounded-full text-[13px] font-extrabold border-2 ${meta.badgeClass}`}
                >
                  {meta.badge}
                </span>
              </div>
              <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                {meta.subtitle}
              </p>
              <p className="text-base font-bold text-[var(--ink)]">{studentContextLabel}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadView(activeView, true)}
            disabled={refreshing}
            className="duo-btn duo-btn-outline min-h-[48px] px-5 py-2.5 text-base shrink-0"
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* KUDOS WALL */}
      {activeView === 'KUDOS' && (
        <div className="space-y-6">
          <FeatureDisclosureBanner
            title="Community Wall Privacy & Support Notice (RA 10173)"
            body="Your post displays anonymously to peers to encourage kindness. Our automated safety filter never punishes students—it quietly routes distressing or harmful notes directly to your Guidance Counselor."
            accepted={Boolean(acceptedDisclosures.kudos_wall)}
            onAccept={() => void handleAcceptDisclosure('kudos_wall')}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handlePostKudos}
              className="xl:col-span-4 duo-card p-6 sm:p-7 space-y-4"
            >
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <Sparkles className="w-6 h-6 text-[var(--up-gold-lip)] shrink-0" />
                <span>Share Encouragement on {boardTitle}</span>
              </h2>

              <div>
                <label
                  htmlFor="kudos-recipient"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  To (Peer, Classmate, or Teacher) *
                </label>
                <input
                  id="kudos-recipient"
                  type="text"
                  required
                  value={kudosRecipient}
                  onChange={(e) => setKudosRecipient(e.target.value)}
                  placeholder="e.g., Grade 9 Section, Study Group, Teacher..."
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="kudos-category"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Category
                </label>
                <select
                  id="kudos-category"
                  value={kudosCategory}
                  onChange={(e) => setKudosCategory(e.target.value)}
                  className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                >
                  <option value="APPRECIATION">Appreciation</option>
                  <option value="GRATITUDE">Gratitude</option>
                  <option value="SUPPORT">Encouragement / Support</option>
                  <option value="KINDNESS">Random Kindness</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="kudos-message"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Message *
                </label>
                <textarea
                  id="kudos-message"
                  required
                  rows={4}
                  value={kudosMessage}
                  onChange={(e) => setKudosMessage(e.target.value)}
                  placeholder="Write an uplifting note or positive reflection..."
                  className="w-full min-h-[120px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={kudosPosting}
                className="duo-btn duo-btn-green w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
              >
                <Send className="w-5 h-5" />
                <span>{kudosPosting ? 'Sharing...' : 'Post Anonymously'}</span>
              </button>
            </form>

            <div className="xl:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-5">
              {kudos.length === 0 ? (
                <div className="md:col-span-2 duo-card p-10 text-center text-[17px] font-semibold text-[var(--ink-muted)]">
                  Be the first to share a positive message on the wall today.
                </div>
              ) : (
                kudos.map((post) => (
                  <article
                    key={post.id}
                    className="duo-card p-6 flex flex-col justify-between gap-4 border-t-4 border-t-[var(--up-gold)]"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-lg font-extrabold text-[var(--ink)] break-words">
                          To: {post.recipient_name}
                        </span>
                        <span className="px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-green-soft)] text-[var(--up-green)] border border-[var(--up-green-border)]">
                          {post.category}
                        </span>
                      </div>
                      <p className="text-[17px] text-[var(--ink)] leading-relaxed whitespace-pre-wrap">
                        {post.message}
                      </p>
                    </div>
                    <div className="text-sm font-semibold text-[var(--ink-muted)] flex items-center justify-between border-t-2 border-[var(--border)] pt-3">
                      <span>From: Anonymous Peer</span>
                      <span>{new Date(post.created_at).toLocaleDateString()}</span>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* VENT SPACE */}
      {activeView === 'VENT' && (
        <div className="space-y-6">
          <FeatureDisclosureBanner
            title="Vent Space — Not Grounds for a Disciplinary Case"
            body="Your Vent Space is strictly private between you and your Grade-Level Guidance Counselor. Expressing stress, sadness, or frustration here NEVER creates a disciplinary sanction."
            accepted={Boolean(acceptedDisclosures.vent_space)}
            onAccept={() => void handleAcceptDisclosure('vent_space')}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 duo-card p-6 sm:p-7 flex flex-col min-h-[560px] h-[640px]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-[var(--border)]">
                <div>
                  <h2 className="text-xl font-extrabold text-[var(--ink)]">
                    Confidential Guidance Thread
                  </h2>
                  <p className="text-base text-[var(--ink-muted)]">
                    Accessible ONLY to your assigned Guidance Counselor
                  </p>
                </div>
                <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-2 border-[var(--up-maroon-border)]">
                  <Lock className="w-4 h-4" />
                  Private 1-on-1
                </span>
              </div>

              <div className="flex-1 overflow-y-auto py-5 space-y-4 pr-1">
                {visibleVentEntries.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[17px] text-[var(--ink-muted)] text-center px-6 leading-relaxed">
                    This is a judgment-free reflection space. Write freely whenever you need
                    support or someone to listen.
                  </div>
                ) : (
                  visibleVentEntries.map((entry) => {
                    const isSelf = entry.sender_id === user.id;
                    return (
                      <div
                        key={entry.id}
                        className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-5 py-3.5 text-[17px] leading-relaxed ${
                            isSelf
                              ? 'bg-[var(--up-maroon)] text-white rounded-br-xs shadow-xs'
                              : 'bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] text-[var(--ink)] rounded-bl-xs'
                          }`}
                        >
                          {!isSelf && (
                            <div className="text-[13px] font-extrabold uppercase tracking-wide text-[var(--up-green)] mb-1">
                              Guidance Counselor Reply
                            </div>
                          )}
                          <p className="whitespace-pre-wrap">{entry.content}</p>
                          <div
                            className={`text-sm font-medium mt-2 ${
                              isSelf ? 'text-rose-100' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {new Date(entry.created_at).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handlePostVent}
                className="pt-4 border-t-2 border-[var(--border)] flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="text"
                  aria-label="Private reflection message"
                  value={ventInput}
                  onChange={(e) => setVentInput(e.target.value)}
                  placeholder="Share how you're feeling or ask for a counselor check-in..."
                  className="flex-1 min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                />
                <button
                  type="submit"
                  disabled={ventPosting || !ventInput.trim()}
                  className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-2.5 text-base font-extrabold shrink-0"
                >
                  <Send className="w-5 h-5" />
                  <span>{ventPosting ? 'Sending...' : 'Send'}</span>
                </button>
              </form>
            </div>

            {/* Opt-In Comfort Support Panel (NONE by default) */}
            <div className="xl:col-span-4 duo-card p-6 sm:p-7 space-y-4">
              <h2 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2.5">
                <HeartHandshake className="w-6 h-6 text-[var(--up-maroon)] shrink-0" />
                <span>Comfort Message (Opt-In)</span>
              </h2>
              <p className="text-[17px] text-[var(--ink-muted)] leading-relaxed">
                Choose whether you&apos;d like tailored reflections alongside your journal—off by
                default.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { id: 'NONE' as ComfortPreference, label: 'Off (Journal Only)' },
                  { id: 'BIBLE_VERSE' as ComfortPreference, label: 'Bible Verse (WEB)' },
                  { id: 'GENERAL_QUOTE' as ComfortPreference, label: 'Encouraging Word' },
                  { id: 'MINDFULNESS' as ComfortPreference, label: 'Mindful Grounding' },
                ].map((opt) => {
                  const selected = (ventThread?.comfort_preference || 'NONE') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => void handlePreferenceChange(opt.id)}
                      className={`duo-btn min-h-[52px] px-4 py-2.5 text-base ${
                        selected ? 'duo-btn-gold' : 'duo-btn-outline'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {comfortItem && ventThread?.comfort_preference !== 'NONE' && (
                <div className="mt-2 rounded-2xl bg-gradient-to-br from-[var(--up-gold-soft)] via-white to-[var(--up-green-soft)] border-2 border-[var(--up-gold)] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-3 py-1 rounded-full bg-white border border-[var(--up-maroon-border)] text-[13px] font-extrabold uppercase tracking-wider text-[var(--up-maroon)]">
                      Matched: {comfortItem.emotion}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleShowAnotherComfort()}
                      className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2 text-base font-extrabold"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Show Another</span>
                    </button>
                  </div>
                  {comfortItem.title && (
                    <p className="text-base font-extrabold text-[var(--ink)]">
                      {comfortItem.title}
                    </p>
                  )}
                  <p className="text-[18px] text-[var(--ink)] italic leading-relaxed">
                    &ldquo;{comfortItem.text}&rdquo;
                  </p>
                  {(comfortItem.reference || comfortItem.attribution) && (
                    <p className="text-base font-extrabold text-[var(--up-green)]">
                      — {comfortItem.reference || comfortItem.attribution}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NAMED PEER CONCERN REPORTING */}
      {activeView === 'CONCERN' && (
        <div className="space-y-6">
          <FeatureDisclosureBanner
            title="Accountable Peer Concern Notice"
            body="Concern reports record your name solely for Guidance Counselor triage and follow-up. Teachers and peers will NEVER see who submitted a report unless you grant consent."
            accepted={Boolean(acceptedDisclosures.concern_form)}
            onAccept={() => void handleAcceptDisclosure('concern_form')}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSubmitConcern}
              className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4"
            >
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Report a Peer Safety or Welfare Concern
              </h2>

              <StudentDirectoryPicker
                selectedId={concernStudent?.id ?? null}
                onSelect={setConcernStudent}
                label="Classmate / Student Concerned *"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="student-concern-cat"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Concern Type *
                  </label>
                  <select
                    id="student-concern-cat"
                    value={concernCategory}
                    onChange={(e) => setConcernCategory(e.target.value)}
                    className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  >
                    <option value="BULLYING">Bullying / Harassment</option>
                    <option value="WELFARE">Emotional Distress / Self-Harm Risk</option>
                    <option value="SAFETY">Physical Conflict / Threat</option>
                    <option value="ABSENTEEISM">Extended Absence / Withdrawal</option>
                    <option value="OTHER">Other Concern</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="student-concern-location"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Location
                  </label>
                  <input
                    id="student-concern-location"
                    type="text"
                    value={concernLocation}
                    onChange={(e) => setConcernLocation(e.target.value)}
                    placeholder="e.g., Stairwell, Canteen, Online"
                    className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-concern-details"
                  className="block text-base font-bold text-[var(--ink)] mb-1.5"
                >
                  Observed Details *
                </label>
                <textarea
                  id="student-concern-details"
                  required
                  rows={4}
                  value={concernDetails}
                  onChange={(e) => setConcernDetails(e.target.value)}
                  placeholder="Describe what happened or why you're concerned..."
                  className="w-full min-h-[120px] text-base px-4 py-3 rounded-xl border-2 bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={concernSubmitting}
                className="duo-btn duo-btn-maroon w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
              >
                <Flag className="w-5 h-5" />
                <span>
                  {concernSubmitting
                    ? 'Submitting to Guidance Office...'
                    : 'Submit Named Concern Report'}
                </span>
              </button>
            </form>

            <div className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-[var(--ink)]">
                  Your Submitted Concerns
                </h2>
                <span className="px-3 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                  {myConcerns.length} {myConcerns.length === 1 ? 'report' : 'reports'}
                </span>
              </div>

              {myConcerns.length === 0 ? (
                <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                  You have not filed any concern reports yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                  {myConcerns.map((rpt) => (
                    <div
                      key={rpt.id}
                      className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 p-5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="px-3 py-1 rounded-xl bg-white border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                          {rpt.tracking_code}
                        </span>
                        <span
                          className={`px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                            CONCERN_STATUS_BADGE[rpt.status] ||
                            'bg-stone-100 text-stone-800 border-stone-300'
                          }`}
                        >
                          {rpt.status}
                        </span>
                      </div>
                      <div className="text-base font-extrabold text-[var(--ink)]">
                        {rpt.subject_student_name} · {rpt.category}
                      </div>
                      <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                        {rpt.observation_details}
                      </p>
                      <div className="text-sm font-semibold text-[var(--ink-muted)]">
                        {new Date(rpt.created_at).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* OPTIONAL DAILY MOOD CHECK-IN */}
      {activeView === 'MOOD' && (
        <div className="space-y-6">
          {!moodEnabled && (
            <div className="duo-card bg-[var(--up-gold-soft)] border-[var(--up-gold)] p-6 space-y-2">
              <h2 className="text-xl font-extrabold text-[var(--up-gold-ink)]">
                Daily Mood Check-In Temporarily Paused
              </h2>
              <p className="text-[17px] text-[var(--ink)] leading-relaxed">
                Optional student self-mood entries are currently turned off in school system
                settings. Your previous check-in history remains safely stored below, and you can
                still reach your counselor anytime via Private Vent Space.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {moodEnabled && (
              <form
                onSubmit={handleSubmitMood}
                className="xl:col-span-6 duo-card p-6 sm:p-7 space-y-5"
              >
                <div>
                  <h2 className="text-xl font-extrabold text-[var(--ink)]">
                    How Are You Feeling Today?
                  </h2>
                  <p className="text-[17px] text-[var(--ink-muted)] mt-1 leading-relaxed">
                    Non-punitive wellness self-tracking visible only to your Guidance Counselor.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {MOOD_CHOICES.map((m) => {
                    const active = moodScore === m.score;
                    return (
                      <button
                        key={m.score}
                        type="button"
                        onClick={() => setMoodScore(m.score)}
                        aria-pressed={active}
                        className={`min-h-[92px] p-3.5 rounded-2xl border-2 border-b-4 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1.5 ${
                          active
                            ? 'border-[var(--up-green)] bg-[var(--up-green-soft)] text-[var(--up-green)] shadow-xs'
                            : 'border-[var(--border)] bg-white text-[var(--ink)] hover:bg-[var(--canvas)]'
                        }`}
                      >
                        <span className="text-3xl leading-none" aria-hidden="true">
                          {m.emoji}
                        </span>
                        <span className="text-base font-extrabold leading-snug">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label
                    htmlFor="student-mood-note"
                    className="block text-base font-bold text-[var(--ink)] mb-1.5"
                  >
                    Optional Reflection Note
                  </label>
                  <input
                    id="student-mood-note"
                    type="text"
                    value={moodNote}
                    onChange={(e) => setMoodNote(e.target.value)}
                    placeholder="What shaped your day?"
                    className="w-full min-h-[48px] text-base px-4 py-2.5 rounded-xl border-2 bg-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={moodSubmitting}
                  className="duo-btn duo-btn-green w-full min-h-[52px] px-6 py-3 text-base font-extrabold"
                >
                  <Smile className="w-5 h-5" />
                  <span>{moodSubmitting ? 'Saving Check-In...' : 'Save Check-In for Today'}</span>
                </button>
              </form>
            )}

            <div
              className={`${
                moodEnabled ? 'xl:col-span-6' : 'xl:col-span-12'
              } duo-card p-6 sm:p-7 space-y-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-[var(--ink)]">
                  Recent 30-Day Mood Log
                </h2>
                <span className="px-3 py-1 rounded-full bg-[var(--canvas)] border-2 border-[var(--border)] text-[13px] font-extrabold text-[var(--ink)] tabular-nums">
                  {moods.length} {moods.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              {moods.length === 0 ? (
                <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-[17px] text-[var(--ink-muted)]">
                  No mood check-ins logged yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                  {moods.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-2xl border-2 border-[var(--border)] bg-[var(--canvas)]/60 px-5 py-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="font-mono text-sm font-bold text-[var(--ink-muted)]">
                          {m.check_date}
                        </div>
                        <div className="text-[17px] font-semibold text-[var(--ink)]">
                          {m.note || 'No reflection note added'}
                        </div>
                      </div>
                      <span className="px-3.5 py-1.5 rounded-full bg-white border-2 border-[var(--up-green-border)] text-[var(--up-green)] text-sm font-extrabold tabular-nums">
                        {m.score} / 5
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
