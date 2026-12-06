import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Download, Lock, RefreshCw } from 'lucide-react';
import type { ReportsOverviewPayload } from '../types';
import { api, downloadAuthenticatedCSV } from '../services/api';

interface ReportsPanelProps {
  onError: (msg: string) => void;
}

export function ReportsPanel({ onError }: ReportsPanelProps) {
  const [data, setData] = useState<ReportsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.reports.getOverview();
      setData(res);
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Failed loading reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.reports
      .getOverview()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) onErrorRef.current(err instanceof Error ? err.message : 'Failed loading reports.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500">Generating institutional reports...</div>;
  }
  if (!data) return null;

  const { reports, pii_redacted } = data;
  const tiers = reports.at_risk_summary.tier_counts;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">Institutional Analytics &amp; 6 Static Reports</h2>
            {pii_redacted && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                <Lock className="w-3 h-3" />
                Aggregate Only (Zero Student PII)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            UTF-8 BOM Excel-ready exports stream securely with Bearer JWT authorization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCSV('at-risk')}
            disabled={downloading !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600" />
            {downloading === 'at-risk' ? 'Exporting...' : 'At-Risk CSV'}
          </button>
          <button
            type="button"
            onClick={() => void handleCSV('attendance')}
            disabled={downloading !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            {downloading === 'attendance' ? 'Exporting...' : 'Attendance CSV'}
          </button>
          <button
            type="button"
            onClick={() => void handleCSV('incidents')}
            disabled={downloading !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-600" />
            {downloading === 'incidents' ? 'Exporting...' : 'Incidents CSV'}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 cursor-pointer"
            title="Refresh Reports"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Report 1 & Report 6: At-Risk Distribution & Aggregate Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).map((tier) => {
          const badgeMap = {
            LOW: 'bg-emerald-50 border-emerald-200 text-emerald-800',
            MEDIUM: 'bg-amber-50 border-amber-200 text-amber-800',
            HIGH: 'bg-orange-50 border-orange-200 text-orange-800',
            CRITICAL: 'bg-rose-50 border-rose-200 text-rose-800',
          };
          return (
            <div key={tier} className={`rounded-xl border p-4 ${badgeMap[tier]}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider">{tier} RISK</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{tiers[tier] ?? 0}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Report 1 Table (Counselor sees students; Principal sees Grade/Section aggregates only) */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            1. At-Risk Summary ({pii_redacted ? 'Grade / Section Counts' : 'Scoped Student Roster'})
          </h3>
          <div className="max-h-64 overflow-auto">
            {pii_redacted || !reports.at_risk_summary.student_rows ? (
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-1.5 text-left">Grade &amp; Section</th>
                    <th className="py-1.5 text-left">Tier</th>
                    <th className="py-1.5 text-right">Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.at_risk_summary.aggregate_rows.map((r, i) => (
                    <tr key={i}>
                      <td className="py-1.5 font-medium text-slate-800">Grade {r.grade_level} · {r.section_name}</td>
                      <td className="py-1.5 font-semibold">{r.risk_level}</td>
                      <td className="py-1.5 text-right tabular-nums">{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-1.5 text-left">ID</th>
                    <th className="py-1.5 text-left">Student</th>
                    <th className="py-1.5 text-left">Class</th>
                    <th className="py-1.5 text-left">Tier</th>
                    <th className="py-1.5 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.at_risk_summary.student_rows.map((s) => (
                    <tr key={s.student_id_number}>
                      <td className="py-1.5 text-slate-500 tabular-nums">{s.student_id_number}</td>
                      <td className="py-1.5 font-medium text-slate-800">{s.name}</td>
                      <td className="py-1.5">G{s.grade_level} {s.section_name}</td>
                      <td className="py-1.5 font-semibold">{s.risk_level}</td>
                      <td className="py-1.5 text-right tabular-nums">{s.total_score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Report 2: Attendance Patterns */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            2. Absence Patterns by Section &amp; Month
          </h3>
          <div className="max-h-64 overflow-auto">
            {reports.attendance_patterns.buckets.length === 0 ? (
              <p className="text-xs text-slate-400">No absence logs recorded yet.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-1.5 text-left">Month</th>
                    <th className="py-1.5 text-left">Grade &amp; Section</th>
                    <th className="py-1.5 text-right">Absences</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.attendance_patterns.buckets.map((b, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 tabular-nums text-slate-600">{b.month}</td>
                      <td className="py-1.5 font-medium text-slate-800">Grade {b.grade_level} · {b.section_name}</td>
                      <td className="py-1.5 text-right font-semibold tabular-nums">{b.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Report 3: Mood & Wellness Trends */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            3. Mood &amp; Wellness Trends (Aggregated)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {reports.mood_wellness_trends.teacher_mood_flags.map((m) => (
              <div key={m.mood_selected} className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                <div className="text-[11px] font-semibold text-slate-500">{m.mood_selected}</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">{m.count}</div>
              </div>
            ))}
          </div>
          <div className="text-xs text-slate-600">
            Optional Student Self-Check-In Entries: <strong className="tabular-nums">{reports.mood_wellness_trends.self_mood_entries}</strong>
          </div>
        </div>

        {/* Report 4: Kudos & Vent Engagement */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            4. Kudos &amp; Vent Space Engagement (No Content PII)
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5">
              <div className="text-[11px] font-semibold text-emerald-700">Public Kudos</div>
              <div className="text-lg font-bold text-emerald-900 tabular-nums">{reports.kudos_vent_engagement.public_kudos}</div>
            </div>
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5">
              <div className="text-[11px] font-semibold text-amber-700">Silently Converted</div>
              <div className="text-lg font-bold text-amber-900 tabular-nums">{reports.kudos_vent_engagement.converted_to_vent}</div>
            </div>
            <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-2.5">
              <div className="text-[11px] font-semibold text-indigo-700">Vent Entries</div>
              <div className="text-lg font-bold text-indigo-900 tabular-nums">{reports.kudos_vent_engagement.total_vent_entries}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {reports.kudos_vent_engagement.emotion_breakdown.map((eb) => (
              <span key={eb.emotion} className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700">
                {eb.emotion}: <strong className="tabular-nums">{eb.count}</strong>
              </span>
            ))}
          </div>
        </div>

        {/* Report 5: Incident & Concern Volume */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            5. Concerns &amp; Formal Incidents Volume
          </h3>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
              <div className="text-[10px] text-slate-500 uppercase">Formal Total</div>
              <div className="text-base font-bold tabular-nums">{reports.incident_concern_volume.formal_total}</div>
            </div>
            <div className="rounded-lg bg-sky-50 border border-sky-200 p-2">
              <div className="text-[10px] text-sky-700 uppercase">Minor</div>
              <div className="text-base font-bold text-sky-900 tabular-nums">{reports.incident_concern_volume.formal_minor}</div>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-2">
              <div className="text-[10px] text-rose-700 uppercase">Major</div>
              <div className="text-base font-bold text-rose-900 tabular-nums">{reports.incident_concern_volume.formal_major}</div>
            </div>
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2">
              <div className="text-[10px] text-emerald-700 uppercase">Resolved</div>
              <div className="text-base font-bold text-emerald-900 tabular-nums">{reports.incident_concern_volume.formal_resolved}</div>
            </div>
          </div>
          <div className="max-h-32 overflow-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-1 text-left">Concern Category</th>
                  <th className="py-1 text-left">Status</th>
                  <th className="py-1 text-right">Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.incident_concern_volume.concerns.map((c, idx) => (
                  <tr key={idx}>
                    <td className="py-1 font-medium text-slate-800">{c.category}</td>
                    <td className="py-1 text-slate-600">{c.status}</td>
                    <td className="py-1 text-right tabular-nums">{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Report 6: Cohort Progress Snapshots */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            6. Cohort Progress Snapshots (Monthly)
          </h3>
          {reports.cohort_progress.snapshots.length === 0 ? (
            <p className="text-xs text-slate-400">Monthly risk snapshots populate automatically as risk evaluations run.</p>
          ) : (
            <div className="max-h-44 overflow-auto">
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-1.5 text-left">Month</th>
                    <th className="py-1.5 text-left">Risk Tier</th>
                    <th className="py-1.5 text-right">Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.cohort_progress.snapshots.map((snap, i) => (
                    <tr key={i}>
                      <td className="py-1.5 tabular-nums text-slate-600">{snap.snapshot_month}</td>
                      <td className="py-1.5 font-semibold">{snap.risk_level}</td>
                      <td className="py-1.5 text-right tabular-nums">{snap.count}</td>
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
