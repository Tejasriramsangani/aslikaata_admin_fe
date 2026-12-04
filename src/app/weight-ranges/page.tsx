'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';

interface Range {
  _id: string;
  name: string;
  displayLabel: string;
  minGrams: number;
  maxGrams: number;
  isOpenEnded?: boolean;
  isActive: boolean;
  isArchived?: boolean;
  revision: number;
}

interface ConflictReport {
  applicableScope: string;
  boundarySemantics: string;
  activeRangeCount: number;
  conflicts: Array<{ first: { id: string; label: string; minGrams: number; maxGrams: number }; second: { id: string; label: string; minGrams: number; maxGrams: number } }>;
  remediationPlan: string[];
}

const kg = (grams: number) => Number((grams / 1000).toFixed(1));

export default function WeightRangesPage() {
  const { admin } = useAdminAuth();
  const [ranges, setRanges] = useState<Range[] | null>(null);
  const [conflicts, setConflicts] = useState<ConflictReport | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editMinKg, setEditMinKg] = useState('');
  const [editMaxKg, setEditMaxKg] = useState('');
  const [editOpenEnded, setEditOpenEnded] = useState(false);
  const [label, setLabel] = useState('');
  const [minKg, setMinKg] = useState('');
  const [maxKg, setMaxKg] = useState('');
  const [openEnded, setOpenEnded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [result, report] = await Promise.all([
      adminApiClient.get<Range[]>('/admin/catalog/weight-ranges'),
      adminApiClient.get<ConflictReport>('/admin/catalog/weight-ranges/conflicts'),
    ]);
    if (result.success) setRanges(result.data);
    else setError(result.error || 'Unable to load weight ranges.');
    if (report.success) setConflicts(report.data);
    else setError(report.error || 'Unable to load the read-only overlap report.');
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const finishMutation = async (success: boolean, successMessage: string, failureMessage: string) => {
    if (success) {
      setMessage(successMessage);
      setError('');
      await load();
    } else setError(failureMessage);
    setBusy(false);
  };

  const createRange = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    const minGrams = Math.round(Number(minKg) * 1000);
    const maxGrams = openEnded ? Number.MAX_SAFE_INTEGER : Math.round(Number(maxKg) * 1000);
    const result = await adminApiClient.post('/admin/catalog/weight-ranges', {
      name: label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 32) || 'CUSTOM',
      displayLabel: label.trim(), minGrams, maxGrams, isOpenEnded: openEnded,
    });
    await finishMutation(result.success, 'Weight range created.', result.error || 'Unable to create weight range.');
    if (result.success) { setLabel(''); setMinKg(''); setMaxKg(''); setOpenEnded(false); }
  };

  const saveEdit = async (range: Range) => {
    setBusy(true); setError(''); setMessage('');
    const minGrams = Math.round(Number(editMinKg) * 1000);
    const maxGrams = editOpenEnded ? Number.MAX_SAFE_INTEGER : Math.round(Number(editMaxKg) * 1000);
    const result = await adminApiClient.patch(`/admin/catalog/weight-ranges/${range._id}`, {
      displayLabel: editLabel.trim(), minGrams, maxGrams, isOpenEnded: editOpenEnded, expectedRevision: range.revision,
    });
    await finishMutation(result.success, 'Weight range updated.', result.error || 'Unable to update weight range.');
    if (result.success) setEditingId(null);
  };

  const toggleActive = async (range: Range) => {
    setBusy(true); setError(''); setMessage('');
    const result = await adminApiClient.patch(`/admin/catalog/weight-ranges/${range._id}`, {
      isActive: !range.isActive, expectedRevision: range.revision,
    });
    await finishMutation(result.success, range.isActive ? 'Weight range deactivated.' : 'Weight range activated.', result.error || 'Unable to change weight range status.');
  };

  const archiveRange = async (range: Range) => {
    if (!window.confirm(`Archive “${range.displayLabel}”? Existing pickup snapshots will be preserved.`)) return;
    setBusy(true); setError(''); setMessage('');
    const result = await adminApiClient.patch(`/admin/catalog/weight-ranges/${range._id}`, {
      isArchived: true, expectedRevision: range.revision,
    });
    await finishMutation(result.success, 'Weight range archived.', result.error || 'Unable to archive weight range.');
  };

  const restoreRange = async (range: Range) => {
    setBusy(true); setError(''); setMessage('');
    const result = await adminApiClient.patch(`/admin/catalog/weight-ranges/${range._id}`, {
      isArchived: false, expectedRevision: range.revision,
    });
    await finishMutation(result.success, 'Weight range restored as inactive.', result.error || 'Unable to restore weight range.');
  };

  const deleteRange = async (range: Range) => {
    if (!window.confirm(`Permanently delete “${range.displayLabel}” if no pickup references it? Referenced ranges will be archived.`)) return;
    setBusy(true); setError(''); setMessage('');
    const result = await adminApiClient.delete<{ archived?: boolean; deleted?: boolean }>(`/admin/catalog/weight-ranges/${range._id}`);
    const text = result.success
      ? result.data.archived ? 'Range is referenced by pickup history and was archived.' : 'Unused weight range permanently deleted.'
      : result.error || 'Unable to delete weight range.';
    await finishMutation(result.success, text, text);
  };

  const isSuperAdmin = admin?.role === 'SUPER_ADMIN';
  return <AdminAppShell>
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Estimated Weight Ranges</h1>
        <p className="text-sm text-slate-500">Active ranges are published directly to new customer bookings.</p>
      </header>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}

      {conflicts && <section className="rounded-xl border border-slate-200 bg-white p-4" aria-labelledby="weight-conflicts-title">
        <h2 id="weight-conflicts-title" className="font-semibold">Read-only configuration check</h2>
        <p className="mt-1 text-xs text-slate-600">{conflicts.activeRangeCount} active ranges · {conflicts.applicableScope} scope. {conflicts.boundarySemantics}</p>
        {conflicts.conflicts.length > 0 ? <ul className="mt-3 space-y-2 text-sm text-red-800">
          {conflicts.conflicts.map((pair) => <li key={`${pair.first.id}:${pair.second.id}`}>
            {pair.first.label} ({kg(pair.first.minGrams)}–{kg(pair.first.maxGrams)} kg) overlaps {pair.second.label} ({kg(pair.second.minGrams)}–{kg(pair.second.maxGrams)} kg).
          </li>)}
        </ul> : <p className="mt-2 text-sm text-emerald-800">No active overlaps found.</p>}
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-slate-600">{conflicts.remediationPlan.map((step) => <li key={step}>{step}</li>)}</ol>
      </section>}

      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr>{['Range', 'Minimum', 'Maximum', 'Status', ...(isSuperAdmin ? ['Actions'] : [])].map((title) => <th key={title} className="whitespace-nowrap px-3 py-2.5">{title}</th>)}</tr></thead>
          <tbody>{ranges?.map((range) => <tr key={range._id} data-weight-range-id={range._id} className="border-t border-slate-100">
            <td className="whitespace-nowrap px-3 py-2.5">{editingId === range._id
              ? <input aria-label="Display label" className="rounded border border-slate-200 px-2 py-1" value={editLabel} onChange={(event) => setEditLabel(event.target.value)} />
              : range.displayLabel}</td>
            <td className="whitespace-nowrap px-3 py-2.5">{editingId === range._id
              ? <input aria-label="Minimum weight in kilograms" className="w-24 rounded border border-slate-200 px-2 py-1" type="number" step="0.1" min="0" value={editMinKg} onChange={(event) => setEditMinKg(event.target.value)} />
              : `${kg(range.minGrams)} kg`}</td>
            <td className="whitespace-nowrap px-3 py-2.5">{editingId === range._id ? <span className="flex items-center gap-2">
              <input aria-label="Maximum weight in kilograms" className="w-24 rounded border border-slate-200 px-2 py-1" type="number" step="0.1" min="0.1" disabled={editOpenEnded} value={editMaxKg} onChange={(event) => setEditMaxKg(event.target.value)} />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={editOpenEnded} onChange={(event) => setEditOpenEnded(event.target.checked)} />Open-ended</label>
            </span> : (range.isOpenEnded || range.maxGrams === Number.MAX_SAFE_INTEGER ? 'Open-ended' : `${kg(range.maxGrams)} kg`)}</td>
            <td className="whitespace-nowrap px-3 py-2.5">{range.isArchived ? 'Archived' : range.isActive ? 'Active' : 'Inactive'}</td>
            {isSuperAdmin && <td className="whitespace-nowrap px-3 py-2.5">
              {editingId === range._id ? <div className="space-x-2">
                <button type="button" disabled={busy} onClick={() => void saveEdit(range)} className="font-semibold text-primary">Save</button>
                <button type="button" disabled={busy} onClick={() => setEditingId(null)} className="text-slate-500">Cancel</button>
              </div> : <div className="flex gap-3">
                <button type="button" disabled={busy} onClick={() => { setEditingId(range._id); setEditLabel(range.displayLabel); setEditMinKg(String(kg(range.minGrams))); const open = range.isOpenEnded === true || range.maxGrams === Number.MAX_SAFE_INTEGER; setEditOpenEnded(open); setEditMaxKg(open ? '' : String(kg(range.maxGrams))); }} className="font-semibold text-primary">Edit</button>
                {!range.isArchived && <button type="button" disabled={busy} onClick={() => void toggleActive(range)} className="font-semibold text-amber-700">{range.isActive ? 'Deactivate' : 'Activate'}</button>}
                {range.isArchived ? <button type="button" disabled={busy} onClick={() => void restoreRange(range)} className="font-semibold text-primary">Restore</button> : <button type="button" disabled={busy} onClick={() => void archiveRange(range)} className="font-semibold text-red-700">Archive</button>}
                <button type="button" disabled={busy} onClick={() => void deleteRange(range)} className="font-semibold text-slate-600">Delete</button>
              </div>}
            </td>}
          </tr>)}</tbody>
        </table>
        {!ranges && !error && <p className="p-4 text-sm text-slate-500">Loading ranges…</p>}
        {ranges?.length === 0 && <p className="p-4 text-sm text-slate-500">No weight ranges are configured.</p>}
      </div>

      {isSuperAdmin && <form onSubmit={(event) => void createRange(event)} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="grid gap-1 text-sm">Display label<input className="rounded-lg border border-slate-200 px-3 py-2" required placeholder="e.g. 1–5 kg" value={label} onChange={(event) => setLabel(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Minimum (kg)<input className="w-28 rounded-lg border border-slate-200 px-3 py-2" type="number" step="0.1" min="0" required value={minKg} onChange={(event) => setMinKg(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Maximum (kg)<input className="w-28 rounded-lg border border-slate-200 px-3 py-2" type="number" step="0.1" min="0.1" disabled={openEnded} required={!openEnded} value={maxKg} onChange={(event) => setMaxKg(event.target.value)} /></label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={openEnded} onChange={(event) => setOpenEnded(event.target.checked)} />Open-ended</label>
        <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">{busy ? 'Saving…' : 'Add weight range'}</button>
      </form>}
    </div>
  </AdminAppShell>;
}
