"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useAdminNav } from '../../context/AdminNavContext';

type Policy = { _id: string; key: string; employeeProfileId?: string | null; dailyLimitPaise: number; perPickupLimitPaise: number; provisionalAmountPaise: number; active: boolean; suspended: boolean; revision: number; effectiveAt: string };
type Reservation = { _id: string; pickupId: string; employeeProfileId: string; state: string; reservedPaise: number; finalAmountPaise?: number | null; updatedAt?: string };
type Approval = { _id: string; pickupId: string; employeeProfileId: string; finalAmountPaise: number; requestedAdditionalPaise: number; expiresAt: string; state: string };
type Event = { _id: string; action: string; actorRole: string; reason: string; createdAt: string; pickupId?: string };
type Exposure = { reservedPaise: number; committedPaise: number; utilizedTodayPaise: number; totalPaise: number };
type Overview = { enabled: boolean; message?: string; companyPolicy: Policy | null; employeePolicies: Policy[]; reservations: Reservation[]; pendingApprovals: Approval[]; history: Event[]; exposure: Exposure; companyExposure: Exposure | null; companyAvailablePaise: number | null };

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
const reasonRequired = (reason: string) => reason.trim().length >= 10;

export function EmployeeFundAuthorizationScreen() {
  const { admin } = useAdminAuth();
  const { selectedDivisionId } = useAdminNav();
  const canManage = admin?.role === 'SUPER_ADMIN';
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<'COMPANY' | 'EMPLOYEE'>('EMPLOYEE');
  const [employeeId, setEmployeeId] = useState('');
  const [filterDraft, setFilterDraft] = useState('');
  const [filterEmployeeId, setFilterEmployeeId] = useState('');
  const [dailyRupees, setDailyRupees] = useState('');
  const [pickupRupees, setPickupRupees] = useState('');
  const [provisionalRupees, setProvisionalRupees] = useState('0');
  const [active, setActive] = useState(true);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedDivisionId !== 'all') params.set('divisionId', selectedDivisionId);
    if (filterEmployeeId) params.set('employeeProfileId', filterEmployeeId);
    const query = params.size ? `?${params}` : '';
    const result = await adminApiClient.get<Overview>(`/admin/fund-authorization${query}`);
    if (result.success && result.data) { setData(result.data); setError(''); }
    else setError(result.error || 'Could not load online authorization.');
    setLoading(false);
  }, [selectedDivisionId, filterEmployeeId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const act = async (endpoint: string, body: Record<string, unknown>, success: string) => {
    setBusy(true); setError(''); setMessage('');
    const result = await adminApiClient.post(endpoint, body);
    if (result.success) { setMessage(success); await load(); }
    else setError(result.error || 'The action could not be saved.');
    setBusy(false);
  };

  const toPaise = (value: string) => {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 && Number.isSafeInteger(Math.round(number * 100)) && Math.abs(number * 100 - Math.round(number * 100)) < 0.000001 ? Math.round(number * 100) : null;
  };

  const savePolicy = () => {
    const dailyLimitPaise = toPaise(dailyRupees), perPickupLimitPaise = toPaise(pickupRupees), provisionalAmountPaise = toPaise(provisionalRupees);
    if (!reasonRequired(reason) || !dailyLimitPaise || !perPickupLimitPaise || provisionalAmountPaise === null || (scope === 'EMPLOYEE' && !/^[a-f\d]{24}$/i.test(employeeId))) {
      setError('Enter valid limits, an employee profile ID where required, and a reason of at least 10 characters.'); return;
    }
    void act(scope === 'COMPANY' ? '/admin/fund-authorization/policy/company' : `/admin/fund-authorization/policy/employee/${employeeId}`,
      { dailyLimitPaise, perPickupLimitPaise, provisionalAmountPaise, active, effectiveAt: new Date().toISOString(), reason }, 'Authorization policy saved.');
  };

  return <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold text-slate-900">Employee online authorization</h2><p className="text-sm text-slate-600">Internal spending limits and pickup reservations. These figures are not bank balances or confirmed payments.</p></div><button className="rounded-lg border px-3 py-2 text-sm" onClick={() => void load()} disabled={loading || busy}>Refresh</button></div>
    {loading && <p role="status" className="text-sm text-slate-600">Loading authorization records…</p>}
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
    {data && !data.enabled && <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">{data.message || 'Online authorization is disabled.'}</p>}
    <div className="flex flex-wrap items-center gap-2"><label className="text-sm text-slate-600" htmlFor="fund-employee-filter">Employee profile</label><input id="fund-employee-filter" className="rounded border p-2 text-sm" placeholder="Filter by employee ID" value={filterDraft} onChange={e => setFilterDraft(e.target.value)} /><button className="rounded border px-3 py-2 text-sm" onClick={() => { if (filterDraft && !/^[a-f\d]{24}$/i.test(filterDraft)) { setError('Enter a valid employee profile ID.'); return; } setError(''); setFilterEmployeeId(filterDraft); }}>Apply filter</button><button className="text-sm text-emerald-800 underline" onClick={() => { setFilterDraft(''); setFilterEmployeeId(''); }}>Clear</button><span className="text-xs text-slate-500">Uses the selected Service Location above.</span></div>
    {data && <>
      {canManage && data.companyPolicy && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm"><strong>Company policy</strong> · Daily {rupees(data.companyPolicy.dailyLimitPaise)} · Per pickup {rupees(data.companyPolicy.perPickupLimitPaise)} · {data.companyPolicy.active ? 'Active' : 'Inactive'} · Revision {data.companyPolicy.revision}</div>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
        ['Reserved', data.exposure.reservedPaise], ['Committed', data.exposure.committedPaise], ['Utilized today', data.exposure.utilizedTodayPaise], ['Company available', data.companyAvailablePaise],
      ].map(([label, value]) => <div key={label} className="rounded-lg border p-3"><p className="text-xs text-slate-500">{label}</p><strong className="text-lg text-emerald-900">{typeof value === 'number' ? rupees(value) : '—'}</strong></div>)}</div>
      {canManage && <div className="space-y-3 rounded-lg border p-4"><h3 className="font-semibold">Configure policy</h3><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><select aria-label="Policy scope" value={scope} onChange={e => setScope(e.target.value as 'COMPANY' | 'EMPLOYEE')} className="rounded border p-2"><option value="EMPLOYEE">Employee</option><option value="COMPANY">Company</option></select>{scope === 'EMPLOYEE' && <input aria-label="Employee profile ID" placeholder="Employee profile ID" value={employeeId} onChange={e => setEmployeeId(e.target.value)} className="rounded border p-2" />}<input aria-label="Daily limit in rupees" placeholder="Daily limit ₹" inputMode="decimal" value={dailyRupees} onChange={e => setDailyRupees(e.target.value)} className="rounded border p-2" /><input aria-label="Per-pickup limit in rupees" placeholder="Per-pickup limit ₹" inputMode="decimal" value={pickupRupees} onChange={e => setPickupRupees(e.target.value)} className="rounded border p-2" /><input aria-label="Provisional amount in rupees" placeholder="Provisional amount ₹" inputMode="decimal" value={provisionalRupees} onChange={e => setProvisionalRupees(e.target.value)} className="rounded border p-2" /></div><label className="flex gap-2 text-sm"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} />Active</label><input aria-label="Policy change reason" placeholder="Reason (at least 10 characters)" value={reason} onChange={e => setReason(e.target.value)} className="w-full rounded border p-2" /><button disabled={busy} onClick={savePolicy} className="rounded bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save policy</button></div>}
      <div><h3 className="mb-2 font-semibold">Employee policies</h3><div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="p-2">Employee profile</th><th className="p-2">Daily</th><th className="p-2">Per pickup</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead><tbody>{data.employeePolicies.map(policy => <tr key={policy._id} className="border-b"><td className="p-2">{policy.employeeProfileId || policy.key}</td><td className="p-2">{rupees(policy.dailyLimitPaise)}</td><td className="p-2">{rupees(policy.perPickupLimitPaise)}</td><td className="p-2">{policy.suspended ? 'Suspended' : policy.active ? 'Active' : 'Inactive'}</td><td className="p-2">{canManage && <button disabled={busy} className="text-emerald-800 underline" onClick={() => { const reason = window.prompt(`Reason to ${policy.suspended ? 'restore' : 'suspend'} authorization (at least 10 characters):`); if (reason && reasonRequired(reason) && policy.employeeProfileId) void act(`/admin/fund-authorization/employee/${policy.employeeProfileId}/suspension`, { suspended: !policy.suspended, reason }, 'Employee authorization updated.'); }}> {policy.suspended ? 'Restore' : 'Suspend'}</button>}</td></tr>)}</tbody></table>{data.employeePolicies.length === 0 && <p className="p-3 text-sm text-slate-500">No employee policies in this location.</p>}</div></div>
      <div><h3 className="mb-2 font-semibold">Pending approvals</h3><div className="space-y-2">{data.pendingApprovals.map(item => <div key={item._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"><div>Pickup {item.pickupId} · Employee {item.employeeProfileId}<br />Final {rupees(item.finalAmountPaise)} · Additional {rupees(item.requestedAdditionalPaise)} · Expires {new Date(item.expiresAt).toLocaleString('en-IN')}</div>{canManage && <div className="flex gap-2">{[true, false].map(approved => <button key={String(approved)} disabled={busy} className="rounded border px-3 py-1" onClick={() => { const reason = window.prompt(`Reason to ${approved ? 'approve' : 'reject'} (at least 10 characters):`); if (reason && reasonRequired(reason)) void act(`/admin/fund-authorization/approvals/${item._id}/decision`, { approved, reason }, 'Approval decision saved.'); }}>{approved ? 'Approve' : 'Reject'}</button>)}</div>}</div>)}{data.pendingApprovals.length === 0 && <p className="text-sm text-slate-500">No pending approvals.</p>}</div></div>
      <div><h3 className="mb-2 font-semibold">Pickup reservations</h3><div className="max-h-72 overflow-auto text-sm">{data.reservations.map(item => <div key={item._id} className="flex flex-wrap justify-between gap-2 border-b py-2"><span>Pickup {item.pickupId} · {item.state}</span><span>{rupees(item.reservedPaise)}{item.finalAmountPaise != null && ` · Final ${rupees(item.finalAmountPaise)}`}</span></div>)}{data.reservations.length === 0 && <p className="text-slate-500">No reservations.</p>}</div></div>
      <div><h3 className="mb-2 font-semibold">Authorization history</h3><div className="max-h-64 overflow-auto text-sm">{data.history.map(item => <div key={item._id} className="border-b py-2">{new Date(item.createdAt).toLocaleString('en-IN')} · {item.action} · {item.actorRole} · {item.reason}</div>)}{data.history.length === 0 && <p className="text-slate-500">No events.</p>}</div></div>
    </>}
  </section>;
}
