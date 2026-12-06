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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-900 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="text-sm font-bold">Daily Reflection &amp; Word of the Day</h2>
              <p className="text-[11px] text-indigo-200">
                Optional institutional pause{payload?.date ? ` · ${payload.date}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void choose('SKIP', 0)}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {loading ? (
            <div className="text-center py-8 text-xs text-slate-500">Loading today&apos;s reflection library...</div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {payload?.verse && (
                  <div
                    onClick={() => void choose('VERSE', payload.verse?.id)}
                    className={`rounded-xl border p-4 cursor-pointer transition-all ${
                      selectedMode === 'VERSE'
                        ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 hover:border-indigo-300 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-800">
                        <BookOpen className="w-3.5 h-3.5" />
                        Verse of the Day
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                        {payload.verse.emotion_category}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 italic leading-relaxed">
                      &ldquo;{payload.verse.verse_text}&rdquo;
                    </p>
                    <p className="mt-2.5 text-xs font-semibold text-indigo-700">— {payload.verse.reference}</p>
                  </div>
                )}

                {payload?.quote && (
                  <div
                    onClick={() => void choose('WORD', payload.quote?.id)}
                    className={`rounded-xl border p-4 cursor-pointer transition-all ${
                      selectedMode === 'WORD'
                        ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 hover:border-emerald-300 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                        <Quote className="w-3.5 h-3.5" />
                        Word of the Day
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">
                        {payload.quote.emotion_category}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 italic leading-relaxed">
                      &ldquo;{payload.quote.quote_text}&rdquo;
                    </p>
                    <p className="mt-2.5 text-xs font-semibold text-emerald-700">— {payload.quote.attribution}</p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <p className="text-[11px] text-slate-500">
                  Public-domain WEB Scripture &amp; curated institutional reflections · Opt-out anytime.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void choose('SKIP', 0)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Dismiss / Skip Today
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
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
