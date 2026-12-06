import { useEffect, useState } from 'react';
import { BookOpen, Quote, Sparkles, X } from 'lucide-react';
import type { DailyWidgetPayload } from '../types';
import { api } from '../services/api';

interface DailyWidgetBannerProps {
  open: boolean;
  onClose: () => void;
}

export function DailyWidgetBanner({ open, onClose }: DailyWidgetBannerProps) {
  const [payload, setPayload] = useState<DailyWidgetPayload | null>(null);
  const [selectedMode, setSelectedMode] = useState<'VERSE' | 'WORD' | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      api.widget
        .getDaily()
        .then((res) => {
          if (!active) return;
          setPayload(res);
          if (res.response_choice === 'VERSE') setSelectedMode('VERSE');
          else if (res.response_choice === 'WORD') setSelectedMode('WORD');
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open]);

  if (!open) return null;

  const choose = async (choice: 'VERSE' | 'WORD' | 'SKIP', itemId?: number) => {
    try {
      await api.widget.respond(choice, itemId);
    } catch {
      // ignore non-critical persistence failures
    }
    if (choice === 'SKIP') {
      onClose();
      return;
    }
    setSelectedMode(choice);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-reflection-title"
        className="duo-card w-full max-w-3xl max-h-[92vh] overflow-y-auto animate-duo-pop"
      >
        <div className="px-6 py-5 bg-[var(--up-green)] text-white border-b-4 border-[var(--up-green-lip)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Sparkles className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="min-w-0">
              <h2 id="daily-reflection-title" className="text-2xl font-extrabold leading-tight">
                Daily Reflection &amp; Word of the Day
              </h2>
              <p className="text-base text-emerald-100">
                Optional daily pause{payload?.date ? ` · ${payload.date}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void choose('SKIP', 0)}
            aria-label="Skip and close daily reflection"
            className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center text-emerald-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-6">
          {loading ? (
            <div className="text-center py-10 text-[17px] font-medium text-[var(--ink-muted)]">
              Loading today&apos;s reflection library...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {payload?.verse && (
                  <button
                    type="button"
                    onClick={() => void choose('VERSE', payload.verse?.id)}
                    className={`min-h-[48px] text-left rounded-2xl border-2 border-b-4 p-5 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      selectedMode === 'VERSE'
                        ? 'border-[var(--up-maroon)] bg-[var(--up-maroon-soft)]'
                        : 'border-[var(--border)] bg-[var(--canvas)] hover:border-[var(--up-maroon-border)]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-2 text-base font-extrabold text-[var(--up-maroon)]">
                          <BookOpen className="w-5 h-5 shrink-0" />
                          <span>Verse of the Day</span>
                        </span>
                        <span className="px-3 py-0.5 rounded-full bg-white border border-[var(--up-maroon-border)] text-[13px] font-extrabold uppercase tracking-wide text-[var(--up-maroon)]">
                          {payload.verse.emotion_category}
                        </span>
                      </div>
                      <p className="text-[18px] text-[var(--ink)] italic leading-relaxed">
                        &ldquo;{payload.verse.verse_text}&rdquo;
                      </p>
                    </div>
                    <p className="text-base font-extrabold text-[var(--up-maroon)]">
                      — {payload.verse.reference}
                    </p>
                  </button>
                )}

                {payload?.quote && (
                  <button
                    type="button"
                    onClick={() => void choose('WORD', payload.quote?.id)}
                    className={`min-h-[48px] text-left rounded-2xl border-2 border-b-4 p-5 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      selectedMode === 'WORD'
                        ? 'border-[var(--up-green)] bg-[var(--up-green-soft)]'
                        : 'border-[var(--border)] bg-[var(--canvas)] hover:border-[var(--up-green-border)]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-2 text-base font-extrabold text-[var(--up-green)]">
                          <Quote className="w-5 h-5 shrink-0" />
                          <span>Word of the Day</span>
                        </span>
                        <span className="px-3 py-0.5 rounded-full bg-white border border-[var(--up-green-border)] text-[13px] font-extrabold uppercase tracking-wide text-[var(--up-green)]">
                          {payload.quote.emotion_category}
                        </span>
                      </div>
                      <p className="text-[18px] text-[var(--ink)] italic leading-relaxed">
                        &ldquo;{payload.quote.quote_text}&rdquo;
                      </p>
                    </div>
                    <p className="text-base font-extrabold text-[var(--up-green)]">
                      — {payload.quote.attribution}
                    </p>
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t-2 border-[var(--border)]">
                <p className="text-base text-[var(--ink-muted)]">
                  Public-domain WEB Scripture &amp; curated reflections · Opt out anytime.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void choose('SKIP', 0)}
                    className="duo-btn duo-btn-outline min-h-[48px] px-5 py-2.5 text-base"
                  >
                    Dismiss / Skip Today
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="duo-btn duo-btn-green min-h-[48px] px-6 py-2.5 text-base font-extrabold"
                  >
                    Continue to Portal
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
