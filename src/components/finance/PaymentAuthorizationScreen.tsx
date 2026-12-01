"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminNav } from '../../context/AdminNavContext';

type Authorization = { id: string; pickupId: string; customerId: string; employeeProfileId: string; divisionId: string;
  purpose: string; method: string; status: string; amountPaise: number; maskedDestination: string | null;
  reservationId: string | null; departurePermitted: boolean; invalidationReason: string | null;
  instruction: null | { id: string; state: string; dispatchEligible: boolean; amountPaise: number } };
type History = { id: string; pickupId: string; action: string; reason: string; createdAt?: string };
type Response = { enabled: boolean; items: Authorization[]; history: History[] };

export function PaymentAuthorizationScreen() {
  const { selectedDivisionId } = useAdminNav();
  const [data, setData] = useState<Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    const query = selectedDivisionId === 'all' ? '' : `?divisionId=${encodeURIComponent(selectedDivisionId)}`;
    const response = await adminApiClient.get<Response>(`/admin/payment-authorizations${query}`);
    if (response.success && response.data) { setData(response.data); setError(''); }
    else setError(response.error || 'Could not load transaction authorizations.');
    setLoading(false);
  }, [selectedDivisionId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
    <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Payment authorizations</h2>
      <p className="text-sm text-slate-600">Customer authorization, company fund commitment and actual payment are separate states.</p></div>
      <button className="rounded-lg border px-3 py-2 text-sm" disabled={loading} onClick={() => void load()}>Refresh</button></div>
    {loading && <p role="status" className="text-sm text-slate-500">Loading…</p>}
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {data && !data.enabled && <p className="rounded-lg bg-amber-50 p-3 text-sm">Transaction authorization is disabled.</p>}
    {data?.enabled && <><div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr className="border-b text-slate-500">
      <th className="p-2">Pickup</th><th className="p-2">Purpose</th><th className="p-2">Amount</th><th className="p-2">Destination</th>
      <th className="p-2">Authorization</th><th className="p-2">Fund reservation</th><th className="p-2">Instruction</th><th className="p-2">Payment</th>
    </tr></thead><tbody>{data.items.map(row => <tr key={row.id} className="border-b align-top">
      <td className="p-2"><a className="text-emerald-800 underline" href={`/pickups?pickupId=${encodeURIComponent(row.pickupId)}`}>{row.pickupId}</a><span className="block text-xs text-slate-500">{row.divisionId}</span></td>
      <td className="p-2">{row.method === 'CASH' ? 'Cash receipt' : 'Online payout'}</td>
      <td className="p-2">₹{(row.amountPaise / 100).toFixed(2)}</td><td className="p-2">{row.maskedDestination || 'Cash'}</td>
      <td className="p-2">{row.status}{row.invalidationReason && <span className="block text-xs text-rose-700">{row.invalidationReason}</span>}</td>
      <td className="p-2">{row.reservationId ? row.status === 'COMMITTED' ? 'Committed; not utilized' : 'Reserved; not utilized' : 'Not applicable'}</td>
      <td className="p-2">{row.instruction ? `${row.instruction.state} · ${row.instruction.id}` : 'None'}</td>
      <td className="p-2">{row.method === 'CASH' && row.status === 'COMMITTED' ? 'Customer acknowledged cash' : 'Not confirmed by provider'}</td>
    </tr>)}</tbody></table>{data.items.length === 0 && <p className="p-4 text-sm text-slate-500">No transaction authorizations in this location.</p>}</div>
      <div><h3 className="font-semibold">Recent authorization activity</h3><div className="max-h-56 overflow-y-auto text-xs">
        {data.history.map(event => <p key={event.id} className="border-b py-2">{event.createdAt ? new Date(event.createdAt).toLocaleString('en-IN') : 'Recorded'} · {event.action} · {event.pickupId} · {event.reason}</p>)}
        {data.history.length === 0 && <p className="py-2 text-slate-500">No activity.</p>}
      </div></div></>}
  </section>;
}
