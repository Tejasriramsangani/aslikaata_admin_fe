"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useAdminNav } from '../../context/AdminNavContext';
import { formatInrFromPaise } from '../../lib/online-payment-contracts';

type StatementSourceRow = {
  _id: string;
  sourceId: string;
  sourceVersion: number;
  sourceType: string;
  providerId: string;
  environment: string;
  fundingContextId: string;
  maskedAccountRef: string;
  status: string;
};

type ImportBatchRow = {
  _id: string;
  sourceId: string;
  provenance: string;
  verificationStatus: string;
  status: string;
  coverageStatus: string;
  acceptedRowCount: number;
  duplicateRowCount: number;
  openingBalancePaise: number | null;
  closingBalancePaise: number | null;
  importedBy: string;
  createdAt: string;
};

type StatementTxnRow = {
  _id: string;
  sourceId: string;
  classification: string;
  direction: 'DEBIT' | 'CREDIT';
  amountPaise: number;
  currency: string;
  externalTransactionId: string | null;
  providerPayoutRef: string | null;
  reconciliationStatus: string;
  matchConfidence: string | null;
  matchReason: string | null;
  allocatedPaise: number;
  transactionAt: string;
};

type OverviewData = {
  coverage: { totalBatches: number; completeBatches: number; incompleteBatches: number };
  counts: { importedTransactions: number; matchedCount: number; unmatchedCount: number; conflictingCount: number; pendingCorrectionsCount: number };
  totalsPaise: { matchedPaise: number; unmatchedPaise: number; debitTotalPaise: number; creditTotalPaise: number };
  batches: ImportBatchRow[];
};

export function StatementReconciliationScreen() {
  const { admin } = useAdminAuth();
  const { selectedDivisionId } = useAdminNav();
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [sources, setSources] = useState<StatementSourceRow[]>([]);
  const [txns, setTxns] = useState<StatementTxnRow[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [csvContent, setCsvContent] = useState('');
  const [periodFrom, setPeriodFrom] = useState('2026-11-01');
  const [periodTo, setPeriodTo] = useState('2026-11-30');
  const [selectedTxn, setSelectedTxn] = useState<StatementTxnRow | null>(null);
  const [manualTargetId, setManualTargetId] = useState('');
  const [manualTargetType, setManualTargetType] = useState<'PAYOUT_INSTRUCTION' | 'FUNDING_TRANSFER'>('PAYOUT_INSTRUCTION');
  const [manualReason, setManualReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const divQuery = selectedDivisionId !== 'all' ? `divisionId=${encodeURIComponent(selectedDivisionId)}` : '';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const qs = divQuery ? `?${divQuery}` : '';
    const [ovRes, srcRes, txnRes] = await Promise.all([
      adminApiClient.get<OverviewData>(`/admin/reconciliation/overview${qs}`),
      adminApiClient.get<StatementSourceRow[]>('/admin/reconciliation/sources'),
      adminApiClient.get<StatementTxnRow[]>(`/admin/reconciliation/transactions${qs}`),
    ]);
    if (ovRes.success && ovRes.data) setOverview(ovRes.data);
    if (srcRes.success && Array.isArray(srcRes.data)) {
      setSources(srcRes.data);
      if (!selectedSourceId && srcRes.data[0]) setSelectedSourceId(srcRes.data[0].sourceId);
    }
    if (txnRes.success && Array.isArray(txnRes.data)) setTxns(txnRes.data);
    if (!ovRes.success || !txnRes.success) setError(ovRes.error || txnRes.error || 'Could not load reconciliation data.');
    setLoading(false);
  }, [divQuery, selectedSourceId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSourceId || !csvContent.trim()) {
      setError('Select a configured statement source and paste/upload canonical CSV content.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post('/admin/reconciliation/imports/csv', {
      sourceId: selectedSourceId,
      csvContent,
      requestedPeriodFrom: periodFrom,
      requestedPeriodTo: periodTo,
    });
    if (res.success) {
      setNotice('Statement CSV imported as UNVERIFIED_UPLOAD. Independent verification is required before authoritative reconciliation.');
      setCsvContent('');
      await load();
    } else {
      setError(res.error || 'Statement import failed.');
    }
    setBusy(false);
  };

  const handleRunReconciliation = async () => {
    const src = sources.find((s) => s.sourceId === selectedSourceId);
    if (!src) {
      setError('Select a statement source first.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post('/admin/reconciliation/runs', {
      sourceId: src.sourceId,
      fundingContextId: src.fundingContextId,
      divisionId: selectedDivisionId !== 'all' ? selectedDivisionId : undefined,
      periodFrom,
      periodTo,
    });
    if (res.success) {
      setNotice('Reconciliation run completed.');
      await load();
    } else {
      setError(res.error || 'Reconciliation run failed.');
    }
    setBusy(false);
  };

  const handleProposeMatch = async () => {
    if (!selectedTxn || !manualTargetId.trim() || manualReason.trim().length < 10) {
      setError('Enter internal target ID and a reason (min 10 chars).');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post('/admin/reconciliation/matches/propose', {
      statementTransactionId: selectedTxn._id,
      internalTargetType: manualTargetType,
      internalTargetId: manualTargetId.trim(),
      divisionId: selectedDivisionId !== 'all' ? selectedDivisionId : 'GLOBAL',
      allocatedPaise: selectedTxn.amountPaise - selectedTxn.allocatedPaise,
      evidenceReference: selectedTxn.externalTransactionId || selectedTxn._id,
      reason: manualReason.trim(),
    });
    if (res.success) {
      setNotice('Manual match proposal submitted for independent checker approval.');
      setManualTargetId('');
      setManualReason('');
      await load();
    } else {
      setError(res.error || 'Manual match proposal failed.');
    }
    setBusy(false);
  };

  const handleExportCsv = async () => {
    const qs = divQuery ? `?${divQuery}` : '';
    const res = await adminApiClient.get<string>(`/admin/reconciliation/export/csv${qs}`);
    if (res.success && typeof res.data === 'string') {
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reconciliation-${periodFrom}-to-${periodTo}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      setError(res.error || 'Export failed.');
    }
  };

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1B5E3A]">Bank & Provider Statement Reconciliation</h2>
          <p className="text-sm text-slate-600">
            Provider-independent statement ingestion, deterministic matching, and maker-checker manual allocation. Uploaded CSVs are unverified until checked.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void handleExportCsv()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">
            Export CSV
          </button>
          <button type="button" onClick={() => void handleRunReconciliation()} disabled={busy || !selectedSourceId} className="rounded-lg bg-[#1B5E3A] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
            Run Reconciliation
          </button>
          <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border px-3 py-2 text-xs">
            Refresh
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      {overview && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border bg-slate-50 p-3">
            <span className="text-slate-500">Statement Coverage</span>
            <p className="mt-1 text-base font-bold">
              {overview.coverage.completeBatches}/{overview.coverage.totalBatches} complete
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
            <span className="text-[#1B5E3A]">Matched ({overview.counts.matchedCount})</span>
            <p className="mt-1 text-base font-bold text-[#1B5E3A]">{formatInrFromPaise(overview.totalsPaise.matchedPaise)}</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
            <span className="text-amber-900">Unmatched / Review ({overview.counts.unmatchedCount})</span>
            <p className="mt-1 text-base font-bold text-amber-900">{formatInrFromPaise(overview.totalsPaise.unmatchedPaise)}</p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
            <span className="text-rose-900">Conflicts / Corrections</span>
            <p className="mt-1 text-base font-bold text-rose-900">
              {overview.counts.conflictingCount} conflicts · {overview.counts.pendingCorrectionsCount} pending
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleImportCsv} className="space-y-3 rounded-lg border bg-slate-50 p-4">
        <h3 className="text-sm font-bold text-slate-800">Canonical Statement CSV Import (Uploaded = UNVERIFIED_UPLOAD)</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <select aria-label="Statement source" value={selectedSourceId} onChange={(e) => setSelectedSourceId(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm">
            <option value="">Select statement source…</option>
            {sources.map((s) => (
              <option key={`${s.sourceId}:${s.sourceVersion}`} value={s.sourceId}>
                {s.sourceId} ({s.providerId} · {s.environment} · {s.maskedAccountRef})
              </option>
            ))}
          </select>
          <input type="date" aria-label="Period from" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm" />
          <input type="date" aria-label="Period to" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm" />
        </div>
        <textarea
          aria-label="Canonical CSV content"
          rows={3}
          value={csvContent}
          onChange={(e) => setCsvContent(e.target.value)}
          placeholder="externalTransactionId,transactionAt,direction,amount,currency,classification,providerPayoutRef"
          className="w-full rounded border bg-white p-2 font-mono text-xs"
        />
        <button type="submit" disabled={busy || !selectedSourceId} className="rounded-lg bg-[#FFC615] px-4 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-40">
          Import Statement CSV
        </button>
      </form>

      {overview?.batches?.length ? (
        <div className="rounded-lg border bg-white p-3">
          <h3 className="mb-2 text-xs font-bold uppercase text-slate-500">Recent Import Batches</h3>
          <div className="space-y-1.5 text-xs">
            {overview.batches.slice(0, 5).map((b) => (
              <div key={b._id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-1.5 last:border-b-0">
                <span>
                  <strong>{b.sourceId}</strong> · {b.provenance} · {b.verificationStatus} · Coverage: {b.coverageStatus} · Rows: {b.acceptedRowCount} (dup: {b.duplicateRowCount})
                </span>
                {b.verificationStatus === 'UNVERIFIED' && b.importedBy !== admin?.userId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const reason = window.prompt('Independent verification reason (min 10 chars):');
                      if (!reason) return;
                      await adminApiClient.post(`/admin/reconciliation/imports/${b._id}/verify`, { approved: true, reason });
                      await load();
                    }}
                    className="rounded border border-[#1B5E3A] px-2 py-0.5 font-semibold text-[#1B5E3A]"
                  >
                    Verify Batch
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-xs">
          <thead>
            <tr className="border-b uppercase text-slate-500">
              <th className="p-2">Date</th>
              <th className="p-2">Classification</th>
              <th className="p-2">Dir</th>
              <th className="p-2">Amount</th>
              <th className="p-2">External Ref</th>
              <th className="p-2">Status</th>
              <th className="p-2">Confidence</th>
              <th className="p-2">Action</th>
            </tr>
          </thead>
          <tbody>
            {txns.map((t) => (
              <tr key={t._id} className="border-b hover:bg-slate-50">
                <td className="p-2">{new Date(t.transactionAt).toLocaleDateString('en-IN')}</td>
                <td className="p-2 font-medium">{t.classification}</td>
                <td className="p-2">{t.direction}</td>
                <td className="p-2 font-semibold">{formatInrFromPaise(t.amountPaise)}</td>
                <td className="p-2 font-mono">{t.externalTransactionId || t.providerPayoutRef || '—'}</td>
                <td className="p-2 font-semibold">{t.reconciliationStatus}</td>
                <td className="p-2">{t.matchConfidence || '—'}</td>
                <td className="p-2">
                  <button type="button" onClick={() => setSelectedTxn(t)} className="rounded border px-2 py-0.5 font-semibold">
                    Review
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && txns.length === 0 && <p className="p-4 text-sm text-slate-500">No normalized statement transactions imported yet.</p>}
      </div>

      {selectedTxn && (
        <div className="space-y-3 rounded-xl border border-[#1B5E3A]/30 bg-emerald-50/30 p-4 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1B5E3A]">Manual Match Proposal — {selectedTxn.externalTransactionId || selectedTxn._id}</h3>
            <button type="button" onClick={() => setSelectedTxn(null)} className="rounded border px-2 py-0.5">Close</button>
          </div>
          <p>
            Amount: <strong>{formatInrFromPaise(selectedTxn.amountPaise)}</strong> · Allocated: <strong>{formatInrFromPaise(selectedTxn.allocatedPaise)}</strong> · Reason: {selectedTxn.matchReason || 'Pending review'}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <select aria-label="Target type" value={manualTargetType} onChange={(e) => setManualTargetType(e.target.value as 'PAYOUT_INSTRUCTION' | 'FUNDING_TRANSFER')} className="rounded border bg-white px-2 py-1.5">
              <option value="PAYOUT_INSTRUCTION">PAYOUT_INSTRUCTION</option>
              <option value="FUNDING_TRANSFER">FUNDING_TRANSFER</option>
            </select>
            <input aria-label="Internal target ID" value={manualTargetId} onChange={(e) => setManualTargetId(e.target.value)} placeholder="Internal instruction or posting ID" className="rounded border bg-white px-2 py-1.5" />
            <input aria-label="Manual match reason" value={manualReason} onChange={(e) => setManualReason(e.target.value)} placeholder="Reason (min 10 chars)" className="rounded border bg-white px-2 py-1.5" />
          </div>
          <button type="button" disabled={busy} onClick={() => void handleProposeMatch()} className="rounded bg-[#1B5E3A] px-3 py-1.5 font-semibold text-white">
            Propose Manual Match (Maker)
          </button>
        </div>
      )}
    </section>
  );
}
