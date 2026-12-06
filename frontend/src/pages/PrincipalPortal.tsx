import { useCallback, useEffect, useRef, useState } from 'react';
import { Gavel, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import type { FormalIncident, ModuleKey } from '../types';
import { api } from '../services/api';
import { useSettings } from '../contexts/SettingsContext';

interface PrincipalPortalProps {
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type PrincipalView = 'OVERVIEW' | 'INCIDENTS';

function moduleToView(activeModule?: ModuleKey): PrincipalView {
  return activeModule === 'principal_incidents' ? 'INCIDENTS' : 'OVERVIEW';
}

const RISK_BADGE_MAP: Record<string, string> = {
  LOW: 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]',
  MEDIUM: 'bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-[var(--up-gold)]',
  HIGH: 'bg-orange-50 text-orange-900 border-orange-300',
  CRITICAL: 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]',
};

const RISK_BAR_MAP: Record<string, string> = {
  LOW: 'bg-[var(--up-green)]',
  MEDIUM: 'bg-[var(--up-gold)]',
  HIGH: 'bg-orange-500',
  CRITICAL: 'bg-[var(--up-maroon)]',
};

export function PrincipalPortal({
  activeModule = 'principal_overview',
  onSuccess,
  onError,
}: PrincipalPortalProps) {
  const { settings } = useSettings();
  const activeView = moduleToView(activeModule);

  const [summary, setSummary] = useState<{
    active_students: number;
    consents_given: number;
    consents_pending: number;
    consents_withdrawn: number;
    absences_last_30_days: number;
    open_concerns: number;
    resolved_concerns: number;
    incidents_awaiting_decision: number;
    incidents_major_total: number;
    incidents_minor_total: number;
    incidents_sla_overdue: number;
  } | null>(null);
  const [riskDistribution, setRiskDistribution] = useState<
    Array<{ risk_level: string; count: number }>
  >([]);
  const [gradeBreakdown, setGradeBreakdown] = useState<
    Array<{ grade_level: number; section_name: string; risk_level: string; count: number }>
  >([]);
  const [incidents, setIncidents] = useState<FormalIncident[]>([]);
  const [decisionMap, setDecisionMap] = useState<Record<number, string>>({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadView = useCallback(async (view: PrincipalView, quiet = false) => {
    if (quiet) setRefreshing(true);
    try {
      if (view === 'OVERVIEW') {
        const res = await api.principal.getDashboard();
        setSummary(res.summary);
        setRiskDistribution(res.risk_distribution || []);
        setGradeBreakdown(res.grade_breakdown || []);
      } else {
        const res = await api.principal.getIncidents();
        setIncidents(res.incidents || []);
      }
    } catch (err) {
      onErrorRef.current(
        err instanceof Error ? err.message : 'Failed loading Principal oversight data.'
      );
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

  const handleDecide = async (id: number) => {
    const decision = decisionMap[id]?.trim();
    if (!decision) {
      onError('Enter the formal institutional sanction or resolution decision.');
      return;
    }
    setSubmittingId(id);
    try {
      await api.principal.decideIncident(id, {
        principal_decision: decision,
        parent_contacted: true,
      });
      onSuccess('Formal Major Incident decision recorded and resolved.');
      await loadView('INCIDENTS', true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed recording decision.');
    } finally {
      setSubmittingId(null);
    }
  };

  const schoolName = settings.school_name || 'Institution';
  const schoolShort = settings.school_short_name || 'Campus';
  const academicYear = settings.academic_year || '2026-2027';

  const riskCountsByTier = riskDistribution.reduce<Record<string, number>>((acc, item) => {
    acc[item.risk_level] = item.count;
    return acc;
  }, {});
  const totalRiskEvaluated = (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).reduce(
    (sum, tier) => sum + (riskCountsByTier[tier] || 0),
    0
  );

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Header Banner */}
      <div className="duo-card overflow-hidden">
        <div className="bg-gradient-to-r from-[var(--up-gold-soft)] via-white to-[var(--up-maroon-soft)] p-6 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--up-maroon)] border-2 border-[var(--up-maroon-lip)] flex items-center justify-center text-white shrink-0 shadow-xs">
              {activeView === 'INCIDENTS' ? (
                <Gavel className="w-7 h-7 text-[var(--up-gold)]" />
              ) : (
                <ShieldCheck className="w-7 h-7 text-[var(--up-gold)]" />
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-extrabold text-[var(--ink)] tracking-tight">
                  {activeView === 'INCIDENTS'
                    ? 'Major Sanction Approvals'
                    : 'Office of the Principal — School Overview'}
                </h1>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-gold-soft)] text-[var(--up-gold-ink)] border-2 border-[var(--up-gold)]">
                  <Lock className="w-4 h-4" />
                  Aggregate School Overview (Privacy Protected)
                </span>
              </div>
              <p className="text-base text-[var(--ink-muted)] leading-relaxed">
                {schoolName} ({schoolShort} · {academicYear}) — Zero student clinical counseling notes on oversight dashboards.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadView(activeView, true)}
            disabled={refreshing}
            className="duo-btn duo-btn-outline min-h-[48px] px-4 py-2.5 text-base shrink-0"
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* OVERVIEW */}
      {activeView === 'OVERVIEW' && !summary && (
        <div className="duo-card p-8 text-center text-base font-bold text-[var(--ink-muted)] animate-fade-slide">
          Loading school overview metrics...
        </div>
      )}
      {activeView === 'OVERVIEW' && summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <div className="duo-card p-6 space-y-2 border-l-8 border-l-[var(--up-green)]">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                Enrolled Active Students
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                {summary.active_students}
              </div>
              <div className="text-[14px] font-bold text-[var(--up-green)]">
                Consent Given: {summary.consents_given} · Pending: {summary.consents_pending}
              </div>
            </div>

            <div className="duo-card p-6 space-y-2 border-l-8 border-l-[var(--up-gold)]">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                30-Day Logged Absences
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                {summary.absences_last_30_days}
              </div>
              <div className="text-[14px] font-semibold text-[var(--ink-muted)]">
                School-wide attendance volume
              </div>
            </div>

            <div className="duo-card p-6 space-y-2 border-l-8 border-l-stone-400">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                Informal Concerns Volume
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--ink)]">
                {summary.open_concerns + summary.resolved_concerns}
              </div>
              <div className="text-[14px] font-semibold text-[var(--ink-muted)]">
                Open: {summary.open_concerns} · Resolved: {summary.resolved_concerns}
              </div>
            </div>

            <div className="duo-card p-6 space-y-2 bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)] border-l-8 border-l-[var(--up-maroon)]">
              <div className="text-[13px] font-extrabold uppercase tracking-wider text-[var(--up-maroon)]">
                Awaiting Principal Action
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--up-maroon)]">
                {summary.incidents_awaiting_decision}
              </div>
              <div className="text-[14px] font-bold text-[var(--up-maroon)]">
                Major: {summary.incidents_major_total} · Minor: {summary.incidents_minor_total} · SLA Overdue:{' '}
                {summary.incidents_sla_overdue}
              </div>
            </div>
          </div>

          {/* Risk Distribution Strip */}
          <div className="duo-card p-6 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Aggregate Student Wellness Distribution
              </h2>
              <span className="text-base font-bold text-[var(--ink-muted)] tabular-nums">
                Evaluated Students: {totalRiskEvaluated}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).map((tier) => {
                const count = riskCountsByTier[tier] || 0;
                const pct =
                  totalRiskEvaluated > 0 ? Math.round((count / totalRiskEvaluated) * 100) : 0;
                return (
                  <div
                    key={tier}
                    className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                          RISK_BADGE_MAP[tier]
                        }`}
                      >
                        {tier}
                      </span>
                      <span className="text-[14px] font-extrabold tabular-nums text-[var(--ink-muted)]">
                        {pct}%
                      </span>
                    </div>
                    <div className="text-2xl font-black tabular-nums text-[var(--ink)]">
                      {count}
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-white border border-[var(--border)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${RISK_BAR_MAP[tier]}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Grade & Section Table */}
          <div className="duo-card p-6 sm:p-7 space-y-4">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--ink)]">
                Aggregate Grade &amp; Section Wellness Breakdown
              </h2>
              <p className="text-base text-[var(--ink-muted)]">
                Headcounts grouped strictly by grade level, section, and risk tier with zero personal identifiers.
              </p>
            </div>

            {gradeBreakdown.length === 0 ? (
              <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-6 text-base text-[var(--ink-muted)]">
                No active student section breakdown records available yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border-2 border-[var(--border)]">
                <table className="w-full text-base">
                  <thead className="bg-[var(--canvas)] border-b-2 border-[var(--border)]">
                    <tr>
                      <th className="py-4 px-4 text-left">Grade Level</th>
                      <th className="py-4 px-4 text-left">Section</th>
                      <th className="py-4 px-4 text-left">Risk Tier</th>
                      <th className="py-4 px-4 text-right">Headcount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {gradeBreakdown.map((r, i) => (
                      <tr key={i} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-4 px-4 font-extrabold text-[var(--ink)]">
                          Grade {r.grade_level}
                        </td>
                        <td className="py-4 px-4 font-semibold text-[var(--ink)]">
                          {r.section_name}
                        </td>
                        <td className="py-4 px-4">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold border ${
                              RISK_BADGE_MAP[r.risk_level] ||
                              'bg-stone-100 text-stone-800 border-stone-300'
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
              </div>
            )}
          </div>
        </div>
      )}

      {/* MAJOR FORMAL INCIDENTS */}
      {activeView === 'INCIDENTS' && (
        <div className="duo-card p-6 sm:p-7 space-y-5">
          <div>
            <h2 className="text-xl font-extrabold text-[var(--ink)]">
              Major Formal Incident Decision Workbench
            </h2>
            <p className="text-base text-[var(--ink-muted)] mt-1">
              Subject student identification is presented solely on escalated Major formal incidents requiring Principal resolution.
            </p>
          </div>

          {incidents.length === 0 ? (
            <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-8 text-center text-base font-semibold text-[var(--ink-muted)]">
              No Major formal incidents in the Principal review queue.
            </div>
          ) : (
            <div className="space-y-5">
              {incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="rounded-2xl border-2 border-[var(--border)] bg-white p-6 space-y-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="px-3 py-1 rounded-xl bg-[var(--canvas)] border border-[var(--border)] font-mono text-base font-extrabold text-[var(--ink)]">
                        {inc.reference_code}
                      </span>
                      <h3 className="text-xl font-extrabold text-[var(--ink)]">{inc.title}</h3>
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border border-[var(--up-maroon-border)]">
                        {inc.status}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-extrabold tabular-nums border ${
                        inc.is_overdue
                          ? 'bg-[var(--up-maroon-soft)] text-[var(--up-maroon)] border-[var(--up-maroon-border)]'
                          : 'bg-[var(--up-green-soft)] text-[var(--up-green)] border-[var(--up-green-border)]'
                      }`}
                    >
                      {inc.working_days_remaining} working days SLA remaining
                    </span>
                  </div>

                  <div className="rounded-2xl bg-[var(--canvas)] border-2 border-[var(--border)] p-5 space-y-2.5 text-base text-[var(--ink)]">
                    <div>
                      <strong className="font-extrabold">Subject Student:</strong>{' '}
                      {inc.student
                        ? `${inc.student.first_name} ${inc.student.last_name} (${
                            inc.student.student_profile?.student_id_number || 'ID Unassigned'
                          } · Grade ${inc.grade_level})`
                        : `Grade ${inc.grade_level}`}
                    </div>
                    <div>
                      <strong className="font-extrabold">Incident Description:</strong>{' '}
                      {inc.description}
                    </div>
                    {inc.glc_notes && (
                      <div>
                        <strong className="font-extrabold">GLC Assessment:</strong> {inc.glc_notes}
                      </div>
                    )}
                    {inc.swc_recommendation && (
                      <div className="rounded-xl bg-[var(--up-gold-soft)] border border-[var(--up-gold)] px-4 py-3 text-[var(--up-gold-ink)]">
                        <strong className="font-extrabold">SWC Recommendation:</strong>{' '}
                        {inc.swc_recommendation}
                      </div>
                    )}
                  </div>

                  {inc.status === 'PRINCIPAL_REVIEW' ? (
                    <div className="space-y-3 pt-1">
                      <label
                        htmlFor={`principal-decision-${inc.id}`}
                        className="block text-base font-extrabold text-[var(--ink)]"
                      >
                        Official Principal Decision &amp; Sanction Resolution
                      </label>
                      <textarea
                        id={`principal-decision-${inc.id}`}
                        rows={3}
                        value={decisionMap[inc.id] || ''}
                        onChange={(e) =>
                          setDecisionMap((p) => ({ ...p, [inc.id]: e.target.value }))
                        }
                        placeholder="Enter official Principal decision, sanction, or restorative resolution..."
                        className="w-full min-h-[96px] px-4 py-3 rounded-2xl border-2 border-[var(--border)] bg-white text-base"
                      />
                      <button
                        type="button"
                        disabled={submittingId === inc.id}
                        onClick={() => void handleDecide(inc.id)}
                        className="duo-btn duo-btn-maroon min-h-[48px] px-6 py-3 text-base"
                      >
                        <Gavel className="w-5 h-5" />
                        <span>
                          {submittingId === inc.id
                            ? 'Recording Decision...'
                            : 'Issue Final Decision & Close Formal Incident'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    inc.principal_decision && (
                      <div className="rounded-2xl bg-[var(--up-green-soft)] border-2 border-[var(--up-green-border)] p-4 text-base text-[var(--up-green)]">
                        <strong className="font-extrabold">Final Principal Decision:</strong>{' '}
                        {inc.principal_decision}
                      </div>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
