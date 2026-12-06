import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Download, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import type { ReportsOverviewPayload, RiskLevel } from '../types';
import { api, downloadAuthenticatedCSV } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';

interface ReportsPanelProps {
  onError: (msg: string) => void;
}

const RISK_TIER_STYLES: Record<
  RiskLevel,
  { card: string; badge: string; bar: string; label: string }
> = {
  LOW: {
    card: 'bg-[var(--up-green-soft)] border-[var(--up-green-border)] text-[var(--up-green)]',
    badge: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
    bar: 'bg-[var(--up-green)]',
    label: 'Low Risk',
  },
  MEDIUM: {
    card: 'bg-[var(--up-gold-soft)] border-[var(--up-gold)] text-[var(--up-gold-ink)]',
    badge: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
    bar: 'bg-[var(--up-gold)]',
    label: 'Medium Risk',
  },
  HIGH: {
    card: 'bg-orange-50 border-orange-300 text-orange-900',
    badge: 'bg-orange-50 text-orange-900 border-orange-300',
    bar: 'bg-orange-500',
    label: 'High Risk',
  },
  CRITICAL: {
    card: 'bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)] text-[var(--up-maroon)]',
    badge: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
    bar: 'bg-[var(--up-maroon)]',
    label: 'Critical Risk',
  },
};

export function ReportsPanel({ onError }: ReportsPanelProps) {
  const { settings } = useSettings();
  const [data, setData] = useState<ReportsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const load = useCallback(async (quiet = false) => {
    if (quiet) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await api.reports.getOverview();
      setData(res);
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Failed loading reports.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const handleCSV = async (type: string) => {
    setDownloading(type);
    try {
      await downloadAuthenticatedCSV(type);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setDownloading(null);
    }
  };

  const schoolShort = settings.school_short_name || 'Campus';
  const academicYear = settings.academic_year || '2026-2027';

  if (loading && !data) {
    return (
      <div className="duo-card p-8 text-center text-base font-bold text-[var(--ink-muted)]">
        Generating institutional analytics and reports...
      </div>
    );
  }
  if (!data) return null;

  const { reports, pii_redacted } = data;
  const tiers = reports.at_risk_summary.tier_counts;
  const totalRiskCount = (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).reduce(
    (sum, t) => sum + (tiers[t] ?? 0),
    0
  );
  const maxAbsenceBucket = Math.max(
    1,
    ...reports.attendance_patterns.buckets.map((b) => b.count)
  );
  const maxMoodCount = Math.max(
    1,
    ...reports.mood_wellness_trends.teacher_mood_flags.map((m) => m.count)
  );

  return (
    <div className="w-full space-y-6 animate-fade-slide">
      {/* Header & Exports */}
      <div className="duo-card overflow-hidden">
        <div className="bg-gradient-to-r from-[var(--up-maroon-soft)] via-white to-[var(--up-green-soft)] p-6 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--up-maroon)] border-2 border-[var(--up-maroon-lip)] flex items-center justify-center text-white shrink-0 shadow-xs">
              <BarChart3 className="w-7 h-7 text-[var(--up-gold)]" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-extrabold text-[var(--ink)] tracking-tight">
                  Institutional Analytics &amp; Reports
                </h1>
                {pii_redacted ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-2 border-[var(--up-gold)]">
                    <Lock className="w-4 h-4" />
                    Aggregate School Overview (Privacy Protected)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-green-soft)] text-[var(--up-green)] border-2 border-[var(--up-green-border)]">
                    <ShieldCheck className="w-4 h-4" />
                    Scoped Clinical Analytics
                  </span>
                )}
              </div>
              <p className="text-base text-[var(--ink-muted)] leading-relaxed">
                {schoolShort} ({academicYear}) · Six institutional wellness &amp; safety reports with authenticated UTF-8 Excel CSV exports.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCSV('at-risk')}
              disabled={downloading !== null}
              className="duo-btn duo-btn-maroon min-h-[48px] px-4 py-2.5 text-base"
            >
              <Download className="w-4 h-4" />
              <span>{downloading === 'at-risk' ? 'Exporting...' : 'At-Risk CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCSV('attendance')}
              disabled={downloading !== null}
              className="duo-btn duo-btn-green min-h-[48px] px-4 py-2.5 text-base"
            >
              <Download className="w-4 h-4" />
              <span>{downloading === 'attendance' ? 'Exporting...' : 'Attendance CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCSV('incidents')}
              disabled={downloading !== null}
              className="duo-btn duo-btn-gold min-h-[48px] px-4 py-2.5 text-base"
            >
              <Download className="w-4 h-4" />
              <span>{downloading === 'incidents' ? 'Exporting...' : 'Incidents CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2.5 text-base"
              title="Refresh Reports"
            >
              <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Report 1 KPI Tiles & Proportional Distribution Chart */}
      <div className="duo-card p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold text-[var(--ink)]">
            School-Wide Risk Tier Distribution
          </h2>
          <span className="text-base font-bold text-[var(--ink-muted)] tabular-nums">
            Total Evaluated: {totalRiskCount}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).map((tier) => {
            const style = RISK_TIER_STYLES[tier];
            const count = tiers[tier] ?? 0;
            const pct = totalRiskCount > 0 ? Math.round((count / totalRiskCount) * 100) : 0;
            return (
              <div
                key={tier}
                className={`rounded-2xl border-2 border-b-4 p-5 space-y-2 ${style.card}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-extrabold uppercase tracking-wider">
                    {style.label}
                  </span>
                  <span className="text-[13px] font-extrabold tabular-nums">{pct}%</span>
                </div>
                <div className="text-3xl font-black tabular-nums">{count}</div>
                <div className="w-full h-2.5 rounded-full bg-white/75 overflow-hidden border border-black/10">
                  <div
                    className={`h-full rounded-full transition-all ${style.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Report 1 Table */}
        <div className="duo-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold text-[var(--ink)]">
              1. At-Risk Summary ({pii_redacted ? 'Grade & Section Counts' : 'Scoped Student Roster'})
            </h3>
          </div>
          <div className="max-h-80 overflow-auto rounded-2xl border-2 border-[var(--border)]">
            {pii_redacted || !reports.at_risk_summary.student_rows ? (
              <table className="w-full text-base">
                <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)] sticky top-0">
                  <tr>
                    <th className="py-4 px-4 text-left">Grade &amp; Section</th>
                    <th className="py-4 px-4 text-left">Risk Tier</th>
                    <th className="py-4 px-4 text-right">Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {reports.at_risk_summary.aggregate_rows.map((r, i) => (
                    <tr key={i} className="hover:bg-[var(--canvas)]/60">
                      <td className="py-4 px-4 font-bold text-[var(--ink)]">
                        Grade {r.grade_level} · {r.section_name}
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                            RISK_TIER_STYLES[r.risk_level]?.badge || 'bg-stone-100 text-stone-800 border-stone-300'
                          }`}
                        >
                          {r.risk_level}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right font-black tabular-nums text-[var(--ink)]">
                        {r.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-base">
                <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)] sticky top-0">
                  <tr>
                    <th className="py-4 px-4 text-left">ID</th>
                    <th className="py-4 px-4 text-left">Student</th>
                    <th className="py-4 px-4 text-left">Class</th>
                    <th className="py-4 px-4 text-left">Tier</th>
                    <th className="py-4 px-4 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {reports.at_risk_summary.student_rows.map((s) => (
                    <tr key={s.student_id_number} className="hover:bg-[var(--canvas)]/60">
                      <td className="py-4 px-4 text-[var(--ink-muted)] font-mono tabular-nums">
                        {s.student_id_number}
                      </td>
                      <td className="py-4 px-4 font-bold text-[var(--ink)]">{s.name}</td>
                      <td className="py-4 px-4">
                        G{s.grade_level} {s.section_name}
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                            RISK_TIER_STYLES[s.risk_level]?.badge || 'bg-stone-100 text-stone-800 border-stone-300'
                          }`}
                        >
                          {s.risk_level}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right font-black tabular-nums">{s.total_score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Report 2: Attendance Patterns */}
        <div className="duo-card p-6 space-y-4">
          <h3 className="text-lg font-extrabold text-[var(--ink)]">
            2. Absence Patterns by Section &amp; Month
          </h3>
          <div className="max-h-80 overflow-auto rounded-2xl border-2 border-[var(--border)]">
            {reports.attendance_patterns.buckets.length === 0 ? (
              <p className="p-6 text-base text-[var(--ink-muted)]">No absence logs recorded yet.</p>
            ) : (
              <table className="w-full text-base">
                <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)] sticky top-0">
                  <tr>
                    <th className="py-4 px-4 text-left">Month</th>
                    <th className="py-4 px-4 text-left">Grade &amp; Section</th>
                    <th className="py-4 px-4 text-left">Volume</th>
                    <th className="py-4 px-4 text-right">Absences</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {reports.attendance_patterns.buckets.map((b, idx) => {
                    const widthPct = Math.round((b.count / maxAbsenceBucket) * 100);
                    return (
                      <tr key={idx} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-4 px-4 font-mono tabular-nums text-[var(--ink-muted)]">
                          {b.month}
                        </td>
                        <td className="py-4 px-4 font-bold text-[var(--ink)]">
                          Grade {b.grade_level} · {b.section_name}
                        </td>
                        <td className="py-4 px-4 min-w-[120px]">
                          <div className="w-full h-3 rounded-full bg-[var(--canvas)] border border-[var(--border)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--up-maroon)]"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-4 px-4 text-right font-black tabular-nums text-[var(--ink)]">
                          {b.count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Report 3: Mood & Wellness Trends */}
        <div className="duo-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold text-[var(--ink)]">
              3. Mood &amp; Wellness Trends (Aggregated)
            </h3>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-green-soft)] text-[var(--up-green)] border border-[var(--up-green-border)] tabular-nums">
              Self Check-Ins: {reports.mood_wellness_trends.self_mood_entries}
            </span>
          </div>

          {reports.mood_wellness_trends.teacher_mood_flags.length === 0 ? (
            <p className="text-base text-[var(--ink-muted)]">No teacher mood observations recorded yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {reports.mood_wellness_trends.teacher_mood_flags.map((m) => {
                const widthPct = Math.round((m.count / maxMoodCount) * 100);
                return (
                  <div
                    key={m.mood_selected}
                    className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4 space-y-2"
                  >
                    <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                      {m.mood_selected}
                    </div>
                    <div className="text-2xl font-black text-[var(--ink)] tabular-nums">
                      {m.count}
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-white border border-[var(--border)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--up-green)]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Report 4: Kudos & Vent Engagement */}
        <div className="duo-card p-6 space-y-5">
          <h3 className="text-lg font-extrabold text-[var(--ink)]">
            4. Kudos &amp; Vent Space Engagement (No Content PII)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] p-4 space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--up-green)]">
                Public Kudos
              </div>
              <div className="text-2xl font-black text-[var(--up-green)] tabular-nums">
                {reports.kudos_vent_engagement.public_kudos}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-4 space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--up-gold-ink)]">
                Routed to Vent
              </div>
              <div className="text-2xl font-black text-[var(--up-gold-ink)] tabular-nums">
                {reports.kudos_vent_engagement.converted_to_vent}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] p-4 space-y-1">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--up-maroon)]">
                Vent Entries
              </div>
              <div className="text-2xl font-black text-[var(--up-maroon)] tabular-nums">
                {reports.kudos_vent_engagement.total_vent_entries}
              </div>
            </div>
          </div>
          {reports.kudos_vent_engagement.emotion_breakdown.length > 0 && (
            <div className="space-y-2">
              <div className="text-[14px] font-bold text-[var(--ink-muted)]">
                Detected Emotion Themes
              </div>
              <div className="flex flex-wrap gap-2">
                {reports.kudos_vent_engagement.emotion_breakdown.map((eb) => (
                  <span
                    key={eb.emotion}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--canvas)] text-[var(--ink)] border border-[var(--border)]"
                  >
                    <span>{eb.emotion}</span>
                    <span className="tabular-nums text-[var(--up-maroon)]">{eb.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Report 5: Incident & Concern Volume */}
        <div className="duo-card p-6 space-y-5">
          <h3 className="text-lg font-extrabold text-[var(--ink)]">
            5. Concerns &amp; Formal Incidents Volume
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4">
              <div className="text-[13px] font-extrabold uppercase text-[var(--ink-muted)]">
                Formal Total
              </div>
              <div className="text-2xl font-black tabular-nums text-[var(--ink)] mt-1">
                {reports.incident_concern_volume.formal_total}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--up-gold-soft)] border-2 border-[var(--up-gold)] p-4">
              <div className="text-[13px] font-extrabold uppercase text-[var(--up-gold-ink)]">
                Minor
              </div>
              <div className="text-2xl font-black text-[var(--up-gold-ink)] tabular-nums mt-1">
                {reports.incident_concern_volume.formal_minor}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] p-4">
              <div className="text-[13px] font-extrabold uppercase text-[var(--up-maroon)]">
                Major
              </div>
              <div className="text-2xl font-black text-[var(--up-maroon)] tabular-nums mt-1">
                {reports.incident_concern_volume.formal_major}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] p-4">
              <div className="text-[13px] font-extrabold uppercase text-[var(--up-green)]">
                Resolved
              </div>
              <div className="text-2xl font-black text-[var(--up-green)] tabular-nums mt-1">
                {reports.incident_concern_volume.formal_resolved}
              </div>
            </div>
          </div>

          <div className="max-h-56 overflow-auto rounded-2xl border-2 border-[var(--border)]">
            <table className="w-full text-base">
              <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)] sticky top-0">
                <tr>
                  <th className="py-4 px-4 text-left">Concern Category</th>
                  <th className="py-4 px-4 text-left">Status</th>
                  <th className="py-4 px-4 text-right">Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {reports.incident_concern_volume.concerns.map((c, idx) => (
                  <tr key={idx} className="hover:bg-[var(--canvas)]/60">
                    <td className="py-4 px-4 font-bold text-[var(--ink)]">{c.category}</td>
                    <td className="py-4 px-4">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-bold bg-[var(--canvas)] text-[var(--ink-muted)] border border-[var(--border)]">
                        {c.status}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-right font-black tabular-nums">{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Report 6: Cohort Progress Snapshots */}
        <div className="duo-card p-6 space-y-4">
          <h3 className="text-lg font-extrabold text-[var(--ink)]">
            6. Cohort Progress Snapshots (Monthly)
          </h3>
          {reports.cohort_progress.snapshots.length === 0 ? (
            <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-6 text-base text-[var(--ink-muted)]">
              Monthly risk snapshots populate automatically as risk evaluations run.
            </div>
          ) : (
            <div className="max-h-80 overflow-auto rounded-2xl border-2 border-[var(--border)]">
              <table className="w-full text-base">
                <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)] sticky top-0">
                  <tr>
                    <th className="py-4 px-4 text-left">Month</th>
                    <th className="py-4 px-4 text-left">Risk Tier</th>
                    <th className="py-4 px-4 text-right">Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {reports.cohort_progress.snapshots.map((snap, i) => (
                    <tr key={i} className="hover:bg-[var(--canvas)]/60">
                      <td className="py-4 px-4 font-mono tabular-nums text-[var(--ink-muted)]">
                        {snap.snapshot_month}
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                            RISK_TIER_STYLES[snap.risk_level]?.badge || 'bg-stone-100 text-stone-800 border-stone-300'
                          }`}
                        >
                          {snap.risk_level}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right font-black tabular-nums text-[var(--ink)]">
                        {snap.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
