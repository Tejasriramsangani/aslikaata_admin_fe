"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useAdminNav } from '../../context/AdminNavContext';

type Beneficiary = { id: string; method: string; displayName: string; maskedDestination: string; verificationStatus: string;
  approvalStatus: string; active: boolean; blocked: boolean; origin: string; recipientCheck: string; createdAt?: string; updatedAt?: string };
type Item = { pickupId: string | null; divisionId: string | null; customerId: string; customerName: string | null; selectionRevision: number | null;
  selectionApprovalStatus: string | null; amountPaise: number | null; beneficiary: Beneficiary | null };
type History = { id: string; action: string; actorRole: string; pickupId: string | null; createdAt?: string; reason: string };
type Response = { enabled: boolean; items: Item[]; history: History[] };

export function CustomerBeneficiariesScreen() {
  const { admin } = useAdminAuth();
  const { selectedDivisionId } = useAdminNav();
  const [data, setData] = useState<Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const query = selectedDivisionId === 'all' ? '' : `?divisionId=${encodeURIComponent(selectedDivisionId)}`;
    const response = await adminApiClient.get<Response>(`/admin/beneficiaries${query}`);
    if (response.success && response.data) { setData(response.data); setError(''); }
    else setError(response.error || 'Could not load customer payment destinations.');
    setLoading(false);
  }, [selectedDivisionId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const enquireVerification = async (id: string) => {
    setBusy(true); setError(''); setMessage('');
    const response = await adminApiClient.post(`/admin/recipient-safety/beneficiaries/${id}/verification-enquiry`, {});
    if (response.success) { setMessage('Supported verification status enquiry completed.'); await load(); }
    else setError(response.error || 'Verification enquiry failed or unsupported.');
    setBusy(false);
  };

  const reviewSafety = async (id: string, decision: 'REJECT' | 'REQUEST_CUSTOMER_CORRECTION') => {
    const reason = window.prompt('Review reason (min 10 characters):');
    if (!reason || reason.trim().length < 10) { setError('Enter a reason of at least 10 characters.'); return; }
    setBusy(true); setError(''); setMessage('');
    const response = await adminApiClient.post(`/admin/recipient-safety/beneficiaries/${id}/review`, { decision, reason });
    if (response.success) { setMessage(`Beneficiary review recorded (${decision}).`); await load(); }
    else setError(response.error || 'Review action failed.');
    setBusy(false);
  };

  const block = async (id: string) => {
    const reason = window.prompt('Reason for blocking this destination (at least 10 characters):');
    if (!reason) return;
    if (reason.trim().length < 10) { setError('Enter a reason of at least 10 characters.'); return; }
    setBusy(true); setError(''); setMessage('');
    const response = await adminApiClient.post(`/admin/beneficiaries/${id}/block`, { reason });
    if (response.success) { setMessage('Destination blocked for future selection.'); await load(); }
    else setError(response.error || 'Could not block destination.');
    setBusy(false);
  };

  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold text-slate-900">Customer beneficiaries</h2><p className="text-sm text-slate-600">Pickup-linked payment destinations. Saved or customer-approved does not mean provider verified or paid.</p></div><button className="rounded border px-3 py-2 text-sm" disabled={loading || busy} onClick={() => void load()}>Refresh</button></div>
    {loading && <p role="status" className="text-sm text-slate-500">Loading destinations…</p>}
    {error && <p role="alert" className="rounded bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {message && <p role="status" className="rounded bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
    {data && !data.enabled && <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">Saved online payment methods are disabled.</p>}
    {data?.enabled && <><p className="text-xs text-slate-500">Selected Service Location applies. Full bank account numbers and UPI IDs are never shown here.</p>
      <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="p-2">Customer / pickup</th><th className="p-2">Destination</th><th className="p-2">Verification</th><th className="p-2">Approval</th><th className="p-2">Status</th><th className="p-2">Recipient check</th><th className="p-2">Action</th></tr></thead><tbody>{data.items.map((item, index) => <tr key={`${item.pickupId}:${item.selectionRevision}:${index}`} className="border-b"><td className="p-2">{item.customerName || item.customerId}<span className="block text-xs text-slate-500">{item.pickupId || 'No pickup selected'}</span></td><td className="p-2">{item.beneficiary ? <>{item.beneficiary.displayName}<span className="block text-xs text-slate-500">{item.beneficiary.maskedDestination} · {item.beneficiary.method}</span></> : 'Historical destination unavailable'}</td><td className="p-2">{item.beneficiary?.verificationStatus || 'Unknown'}</td><td className="p-2">{item.selectionApprovalStatus || item.beneficiary?.approvalStatus || 'Unknown'}</td><td className="p-2">{item.beneficiary?.blocked ? 'Blocked' : item.beneficiary?.active ? 'Active' : 'Inactive'}</td><td className="p-2">{item.beneficiary?.recipientCheck === 'NOT_EVALUATED' ? 'Not evaluated' : item.beneficiary?.recipientCheck || 'Unknown'}</td><td className="p-2 space-x-2">{item.beneficiary && (admin?.role === 'SUPER_ADMIN' || admin?.role === 'ACCOUNTANT') && <><button disabled={busy} className="text-[#1B5E3A] underline" onClick={() => void enquireVerification(item.beneficiary!.id)}>Enquire</button><button disabled={busy} className="text-amber-800 underline" onClick={() => void reviewSafety(item.beneficiary!.id, 'REQUEST_CUSTOMER_CORRECTION')}>Request Correction</button></>}{admin?.role === 'SUPER_ADMIN' && item.beneficiary && !item.beneficiary.blocked && <button disabled={busy} className="text-rose-700 underline" onClick={() => void block(item.beneficiary!.id)}>Block</button>}</td></tr>)}</tbody></table>{data.items.length === 0 && <p className="p-4 text-sm text-slate-500">No beneficiaries in this location.</p>}</div>
      <div><h3 className="mb-2 font-semibold">Recent beneficiary activity</h3><div className="max-h-64 overflow-y-auto text-xs">{data.history.map(event => <p key={event.id} className="border-b py-2">{event.createdAt ? new Date(event.createdAt).toLocaleString('en-IN') : 'Recorded'} · {event.action} · {event.actorRole} · {event.reason}</p>)}{data.history.length === 0 && <p className="text-slate-500">No activity.</p>}</div></div>
    </>}
  </section>;
}
