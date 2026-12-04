'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient } from '../../lib/api-client';
import { AppVersionSettingsPanel } from '../../components/settings/AppVersionSettingsPanel';

interface Slot { _id: string; displayLabel: string; startTime: string; endTime: string; maxPickups: number; isActive?: boolean; isArchived?: boolean; revision: number }
export default function SchedulingPage() {
  const { admin } = useAdminAuth();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editCap, setEditCap] = useState('10');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [days, setDays] = useState<number[] | null>(null);
  const load = useCallback(async () => {
    const response = await adminApiClient.get<Slot[]>('/admin/catalog/slots');
    if (response.success) setSlots(response.data); else setError(response.error || 'Unable to load slots.');
    const workingDays = await adminApiClient.get<{ days: number[] }>('/admin/scheduling/working-days');
    if (workingDays.success) setDays(workingDays.data.days); else setError(workingDays.error || 'Unable to load working days.');
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.post('/admin/catalog/slots', { startTime: start, endTime: end, displayLabel: `${start} - ${end}`, maxPickups: Number(capacity) });
    if (result.success) { setNotice('Pickup slot created.'); setStart(''); setEnd(''); await load(); } else setError(result.error || 'Unable to create slot.');
    setBusy(false);
  };
  const saveEdit = async (id: string) => {
    setBusy(true); setError(''); setNotice('');
    const slot = slots?.find((item) => item._id === id);
    const result = await adminApiClient.patch(`/admin/catalog/slots/${id}`, { startTime: editStart, endTime: editEnd, maxPickups: Number(editCap), expectedRevision: slot?.revision });
    if (result.success) { setEditingId(null); setNotice('Pickup slot updated.'); await load(); } else setError(result.error || 'Unable to update slot.');
    setBusy(false);
  };
  const toggleActive = async (slot: Slot) => {
    setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.patch(`/admin/catalog/slots/${slot._id}`, { isActive: slot.isActive === false, expectedRevision: slot.revision });
    if (result.success) { setNotice(slot.isActive === false ? 'Slot activated.' : 'Slot deactivated.'); await load(); } else setError(result.error || 'Unable to update slot.');
    setBusy(false);
  };
  const archiveSlot = async (slot: Slot) => {
    if (!window.confirm(`Archive time slot "${slot.displayLabel}"? Existing bookings will remain preserved.`)) return;
    setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.patch(`/admin/catalog/slots/${slot._id}`, { isActive: false, isArchived: true, expectedRevision: slot.revision });
    if (result.success) { setNotice('Slot archived. Existing booked schedules are preserved.'); await load(); } else setError(result.error || 'Unable to archive slot.');
    setBusy(false);
  };
  const restoreSlot = async (slot: Slot) => {
    setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.patch(`/admin/catalog/slots/${slot._id}`, { isArchived: false, isActive: false, expectedRevision: slot.revision });
    if (result.success) { setNotice('Slot restored as inactive.'); await load(); } else setError(result.error || 'Unable to restore slot.');
    setBusy(false);
  };
  const deleteSlot = async (slot: Slot) => {
    if (!window.confirm(`Permanently delete “${slot.displayLabel}” if it has no booked pickups? Referenced slots will be archived.`)) return;
    setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.delete<{ archived?: boolean; deleted?: boolean }>(`/admin/catalog/slots/${slot._id}`);
    if (result.success) { setNotice(result.data.archived ? 'Slot is referenced and was archived.' : 'Unused slot permanently deleted.'); await load(); }
    else setError(result.error || 'Unable to delete slot.');
    setBusy(false);
  };
  const visibleSlots = (slots || []).filter((s) => {
    if (filter === 'ARCHIVED') return s.isArchived === true;
    if (filter === 'INACTIVE') return s.isActive === false && s.isArchived !== true;
    if (filter === 'ACTIVE') return s.isActive !== false && s.isArchived !== true;
    return true;
  });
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
    <div className="flex flex-wrap gap-2">
      {(['ACTIVE', 'INACTIVE', 'ARCHIVED', 'ALL'] as const).map((tab) => (
        <button key={tab} type="button" onClick={() => setFilter(tab)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === tab ? 'bg-primary text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
          {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : tab === 'INACTIVE' ? 'Inactive' : 'Archived'}
        </button>
      ))}
    </div>
    <div className="panel overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="whitespace-nowrap px-3 py-2.5">Slot</th><th className="whitespace-nowrap px-3 py-2.5">Start</th><th className="whitespace-nowrap px-3 py-2.5">End</th><th className="whitespace-nowrap px-3 py-2.5">Capacity</th><th className="whitespace-nowrap px-3 py-2.5">Status</th>{admin?.role === 'SUPER_ADMIN' && <th className="whitespace-nowrap px-3 py-2.5">Actions</th>}</tr></thead><tbody>{visibleSlots.map((slot) => <tr key={slot._id} data-time-slot-id={slot._id} className="border-t border-slate-100"><td className="whitespace-nowrap px-3 py-2.5 font-medium">{slot.displayLabel}</td><td className="whitespace-nowrap px-3 py-2.5">{editingId === slot._id ? <input className={field} type="time" value={editStart} onChange={(e) => setEditStart(e.target.value)} /> : slot.startTime}</td><td className="whitespace-nowrap px-3 py-2.5">{editingId === slot._id ? <input className={field} type="time" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} /> : slot.endTime}</td><td className="whitespace-nowrap px-3 py-2.5">{editingId === slot._id ? <input className={field} type="number" min="1" max="10000" value={editCap} onChange={(e) => setEditCap(e.target.value)} /> : slot.maxPickups}</td><td className="whitespace-nowrap px-3 py-2.5">{slot.isArchived ? 'Archived' : slot.isActive === false ? 'Inactive' : 'Active'}</td>{admin?.role === 'SUPER_ADMIN' && <td className="whitespace-nowrap px-3 py-2.5 space-x-2">{editingId === slot._id ? (<><button type="button" disabled={busy} onClick={() => void saveEdit(slot._id)} className="text-primary font-semibold">Save</button><button type="button" onClick={() => setEditingId(null)} className="text-slate-500">Cancel</button></>) : (<><button type="button" disabled={busy} onClick={() => { setEditingId(slot._id); setEditStart(slot.startTime); setEditEnd(slot.endTime); setEditCap(String(slot.maxPickups)); }} className="text-primary font-semibold">Edit</button>{!slot.isArchived && <button type="button" disabled={busy} onClick={() => void toggleActive(slot)} className="text-amber-700 font-semibold">{slot.isActive === false ? 'Activate' : 'Deactivate'}</button>}{slot.isArchived ? <button type="button" disabled={busy} onClick={() => void restoreSlot(slot)} className="text-primary font-semibold">Restore</button> : <button type="button" disabled={busy} onClick={() => void archiveSlot(slot)} className="text-red-600 font-semibold">Archive</button>}<button type="button" disabled={busy} onClick={() => void deleteSlot(slot)} className="text-slate-600 font-semibold">Delete</button></>)}</td>}</tr>)}</tbody></table>{!slots && !error && <p className="p-4 text-sm">Loading slots…</p>}{slots && visibleSlots.length === 0 && <p className="p-4 text-sm">No slots in this view.</p>}</div>
    {admin?.role === 'SUPER_ADMIN' && <form onSubmit={(event) => void submit(event)} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"><label className="grid gap-1 text-sm">Start<input className={field} type="time" required value={start} onChange={(event) => setStart(event.target.value)} /></label><label className="grid gap-1 text-sm">End<input className={field} type="time" required value={end} onChange={(event) => setEnd(event.target.value)} /></label><label className="grid gap-1 text-sm">Capacity<input className={field} type="number" min="1" max="10000" required value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label><button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">{busy ? 'Saving…' : 'Add slot'}</button></form>}
    <p className="text-sm text-slate-500">Time labels use the saved slot boundaries and existing bookings keep their original schedule snapshots.</p>
    {admin?.role === 'SUPER_ADMIN' && <AppVersionSettingsPanel />}
  </div></AdminAppShell>;
}
