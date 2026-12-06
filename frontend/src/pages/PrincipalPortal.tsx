import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Gavel, Lock, ShieldCheck } from 'lucide-react';
import type { FormalIncident, ModuleKey } from '../types';
import { api } from '../services/api';
import { ReportsPanel } from '../components/ReportsPanel';

interface PrincipalPortalProps {
  activeModule?: ModuleKey;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type Tab = 'OVERVIEW' | 'INCIDENTS' | 'REPORTS';

export function PrincipalPortal({ onSuccess, onError }: PrincipalPortalProps) {
  const [tab, setTab] = useState<Tab>('OVERVIEW');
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
  const [gradeBreakdown, setGradeBreakdown] = useState<Array<{ grade_level: number; section_name: string; risk_level: string; count: number }>>([]);
  const [incidents, setIncidents] = useState<FormalIncident[]>([]);
  const [decisionMap, setDecisionMap] = useState<Record<number, string>>({});
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadTab = useCallback(async (active: Tab) => {
    try {
      if (active === 'OVERVIEW') {
        const res = await api.principal.getDashboard();
        setSummary(res.summary);
        setGradeBreakdown(res.grade_breakdown || []);
      } else if (active === 'INCIDENTS') {
        const res = await api.principal.getIncidents();
        setIncidents(res.incidents || []);
      }
    } catch (err) {
      onErrorRef.current(err instanceof Error ? err.message : 'Failed loading Principal oversight data.');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTab(tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadTab]);

  const handleDecide = async (id: number) => {
    const decision = decisionMap[id]?.trim();
    if (!decision) {
      onError('Enter the formal institutional sanction / resolution decision.');
      return;
    }
    try {
      await api.principal.decideIncident(id, {
        principal_decision: decision,
        parent_contacted: true,
      });
      onSuccess('Formal Major Incident decision recorded and resolved.');
      await loadTab('INCIDENTS');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed recording decision.');
    }
  };

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-slide">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-200/80 bg-gradient-to-r from-white via-amber-50/50 to-slate-50 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-slate-900">Office of the Principal — Institutional Oversight</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              <Lock className="w-3 h-3" /> Aggregate Only (Option A RBAC)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Zero student clinical PII on dashboards/reports · Major Formal Incident Final Sanction Docket
          </p>
        </div>

        <nav className="flex flex-wrap gap-2">
          {[
            { id: 'OVERVIEW' as Tab, label: 'Aggregate KPIs', icon: ShieldCheck },
            { id: 'INCIDENTS' as Tab, label: `Major Sanctions Docket (${summary?.incidents_awaiting_decision ?? 0})`, icon: Gavel },
            { id: 'REPORTS' as Tab, label: 'Aggregate Reports', icon: BarChart3 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  tab === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {tab === 'OVERVIEW' && summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">Enrolled Active Students</div>
              <div className="text-2xl font-bold tabular-nums text-slate-900 mt-1">{summary.active_students}</div>
              <div className="text-[11px] text-emerald-700 mt-1">Consent Given: {summary.consents_given} · Pending: {summary.consents_pending}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">30-Day Logged Absences</div>
              <div className="text-2xl font-bold tabular-nums text-slate-900 mt-1">{summary.absences_last_30_days}</div>
              <div className="text-[11px] text-slate-500 mt-1">School-wide attendance volume</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">Informal Concerns Volume</div>
              <div className="text-2xl font-bold tabular-nums text-slate-900 mt-1">{summary.open_concerns + summary.resolved_concerns}</div>
              <div className="text-[11px] text-slate-500 mt-1">Open: {summary.open_concerns} · Resolved: {summary.resolved_concerns}</div>
            </div>
            <div className="bg-rose-50 rounded-xl border border-rose-200 p-4">
              <div className="text-[11px] font-bold text-rose-800 uppercase">Awaiting Principal Action</div>
              <div className="text-2xl font-bold tabular-nums text-rose-900 mt-1">{summary.incidents_awaiting_decision}</div>
              <div className="text-[11px] text-rose-700 mt-1">
                Major: {summary.incidents_major_total} · Minor: {summary.incidents_minor_total} · SLA Overdue: {summary.incidents_sla_overdue}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Aggregate Grade &amp; Section Wellness Distribution (No Student PII)</h2>
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 text-left">Grade Level</th>
                  <th className="py-2 text-left">Section</th>
                  <th className="py-2 text-left">Risk Tier</th>
                  <th className="py-2 text-right">Headcount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gradeBreakdown.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 font-semibold text-slate-900">Grade {r.grade_level}</td>
                    <td className="py-2">{r.section_name}</td>
                    <td className="py-2 font-semibold">{r.risk_level}</td>
                    <td className="py-2 text-right font-bold tabular-nums">{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'INCIDENTS' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Major Formal Incident Decision Workbench (PMP Sec. 5.10)</h2>
            <p className="text-xs text-slate-500">
              Subject student identification is presented solely on escalated Major formal incidents requiring Principal resolution.
            </p>
          </div>

          {incidents.length === 0 ? (
            <p className="text-xs text-slate-400">No Major formal incidents in the Principal review queue.</p>
          ) : (
            <div className="space-y-4">
              {incidents.map((inc) => (
                <div key={inc.id} className="rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{inc.reference_code}</span>
                      <span className="font-bold text-sm text-slate-900">{inc.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        {inc.status}
                      </span>
                    </div>
                    <span className={`font-semibold tabular-nums ${inc.is_overdue ? 'text-rose-600' : 'text-slate-600'}`}>
                      {inc.working_days_remaining} working days SLA remaining
                    </span>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                    <div>
                      <strong>Subject Student:</strong>{' '}
                      {inc.student
                        ? `${inc.student.first_name} ${inc.student.last_name} (${inc.student.student_profile?.student_id_number || ''} · Grade ${inc.grade_level})`
                        : `Grade ${inc.grade_level}`}
                    </div>
                    <div><strong>Incident Description:</strong> {inc.description}</div>
                    {inc.glc_notes && <div><strong>GLC Assessment:</strong> {inc.glc_notes}</div>}
                    {inc.swc_recommendation && (
                      <div className="text-indigo-900"><strong>SWC Recommendation:</strong> {inc.swc_recommendation}</div>
                    )}
                  </div>

                  {inc.status === 'PRINCIPAL_REVIEW' ? (
                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={2}
                        value={decisionMap[inc.id] || ''}
                        onChange={(e) => setDecisionMap((p) => ({ ...p, [inc.id]: e.target.value }))}
                        placeholder="Enter official Principal decision, sanction, or restorative resolution..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => void handleDecide(inc.id)}
                        className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                      >
                        Issue Final Decision &amp; Close Formal Incident
                      </button>
                    </div>
                  ) : (
                    inc.principal_decision && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 text-emerald-900">
                        <strong>Final Principal Decision:</strong> {inc.principal_decision}
                      </div>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'REPORTS' && <ReportsPanel onError={onError} />}
    </div>
  );
}
