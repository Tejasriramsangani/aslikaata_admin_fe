'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient } from '../../lib/api-client';
import { AppVersionSettingsPanel } from '../../components/settings/AppVersionSettingsPanel';

interface Slot { _id: string; displayLabel: string; startTime: string; endTime: string; maxPickups: number }
export default function SchedulingPage() {
  const { admin } = useAdminAuth();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [days, setDays] = useState<number[] | null>(null);
  const load = useCallback(async () => {
    const response = await adminApiClient.get<Slot[]>('/catalog/slots');
    if (response.success) setSlots(response.data); else setError(response.error || 'Unable to load slots.');
    const workingDays = await adminApiClient.get<{ days: number[] }>('/admin/scheduling/working-days');
    if (workingDays.success) setDays(workingDays.data.days); else setError(workingDays.error || 'Unable to load working days.');
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.post('/admin/catalog/slots', { startTime: start, endTime: end, displayLabel: `${start} – ${end}`, maxPickups: Number(capacity) });
    if (result.success) { setNotice('Pickup slot created.'); setStart(''); setEnd(''); await load(); } else setError(result.error || 'Unable to create slot.');
    setBusy(false);
  };
  const field = 'rounded-lg border border-slate-200 bg-white px-3 py-2';
  const saveDays = async () => {
    if (!days?.length) { setError('Select at least one working day.'); return; }
    setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.put<{ days: number[] }>('/admin/scheduling/working-days', { days });
    if (result.success) { setDays(result.data.days); setNotice('Working days saved.'); } else setError(result.error || 'Unable to save working days.');
    setBusy(false);
  };
  return <AdminAppShell><div className="space-y-5"><div><h1 className="text-2xl font-bold">Pickup Scheduling</h1><p className="text-sm text-slate-500">Configured pickup slots and capacity.</p></div><Link href="/calendar" className="inline-block font-semibold text-primary underline">Open holidays and route calendar</Link>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}{notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-semibold">Working days</h2><div className="flex flex-wrap gap-3">{['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map((day, index) => <label key={day} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!days || busy || (admin?.role !== 'SUPER_ADMIN' && admin?.role !== 'DISPATCHER')} checked={days?.includes(index + 1) ?? false} onChange={(event) => setDays((current) => event.target.checked ? [...(current || []), index + 1] : (current || []).filter((value) => value !== index + 1))} />{day}</label>)}</div>{(admin?.role === 'SUPER_ADMIN' || admin?.role === 'DISPATCHER') && <button type="button" disabled={!days || busy} onClick={() => void saveDays()} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">Save working days</button>}</section>
    <div className="panel overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="whitespace-nowrap px-3 py-2.5">Slot</th><th className="whitespace-nowrap px-3 py-2.5">Start</th><th className="whitespace-nowrap px-3 py-2.5">End</th><th className="whitespace-nowrap px-3 py-2.5">Capacity</th></tr></thead><tbody>{slots?.map((slot) => <tr key={slot._id} className="border-t border-slate-100"><td className="whitespace-nowrap px-3 py-2.5">{slot.displayLabel}</td><td className="whitespace-nowrap px-3 py-2.5">{slot.startTime}</td><td className="whitespace-nowrap px-3 py-2.5">{slot.endTime}</td><td className="whitespace-nowrap px-3 py-2.5">{slot.maxPickups}</td></tr>)}</tbody></table>{!slots && !error && <p className="p-4 text-sm">Loading slots…</p>}{slots?.length === 0 && <p className="p-4 text-sm">No active slots configured.</p>}</div>
    {admin?.role === 'SUPER_ADMIN' && <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"><label className="grid gap-1 text-sm">Start<input className={field} type="time" required value={start} onChange={(event) => setStart(event.target.value)} /></label><label className="grid gap-1 text-sm">End<input className={field} type="time" required value={end} onChange={(event) => setEnd(event.target.value)} /></label><label className="grid gap-1 text-sm">Capacity<input className={field} type="number" min="1" max="10000" required value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label><button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">{busy ? 'Saving…' : 'Add slot'}</button></form>}
    <p className="text-sm text-slate-500">Slot creation requires a transaction-capable database. Booking capacity is subject to the existing booking implementation and has not yet been verified for concurrent requests.</p>
    {admin?.role === 'SUPER_ADMIN' && <AppVersionSettingsPanel />}
  </div></AdminAppShell>;
}
