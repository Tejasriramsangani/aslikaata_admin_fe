"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useAdminNav } from '../../context/AdminNavContext';
import { formatInrFromPaise } from '../../lib/online-payment-contracts';

type SecurityPolicyRow = {
  _id: string;
  policyKey: string;
  policyVersion: number;
  scopeType: string;
  scopeKey: string;
  environment: string;
  status: string;
  maxSinglePayoutPaise: number;
  maxEmployeeDailyCommittedPaise: number;
  maxDivisionExposurePaise: number;
  maxCompanyExposurePaise: number;
  maxUnknownExposurePaise: number;
  proposedBy: string;
  approvedBy: string | null;
  reason: string;
};

type RiskDecisionRow = {
  _id: string;
  entityType: string;
  entityId: string;
  divisionId: string;
  decision: string;
  investigationStatus?: string;
  assignedInvestigatorId?: string | null;
  reasonCodes: string[];
  allowedActions?: string[];
  createdAt: string;
};

type SuspensionRow = {
  _id: string;
  scopeType: string;
  scopeKey: string;
  active: boolean;
  reason: string;
  suspendedBy: string;
  suspendedAt: string;
  resumedBy?: string | null;
  resumedAt?: string | null;
};

type AlertRow = {
  _id: string;
  category: string;
  severity: string;
  status: string;
  occurrenceCount: number;
  safeSummary: string;
  lastOccurredAt: string;
};

type ReadinessData = {
  productionActivationPermitted: boolean;
  blockers: string[];
};

type MetricsData = {
  totalInstructions: number;
  unknownOutcomeCount: number;
  openFinancialExceptions: number;
  riskHoldDecisions: number;
  openSecurityAlerts: number;
  reconciliationDiscrepancyCount?: number;
  recoveryBacklogCount?: number;
  deadLetteredCommunicationCount?: number;
  productionPayoutExecutionEnabled: boolean;
};

export function FinancialSecurityScreen() {
  const { admin } = useAdminAuth();
  const { selectedDivisionId } = useAdminNav();
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [policies, setPolicies] = useState<SecurityPolicyRow[]>([]);
  const [risks, setRisks] = useState<RiskDecisionRow[]>([]);
  const [suspensions, setSuspensions] = useState<SuspensionRow[]>([]);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Proposal form state (no fabricated defaults activated automatically)
  const [policyKey, setPolicyKey] = useState('COMPANY_DEFAULT');
  const [scopeType, setScopeType] = useState('COMPANY');
  const [scopeKey, setScopeKey] = useState('COMPANY');
  const [singleLimitPaise, setSingleLimitPaise] = useState('500000');
  const [companyLimitPaise, setCompanyLimitPaise] = useState('2500000');
  const [proposalReason, setProposalReason] = useState('');

  // Emergency suspension form state
  const [suspScopeType, setSuspScopeType] = useState('COMPANY');
  const [suspScopeKey, setSuspScopeKey] = useState('COMPANY');
  const [suspReason, setSuspReason] = useState('');

  // Risk filter state
  const [riskFilter, setRiskFilter] = useState('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const qs = selectedDivisionId !== 'all' ? `?divisionId=${encodeURIComponent(selectedDivisionId)}` : '';
    const [rRes, mRes, pRes, rkRes, sRes, aRes] = await Promise.all([
      adminApiClient.get<ReadinessData>('/admin/financial-security/readiness'),
      adminApiClient.get<MetricsData>(`/admin/financial-security/metrics${qs}`),
      adminApiClient.get<SecurityPolicyRow[]>('/admin/financial-security/policies'),
      adminApiClient.get<RiskDecisionRow[]>(`/admin/financial-security/risk-decisions${qs}`),
      adminApiClient.get<SuspensionRow[]>('/admin/payout-instructions/suspensions'),
      adminApiClient.get<AlertRow[]>(`/admin/financial-security/alerts${qs}`),
    ]);
    if (rRes.success && rRes.data) setReadiness(rRes.data);
    if (mRes.success && mRes.data) setMetrics(mRes.data);
    if (pRes.success && Array.isArray(pRes.data)) setPolicies(pRes.data);
    if (rkRes.success && Array.isArray(rkRes.data)) setRisks(rkRes.data);
    if (sRes.success && Array.isArray(sRes.data)) setSuspensions(sRes.data);
    if (aRes.success && Array.isArray(aRes.data)) setAlerts(aRes.data);
    if (!mRes.success && !pRes.success) setError(mRes.error || pRes.error || 'Could not load security controls.');
    setLoading(false);
  }, [selectedDivisionId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const proposePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (proposalReason.trim().length < 10) {
      setError('Policy proposal reason (min 10 chars) is required.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const single = Number(singleLimitPaise);
    const company = Number(companyLimitPaise);
    const res = await adminApiClient.post('/admin/financial-security/policies/propose', {
      policyKey,
      scopeType,
      scopeKey,
      environment: 'SANDBOX',
      maxSinglePayoutPaise: single,
      maxEmployeeDailyCommittedPaise: single * 2,
      maxDivisionExposurePaise: company,
      maxCompanyExposurePaise: company,
      maxUnknownExposurePaise: Math.min(single, company),
      reason: proposalReason.trim(),
    });
    if (res.success) {
      setNotice('Sandbox security policy proposal submitted for independent Super Admin approval.');
      setProposalReason('');
      await load();
    } else {
      setError(res.error || 'Could not propose security policy.');
    }
    setBusy(false);
  };

  const actPolicy = async (policyId: string, action: 'approve' | 'reject' | 'suspend' | 'revoke') => {
    let reason: string | undefined;
    if (action !== 'approve') {
      const promptVal = window.prompt(`Reason to ${action} security policy (min 10 chars):`);
      if (!promptVal) return;
      reason = promptVal;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post(`/admin/financial-security/policies/${policyId}/${action}`, reason ? { reason } : {});
    if (res.success) {
      setNotice(`Policy action "${action}" completed (Production activation remains fail-closed).`);
      await load();
    } else {
      setError(res.error || `Policy ${action} failed.`);
    }
    setBusy(false);
  };

  const actRisk = async (decisionId: string, action: 'ASSIGN' | 'ESCALATE' | 'RELEASE' | 'REJECT') => {
    setBusy(true);
    setError('');
    setNotice('');
    let res;
    if (action === 'ASSIGN') {
      const investigatorId = window.prompt('Investigator user ID:', admin?.userId || '');
      if (!investigatorId) { setBusy(false); return; }
      res = await adminApiClient.post(`/admin/financial-security/risk-decisions/${decisionId}/assign`, { investigatorId });
    } else if (action === 'RELEASE') {
      const notes = window.prompt('Independent release findings (min 10 chars):');
      const evidenceReference = window.prompt('Supporting evidence reference:');
      if (!notes || !evidenceReference) { setBusy(false); return; }
      res = await adminApiClient.post(`/admin/financial-security/risk-decisions/${decisionId}/release`, { notes, evidenceReference });
    } else {
      const notes = window.prompt(`Notes for ${action.toLowerCase()} (min 10 chars):`);
      if (!notes) { setBusy(false); return; }
      res = await adminApiClient.post(`/admin/financial-security/risk-decisions/${decisionId}/${action.toLowerCase()}`, { notes });
    }
    if (res.success) {
      setNotice(`Risk action ${action} recorded cleanly.`);
      await load();
    } else {
      setError(res.error || `Risk action ${action} failed.`);
    }
    setBusy(false);
  };

  const activateSuspension = async (e: React.FormEvent) => {
    e.preventDefault();
    if (suspReason.trim().length < 10) {
      setError('Emergency suspension reason (min 10 chars) is required.');
      return;
    }
    if (!window.confirm(`Confirm emergency suspension for ${suspScopeType}:${suspScopeKey}?`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post('/admin/payout-instructions/suspensions', {
      scopeType: suspScopeType,
      scopeKey: suspScopeKey.trim(),
      reason: suspReason.trim(),
    });
    if (res.success) {
      setNotice(`Emergency suspension activated for ${suspScopeType}:${suspScopeKey}.`);
      setSuspReason('');
      await load();
    } else {
      setError(res.error || 'Could not activate suspension.');
    }
    setBusy(false);
  };

  const resumeSuspension = async (row: SuspensionRow) => {
    const reason = window.prompt(`Independent resolution notes to lift suspension ${row.scopeType}:${row.scopeKey} (min 10 chars):`);
    if (!reason || !window.confirm(`Lift suspension ${row.scopeType}:${row.scopeKey}? Historical payouts will NOT auto-replay.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post('/admin/payout-instructions/suspensions/resume', {
      scopeType: row.scopeType,
      scopeKey: row.scopeKey,
      reason,
    });
    if (res.success) {
      setNotice(`Suspension ${row.scopeType}:${row.scopeKey} lifted cleanly.`);
      await load();
    } else {
      setError(res.error || 'Could not lift suspension.');
    }
    setBusy(false);
  };

  const filteredRisks = riskFilter === 'ALL' ? risks : risks.filter((r) => r.decision === riskFilter);

  return (
    <section className="space-y-6 rounded-xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1B5E3A]">Financial Security, Risk Holds & Production Safeguards</h2>
          <p className="text-sm text-slate-600">
            Maker-checker security policies, atomic exposure limits, risk investigation, emergency suspensions, and fail-closed production blockers.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border px-3 py-2 text-xs font-semibold">
          Refresh
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      {metrics && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
          <div className="rounded-lg border bg-slate-50 p-3">
            <span className="text-slate-500">Instructions</span>
            <p className="mt-1 text-base font-bold">{metrics.totalInstructions}</p>
          </div>
          <div className="rounded-lg border bg-amber-50 p-3">
            <span className="text-amber-900">Unknown Outcomes</span>
            <p className="mt-1 text-base font-bold text-amber-900">{metrics.unknownOutcomeCount}</p>
          </div>
          <div className="rounded-lg border bg-rose-50 p-3">
            <span className="text-rose-900">Open Exceptions</span>
            <p className="mt-1 text-base font-bold text-rose-900">{metrics.openFinancialExceptions}</p>
          </div>
          <div className="rounded-lg border bg-orange-50 p-3">
            <span className="text-orange-900">Risk Holds</span>
            <p className="mt-1 text-base font-bold text-orange-900">{metrics.riskHoldDecisions}</p>
          </div>
          <div className="rounded-lg border bg-slate-50 p-3">
            <span className="text-slate-500">Recon Discrepancies</span>
            <p className="mt-1 text-base font-bold">{metrics.reconciliationDiscrepancyCount ?? 0}</p>
          </div>
          <div className="rounded-lg border bg-slate-50 p-3">
            <span className="text-slate-500">Open Alerts</span>
            <p className="mt-1 text-base font-bold">{metrics.openSecurityAlerts}</p>
          </div>
        </div>
      )}

      {readiness && (
        <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-4 text-xs space-y-2">
          <p className="font-bold text-rose-900">
            Production Activation Status: {readiness.productionActivationPermitted ? 'PERMITTED' : 'BLOCKED (Fail-Closed — Production Disabled)'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {readiness.blockers.map((b) => (
              <span key={b} className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-800 border border-rose-200">
                {b}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Propose Sandbox Security Policy */}
      <form onSubmit={proposePolicy} className="rounded-lg border bg-slate-50 p-3 text-xs space-y-2">
        <h3 className="font-bold text-slate-800">Propose Security Policy (Sandbox Maker-Checker)</h3>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <input value={policyKey} onChange={(e) => setPolicyKey(e.target.value)} placeholder="Policy Key" className="rounded border bg-white p-1.5" />
          <select value={scopeType} onChange={(e) => setScopeType(e.target.value)} className="rounded border bg-white p-1.5">
            {['COMPANY', 'DIVISION', 'EMPLOYEE', 'PROVIDER', 'FUNDING_CONTEXT', 'METHOD'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <input value={scopeKey} onChange={(e) => setScopeKey(e.target.value)} placeholder="Scope Key" className="rounded border bg-white p-1.5" />
          <input value={singleLimitPaise} onChange={(e) => setSingleLimitPaise(e.target.value)} placeholder="Max Single (paise)" className="rounded border bg-white p-1.5" />
          <input value={companyLimitPaise} onChange={(e) => setCompanyLimitPaise(e.target.value)} placeholder="Max Exposure (paise)" className="rounded border bg-white p-1.5" />
          <button type="submit" disabled={busy} className="rounded bg-[#1B5E3A] px-3 py-1.5 font-semibold text-white disabled:opacity-50">
            Propose Policy
          </button>
        </div>
        <input value={proposalReason} onChange={(e) => setProposalReason(e.target.value)} placeholder="Proposal justification (min 10 chars)" className="w-full rounded border bg-white p-1.5" />
      </form>

      <div className="overflow-x-auto">
        <h3 className="mb-2 text-sm font-bold text-slate-800">Financial Security Policies</h3>
        <table className="min-w-full text-left text-xs">
          <thead>
            <tr className="border-b uppercase text-slate-500">
              <th className="p-2">Policy</th>
              <th className="p-2">Scope</th>
              <th className="p-2">Env</th>
              <th className="p-2">Single Limit</th>
              <th className="p-2">Company Limit</th>
              <th className="p-2">Status</th>
              <th className="p-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((p) => {
              const isMaker = p.proposedBy === admin?.userId;
              return (
                <tr key={p._id} className="border-b">
                  <td className="p-2 font-medium">{p.policyKey} v{p.policyVersion}</td>
                  <td className="p-2">{p.scopeType}:{p.scopeKey}</td>
                  <td className="p-2">{p.environment}</td>
                  <td className="p-2">{formatInrFromPaise(p.maxSinglePayoutPaise)}</td>
                  <td className="p-2">{formatInrFromPaise(p.maxCompanyExposurePaise)}</td>
                  <td className="p-2 font-bold">{p.status}</td>
                  <td className="p-2 space-x-1.5">
                    {p.status === 'PENDING_APPROVAL' && admin?.role === 'SUPER_ADMIN' && (
                      <>
                        <button type="button" disabled={busy || isMaker} onClick={() => void actPolicy(p._id, 'approve')} className="rounded bg-[#1B5E3A] px-2 py-0.5 font-semibold text-white disabled:opacity-40">Approve</button>
                        <button type="button" disabled={busy || isMaker} onClick={() => void actPolicy(p._id, 'reject')} className="rounded border border-amber-600 px-2 py-0.5 font-semibold text-amber-800 disabled:opacity-40">Reject</button>
                      </>
                    )}
                    {p.status === 'ACTIVE' && admin?.role === 'SUPER_ADMIN' && (
                      <>
                        <button type="button" disabled={busy} onClick={() => void actPolicy(p._id, 'suspend')} className="rounded border border-amber-600 px-2 py-0.5 font-semibold text-amber-800">Suspend</button>
                        <button type="button" disabled={busy} onClick={() => void actPolicy(p._id, 'revoke')} className="rounded border border-rose-600 px-2 py-0.5 font-semibold text-rose-700">Revoke</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Emergency Suspension Controls */}
      <div className="rounded-lg border bg-white p-3 text-xs space-y-3">
        <h3 className="font-bold text-slate-800">Emergency Suspension Controls (Super Admin)</h3>
        {admin?.role === 'SUPER_ADMIN' && (
          <form onSubmit={activateSuspension} className="grid gap-2 sm:grid-cols-4">
            <select value={suspScopeType} onChange={(e) => setSuspScopeType(e.target.value)} className="rounded border p-1.5">
              {['COMPANY', 'PROVIDER', 'FUNDING_SOURCE', 'PAYMENT_METHOD', 'SERVICE_LOCATION', 'EMPLOYEE', 'BENEFICIARY', 'NEW_COMMITMENT', 'EXTERNAL_DISPATCH', 'COMMUNICATION_DELIVERY', 'STATEMENT_IMPORT'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <input value={suspScopeKey} onChange={(e) => setSuspScopeKey(e.target.value)} placeholder="Scope Key" className="rounded border p-1.5" />
            <input value={suspReason} onChange={(e) => setSuspReason(e.target.value)} placeholder="Emergency reason (min 10 chars)" className="rounded border p-1.5" />
            <button type="submit" disabled={busy} className="rounded bg-rose-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50">
              Activate Emergency Suspension
            </button>
          </form>
        )}
        {suspensions.length === 0 ? <p className="text-slate-500">No suspension records.</p> : (
          <div className="space-y-1.5">
            {suspensions.slice(0, 10).map((s) => (
              <div key={s._id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                <div>
                  <strong>{s.scopeType}:{s.scopeKey}</strong> · <span className={s.active ? 'text-rose-700 font-bold' : 'text-slate-500'}>{s.active ? 'ACTIVE SUSPENSION' : 'RESUMED'}</span>
                  <p className="text-slate-600">{s.reason} · preserves status enquiry & internal recovery</p>
                </div>
                {s.active && admin?.role === 'SUPER_ADMIN' && (
                  <button type="button" disabled={busy} onClick={() => void resumeSuspension(s)} className="rounded border border-emerald-700 px-2 py-1 font-semibold text-emerald-800">
                    Controlled Resume
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Risk Decisions with Backend allowedActions */}
      <div className="grid gap-4 md:grid-cols-2 text-xs">
        <div className="rounded-lg border bg-white p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800">Risk Decisions & Investigations</h3>
            <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="rounded border p-1">
              {['ALL', 'REVIEW_REQUIRED', 'TEMPORARILY_BLOCKED', 'REJECTED', 'ALLOW_WITH_MONITORING'].map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          {filteredRisks.length === 0 ? <p className="text-slate-500">No matching risk decisions.</p> : (
            <ul className="space-y-2">
              {filteredRisks.slice(0, 10).map((r) => (
                <li key={r._id} className="border-b pb-2 last:border-b-0 space-y-1">
                  <div>
                    <strong>{r.decision}</strong> ({r.investigationStatus || 'OPEN'}) · {r.entityType} {r.entityId}
                    <p className="text-slate-600">{r.reasonCodes.join(', ') || 'CLEAN'}</p>
                  </div>
                  {r.allowedActions && r.allowedActions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {r.allowedActions.map((act) => (
                        <button key={act} type="button" disabled={busy} onClick={() => void actRisk(r._id, act as 'ASSIGN' | 'ESCALATE' | 'RELEASE' | 'REJECT')} className="rounded border px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-50">
                          {act}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg border bg-white p-3">
          <h3 className="mb-2 font-bold text-slate-800">Deduplicated Security Alerts</h3>
          {alerts.length === 0 ? <p className="text-slate-500">No active security alerts.</p> : (
            <ul className="space-y-1.5">
              {alerts.slice(0, 10).map((a) => (
                <li key={a._id} className="border-b pb-1 last:border-b-0">
                  <strong>[{a.severity}] {a.category}</strong> (x{a.occurrenceCount}) · {a.safeSummary}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
