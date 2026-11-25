'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';

interface Range { _id: string; name: string; displayLabel: string; minGrams: number; maxGrams: number; isActive: boolean }

export default function WeightRangesPage() {
  const { admin } = useAdminAuth();
  const [ranges, setRanges] = useState<Range[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const result = await adminApiClient.get<Range[]>('/admin/catalog/weight-ranges');
    if (result.success) setRanges(result.data); else setError(result.error || 'Unable to load weight ranges.');
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const migrate = async () => {
    if (!window.confirm('Upgrade the standard legacy catalog to seven ranges? Existing pickup history and the legacy bulk ID will be retained.')) return;
    setBusy(true); setError(''); setMessage('');
    const result = await adminApiClient.post<{ migrated: boolean }>('/admin/catalog/weight-ranges/migrate-seven');
    if (result.success) { setMessage(result.data.migrated ? 'Seven-range migration completed.' : 'Migration was already completed.'); await load(); }
    else setError(result.error || 'Migration was not completed.');
    setBusy(false);
  };
  return <AdminAppShell><div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Estimated Weight Ranges</h1><p className="text-sm text-slate-500">Ranges used by the pickup catalog.</p></div>{admin?.role === 'SUPER_ADMIN' && <button type="button" disabled={busy} onClick={() => void migrate()} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">{busy ? 'Migrating…' : 'Migrate legacy catalog'}</button>}</div>
    <p className="text-sm text-slate-500">The migration only accepts the standard legacy configuration and requires database transaction support. Complete seven-range catalogs are visible to customers.</p>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}{message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
    <div className="panel overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Range','Minimum','Maximum','Status'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5">{label}</th>)}</tr></thead><tbody>{ranges?.map((range) => <tr key={range._id} className="border-t border-slate-100"><td className="whitespace-nowrap px-3 py-2.5">{range.displayLabel}{range.name === 'BULK' && ' (legacy)'}</td><td className="whitespace-nowrap px-3 py-2.5">{range.minGrams / 1000} kg</td><td className="whitespace-nowrap px-3 py-2.5">{range.maxGrams === Number.MAX_SAFE_INTEGER ? 'No practical upper limit' : `${range.maxGrams / 1000} kg`}</td><td className="whitespace-nowrap px-3 py-2.5">{range.isActive ? 'Active' : 'Inactive'}</td></tr>)}</tbody></table>{!ranges && !error && <p className="p-4 text-sm text-slate-500">Loading ranges…</p>}{ranges?.length === 0 && <p className="p-4 text-sm text-slate-500">No weight ranges found.</p>}</div></div></AdminAppShell>;
}
