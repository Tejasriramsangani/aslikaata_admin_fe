'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { StatusBadge } from '../../components/ui';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient } from '../../lib/api-client';

interface Area { _id: string; name: string; code: string; pincodes: string[]; isActive: boolean; boundary?: { coordinates: number[][][] } }

export default function ServiceAreasPage() {
  const { admin } = useAdminAuth();
  const canEdit = admin?.role === 'SUPER_ADMIN' || admin?.role === 'DISPATCHER';
  const [areas, setAreas] = useState<Area[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState<Area | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [pincodes, setPincodes] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    const response = await adminApiClient.get<Area[]>('/admin/divisions');
    if (response.success) setAreas(response.data); else setError(response.error || 'Unable to load service areas.');
    setLoading(false);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const edit = (area?: Area) => { setEditing(area || null); setName(area?.name || ''); setCode(area?.code || ''); setPincodes(area?.pincodes.join(', ') || ''); setError(''); setNotice(''); setFormOpen(true); };
  const save = async () => {
    const pins = pincodes.split(/[\s,]+/).filter(Boolean);
    if (!name.trim() || !code.trim() || pins.some((pin) => !/^\d{6}$/.test(pin))) { setError('Enter a name, code, and valid six-digit pincodes.'); return; }
    setBusy(true); setError('');
    const body = { name: name.trim(), code: code.trim(), pincodes: pins };
    const result = editing ? await adminApiClient.put(`/admin/divisions/${editing._id}`, body) : await adminApiClient.post('/admin/divisions', body);
    if (!result.success) setError(result.error || 'Unable to save service area.');
    else { setFormOpen(false); setNotice('Service area saved.'); await load(); }
    setBusy(false);
  };
  const toggle = async (area: Area) => {
    if (!window.confirm(`${area.isActive ? 'Deactivate' : 'Activate'} ${area.name}? This changes serviceability for this area.`)) return;
    setBusy(true); setError(''); setNotice('');
    const result = await adminApiClient.put(`/admin/divisions/${area._id}`, { isActive: !area.isActive });
    if (!result.success) setError(result.error || 'Unable to update service area.');
    else { setNotice('Service area status updated.'); await load(); }
    setBusy(false);
  };
  const visible = areas.filter((area) => (status === 'all' || (status === 'active') === area.isActive) && `${area.name} ${area.code} ${area.pincodes.join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  const field = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm';
  return <AdminAppShell><div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Service Areas</h1><p className="text-sm text-slate-500">Manage division coverage and serviceability.</p></div>{canEdit && <button className="rounded-lg bg-primary px-4 py-2 text-white" type="button" onClick={() => edit()}>Add area</button>}</div>
    <div className="flex flex-wrap gap-3"><input aria-label="Search service areas" className={field + ' max-w-md'} placeholder="Search name, code or pincode" value={query} onChange={(e) => setQuery(e.target.value)} /><select aria-label="Filter area status" className={field + ' max-w-40'} value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    <div className="panel overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Area','Code','Coverage','Status',''].map((v, i) => <th className="whitespace-nowrap px-3 py-2.5" key={i}>{v}</th>)}</tr></thead><tbody>{visible.map((area) => <tr className="border-t border-slate-100" key={area._id}><td className="whitespace-nowrap px-3 py-2.5">{area.name}</td><td className="whitespace-nowrap px-3 py-2.5">{area.code}</td><td className="whitespace-nowrap px-3 py-2.5">{area.pincodes.join(', ') || 'No pincodes'}{area.boundary && ' · Polygon configured'}</td><td className="whitespace-nowrap px-3 py-2.5"><StatusBadge status={area.isActive ? 'ACTIVE' : 'INACTIVE'}>{area.isActive ? 'Active' : 'Inactive'}</StatusBadge></td><td className="whitespace-nowrap px-3 py-2.5">{canEdit && <div className="flex gap-3"><button className="text-primary underline" onClick={() => edit(area)}>Edit</button><button disabled={busy} className="text-primary underline disabled:opacity-50" onClick={() => void toggle(area)}>{area.isActive ? 'Deactivate' : 'Activate'}</button></div>}</td></tr>)}</tbody></table>{!loading && !visible.length && <p className="p-6 text-center text-sm text-slate-500">No service areas found.</p>}{loading && <p className="p-6 text-sm text-slate-500">Loading service areas…</p>}</div>
    {formOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><section role="dialog" aria-modal="true" aria-label="Service area" className="w-full max-w-lg space-y-4 rounded-xl bg-white p-6"><h2 className="text-xl font-bold">{editing ? 'Edit service area' : 'Add service area'}</h2><label className="block text-sm">Name<input className={field} value={name} onChange={(e) => setName(e.target.value)} /></label><label className="block text-sm">Code<input className={field} value={code} onChange={(e) => setCode(e.target.value)} /></label><label className="block text-sm">Pincodes<textarea className={field} value={pincodes} onChange={(e) => setPincodes(e.target.value)} placeholder="Comma-separated six-digit pincodes" /></label><p className="text-xs text-slate-500">Existing polygon boundaries are preserved when editing pincodes.</p><div className="flex gap-3"><button disabled={busy} onClick={() => void save()} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button><button disabled={busy} onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2">Cancel</button></div></section></div>}
  </div></AdminAppShell>;
}
