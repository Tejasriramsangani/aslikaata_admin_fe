'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';

type ApiResult<T> = { success: boolean; data: T; error?: string | null };
type Page<T> = { items: T[]; total: number; page: number; totalPages: number };
type Bin = { _id: string; code: string; name: string; yardId: string; currentKg: number; isActive: boolean };
type Yard = { _id: string; code: string; name: string; isActive: boolean };
type CatalogCategory = { id: string; name: string; products: Array<{ id: string; name: string }> };
type Assignee = { userId: string; employeeCode: string; name: string };
type Baseline = { _id: string; baselineCode: string; effectiveAt: string; reason: string; lineCount: number; totalQuantityKg: number; totalAcquisitionValuePaise: number; ageStatus: string } | null;
type DetailRow = { dimensionName: string; dimensionId?: string; ageBucket?: string; quantityKg?: number; acquisitionValuePaise?: number; estimatedAcquisitionValuePaise?: number; balanceCount?: number; movementType?: string; direction?: string; valuePaise?: number; salesPaise?: number; cogsPaise?: number; marginPaise?: number; count?: number; lineCount?: number };
type DetailPage = { rows: DetailRow[]; total: number; totals: Record<string, number>; page: number; limit: number };
type DetailReport = { groupBy: string; currentStock: DetailPage; movements: DetailPage; confirmedSales: DetailPage; stockAging: DetailPage };
type CountLine = { lineKey: string; productNameSnapshot: string; classification: string; expectedKg: number; countedKg?: number | null; varianceKg?: number | null; varianceValuePaise?: number | null };
type CountSession = { _id: string; sessionCode: string; status: string; binId: string; assignedEmployeeNameSnapshot: string; lines: CountLine[]; expectedTotalKg: number; countedTotalKg?: number | null; varianceKg?: number | null; varianceValuePaise?: number | null; approvalRequired: boolean; rejectionReason?: string | null };
type Report = { current: { closingStockKg: number; acquisitionValuePaise: number; asOf: string }; opening: { stockKg: number | null; status: string; reason: string }; flows: { purchasedInwardKg: number; saleOutwardKg: number; saleReturnsKg: number; adjustmentInKg: number; adjustmentOutKg: number; countVarianceInKg: number; countVarianceOutKg: number; internalTransferKg: number; processingInputKg: number; processingOutputKg: number; processingLossKg: number; processingExpensePaise: number }; finance: { purchases: { purchaseCount: number; purchaseValuePaise: number; outstandingPayablePaise: number; pendingReconciliationPaise: number }; sales: { confirmedSales: number; salesValuePaise: number; outstandingReceivablePaise: number; costOfGoodsSoldPaise: number; grossMarginPaise: number }; purchasePayments: Record<string, { amountPaise: number; count: number }>; salePayments: Record<string, { amountPaise: number; count: number }> }; movementCount: number };
const inputClass = 'min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm';
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const kg = (value: number) => `${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kg`;
const money = (paise: number) => `${String.fromCharCode(0x20b9)}${(Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;

export function YardReconciliationPanel({ divisionId, onChanged }: { divisionId: string; onChanged: () => void }) {
  const [bins, setBins] = useState<Bin[]>([]);
  const [yards, setYards] = useState<Yard[]>([]);
  const [catalog, setCatalog] = useState<CatalogCategory[]>([]);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [sessions, setSessions] = useState<CountSession[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [detailReport, setDetailReport] = useState<DetailReport | null>(null);
  const [baseline, setBaseline] = useState<Baseline>(null);
  const [groupBy, setGroupBy] = useState('product');
  const [detailPage, setDetailPage] = useState(1);
  const [baselineReason, setBaselineReason] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [yardFilter, setYardFilter] = useState('');
  const [binFilter, setBinFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [selectedBinId, setSelectedBinId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const createRetry = useRef<{ fingerprint: string; requestId: string } | null>(null);

  const reload = useCallback(async () => {
    if (divisionId === 'all') return;
    const query = new URLSearchParams({ divisionId });
    const reportQuery = new URLSearchParams(query);
    if (from) reportQuery.set('from', from);
    if (to) reportQuery.set('to', to);
    if (productFilter) reportQuery.set('productId', productFilter);
    if (categoryFilter) reportQuery.set('categoryId', categoryFilter);
    if (yardFilter) reportQuery.set('yardId', yardFilter);
    if (binFilter) reportQuery.set('binId', binFilter);
    if (stageFilter) reportQuery.set('stage', stageFilter);
    reportQuery.set('groupBy', groupBy);
    reportQuery.set('page', String(detailPage));
    reportQuery.set('limit', '25');
    const [binResult, yardResult, catalogResult, employeeResult, sessionResult, reportResult, detailResult, baselineResult] = await Promise.all([
      adminApiClient.get<Bin[]>(`/admin/operations/yard-bins?${query}`),
      adminApiClient.get<Yard[]>(`/admin/operations/yards?${query}`),
      adminApiClient.get<CatalogCategory[]>('/catalog'),
      adminApiClient.get<Assignee[]>(`/admin/operations/yard-count-assignees?${query}`),
      adminApiClient.get<Page<CountSession>>(`/admin/operations/yard-count-sessions?${query}&page=1&limit=25`),
      adminApiClient.get<Report>(`/admin/operations/inventory-movement-report?${reportQuery}`),
      adminApiClient.get<DetailReport>(`/admin/operations/inventory-detail-report?${reportQuery}`),
      adminApiClient.get<Baseline>(`/admin/operations/inventory-opening-baseline?${query}`),
    ]);
    setBins(binResult.success ? binResult.data.filter((bin) => bin.isActive) : []);
    setYards(yardResult.success ? yardResult.data.filter((yard) => yard.isActive) : []);
    setCatalog(catalogResult.success ? catalogResult.data : []);
    setAssignees(employeeResult.success ? employeeResult.data : []);
    setSessions(sessionResult.success ? sessionResult.data.items : []);
    setReport(reportResult.success ? reportResult.data : null);
    setDetailReport(detailResult.success ? detailResult.data : null);
    setBaseline(baselineResult.success ? baselineResult.data : null);
    const failed = [binResult, yardResult, catalogResult, employeeResult, sessionResult, reportResult, detailResult, baselineResult].find((result) => !result.success);
    setError(failed?.error || '');
  }, [divisionId, from, to, groupBy, detailPage, productFilter, categoryFilter, yardFilter, binFilter, stageFilter]);
  useEffect(() => { const task = Promise.resolve().then(() => reload()); void task; }, [reload]);

  const perform = async (action: () => Promise<ApiResult<unknown>>, message: string) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await action();
      if (!result.success) { setError(result.error || 'The inventory action was not saved.'); return; }
      setNotice(message); await reload(); onChanged();
    } catch { setError('The inventory action failed. Check the connection, then retry.'); }
    finally { setBusy(false); }
  };

  const createCount = () => {
    if (!selectedBinId || !assigneeId) { setError('Choose a bin and an approved employee assigned to this Service Location.'); return; }
    const body = { divisionId, binId: selectedBinId, assignedEmployeeUserId: assigneeId };
    const fingerprint = JSON.stringify(body);
    if (!createRetry.current || createRetry.current.fingerprint !== fingerprint) createRetry.current = { fingerprint, requestId: crypto.randomUUID() };
    void perform(() => adminApiClient.post('/admin/operations/yard-count-sessions', { ...body, requestId: createRetry.current!.requestId }), 'Count session assigned. No stock changed yet.').then(() => { createRetry.current = null; });
  };

  const submitCount = (session: CountSession) => {
    const submitted = session.lines.map((line) => ({ lineKey: line.lineKey, countedKg: Number(counts[`${session._id}:${line.lineKey}`]), note: notes[`${session._id}:${line.lineKey}`] || undefined }));
    if (submitted.some((line) => !Number.isFinite(line.countedKg) || line.countedKg < 0)) { setError('Enter a non-negative physical count for every line.'); return; }
    void perform(() => adminApiClient.patch(`/admin/operations/yard-count-sessions/${session._id}/submit`, { divisionId, counts: submitted, notes: notes[session._id] || undefined }), 'Count submitted for variance review. Stock is unchanged until finalization.');
  };
  const approve = (session: CountSession) => { const reason = window.prompt('Required approval reason:'); if (!reason?.trim()) return; void perform(() => adminApiClient.patch(`/admin/operations/yard-count-sessions/${session._id}/approve`, { divisionId, reason }), 'Significant variance approved.'); };
  const reject = (session: CountSession) => { const reason = window.prompt('Required rejection reason:'); if (!reason?.trim()) return; void perform(() => adminApiClient.patch(`/admin/operations/yard-count-sessions/${session._id}/reject`, { divisionId, reason }), 'Count rejected for investigation and recount.'); };
  const finalize = (session: CountSession) => void perform(() => adminApiClient.post(`/admin/operations/yard-count-sessions/${session._id}/finalize`, { divisionId }), 'Count finalized and adjustment movement recorded.');

  const certifyBaseline = () => {
    if (!baselineReason.trim()) { setError('Enter the baseline certification reason.'); return; }
    if (!window.confirm('This certifies a read-only snapshot of current KG inventory. No stock quantity or valuation balance will be changed. This baseline cannot be replaced. Continue?')) return;
    void perform(() => adminApiClient.post('/admin/operations/inventory-opening-baseline', { divisionId, requestId: crypto.randomUUID(), reason: baselineReason.trim() }), 'Opening baseline certified. Inventory balances were not changed.');
  };

  const exportReport = async (dataset: 'stock' | 'movements' | 'sales' | 'aging') => {
    setBusy(true); setError('');
    const query = new URLSearchParams({ dataset, groupBy, page: '1', limit: '100' });
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    if (productFilter) query.set('productId', productFilter);
    if (categoryFilter) query.set('categoryId', categoryFilter);
    if (yardFilter) query.set('yardId', yardFilter);
    if (binFilter) query.set('binId', binFilter);
    if (stageFilter) query.set('stage', stageFilter);
    const result = await adminApiClient.downloadCsv(`/admin/operations/inventory-detail-report/export.csv?${query}`);
    setBusy(false);
    if (!result.success || !result.blob) { setError(result.error || 'The report export failed.'); return; }
    const url = URL.createObjectURL(result.blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = result.filename || `yard-inventory-${dataset}.csv`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  if (divisionId === 'all') return null;
  return <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
    <header><h3 className="font-bold text-slate-900">Physical reconciliation &amp; inventory reports</h3><p className="mt-1 text-xs text-slate-600">Count adjustments use the existing stock movement ledger. Any non-zero variance needs Accountant approval. Opening balances are shown only from an audited baseline and subsequent persisted movements; legacy age remains unknown.</p></header>
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">{error}</p>}{notice && <p role="status" className="rounded border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-800">{notice}</p>}
    <div className="grid gap-2 sm:grid-cols-4"><label className="text-xs">From<input className={`${inputClass} mt-1 w-full`} type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label className="text-xs">To<input className={`${inputClass} mt-1 w-full`} type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label><div className="rounded border p-2"><span className="block text-xs text-slate-500">Current stock</span><strong>{report ? kg(report.current.closingStockKg) : 'Loading'}</strong></div><div className="rounded border p-2"><span className="block text-xs text-slate-500">Current acquisition value</span><strong>{report ? money(report.current.acquisitionValuePaise) : 'Loading'}</strong></div></div>
    {report && <><div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">{[
      ['Opening balance', report.opening.stockKg == null ? 'Unavailable' : kg(report.opening.stockKg)], ['Purchased inward', kg(report.flows.purchasedInwardKg)], ['Sold outward', kg(report.flows.saleOutwardKg)], ['Sale returns', kg(report.flows.saleReturnsKg)], ['Internal transfers (not netted)', kg(report.flows.internalTransferKg)], ['Processing inputs / outputs', `${kg(report.flows.processingInputKg)} / ${kg(report.flows.processingOutputKg)}`], ['Processing loss', kg(report.flows.processingLossKg)], ['Count variance inward / outward', `${kg(report.flows.countVarianceInKg)} / ${kg(report.flows.countVarianceOutKg)}`], ['Processing expense', money(report.flows.processingExpensePaise)],
    ].map(([title, value]) => <div key={title} className="rounded border border-slate-100 p-2"><span className="block text-xs text-slate-500">{title}</span><strong className="text-sm">{value}</strong></div>)}</div>
      <h4 className="pt-2 text-sm font-semibold text-slate-800">Purchase and sales position</h4><div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">{[
        ['Yard purchase value', money(report.finance.purchases.purchaseValuePaise)], ['Supplier payable', money(report.finance.purchases.outstandingPayablePaise)], ['Pending purchase reconciliation', money(report.finance.purchases.pendingReconciliationPaise)], ['Confirmed sales', money(report.finance.sales.salesValuePaise)], ['Buyer receivable', money(report.finance.sales.outstandingReceivablePaise)], ['Cost of goods sold', money(report.finance.sales.costOfGoodsSoldPaise)], ['Gross margin', money(report.finance.sales.grossMarginPaise)], ['Pending buyer payment reconciliation', money(report.finance.salePayments.PENDING_RECONCILIATION?.amountPaise || 0)], ['Refunded buyer payments', money(report.finance.salePayments.REFUNDED?.amountPaise || 0)], ['Reversed purchase payments', money(report.finance.purchasePayments.REVERSED?.amountPaise || 0)],
      ].map(([title, value]) => <div key={title} className="rounded border border-slate-100 p-2"><span className="block text-xs text-slate-500">{title}</span><strong className="text-sm">{value}</strong></div>)}</div>
      <p className="text-xs text-amber-800">{report.opening.reason} Internal transfers are shown separately and are not counted as purchases or sales. Financial totals use verified yard purchase vouchers and confirmed sales; payments are reported separately from physical movement.</p></>}
    <div className="rounded border border-slate-200 bg-slate-50 p-3">
      <h4 className="text-sm font-semibold text-slate-900">Legacy opening-stock baseline</h4>
      {baseline ? <div className="mt-2 text-xs text-slate-700"><p><strong>{baseline.baselineCode}</strong> · {new Date(baseline.effectiveAt).toLocaleString('en-IN')} · {baseline.lineCount} stock lines</p><p>{kg(baseline.totalQuantityKg)} · {money(baseline.totalAcquisitionValuePaise)} at captured weighted-average cost</p><p className="mt-1 text-amber-800">Legacy age is unknown. Baseline captured only; no balance was changed. Reason: {baseline.reason}</p></div> : <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]"><label className="text-xs text-slate-600">Certification reason (Accountant or Super Admin only)<input className={`${inputClass} mt-1 w-full`} maxLength={500} value={baselineReason} onChange={(event) => setBaselineReason(event.target.value)} placeholder="Document the verified legacy count and approval" /></label><button type="button" disabled={busy || !baselineReason.trim()} onClick={certifyBaseline} className="self-end rounded bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Certify current snapshot</button></div>}
    </div>
    <div className="space-y-3 rounded border border-slate-200 p-3">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><h4 className="text-sm font-semibold text-slate-900">Detailed stock, movement and sales reports</h4><p className="text-xs text-slate-500">Values are persisted KG and integer-paise aggregates; each table uses the selected grouping.</p></div><label className="text-xs">Group by<select className={`${inputClass} ml-2`} value={groupBy} onChange={(event) => { setGroupBy(event.target.value); setDetailPage(1); }}><option value="product">Product</option><option value="category">Category</option><option value="yard">Yard</option><option value="bin">Bin</option><option value="classification">Classification</option></select></label></div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5"><label className="text-xs text-slate-600">Category<select className={`${inputClass} mt-1 w-full`} value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setProductFilter(''); setDetailPage(1); }}><option value="">All categories</option>{catalog.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="text-xs text-slate-600">Product<select className={`${inputClass} mt-1 w-full`} value={productFilter} onChange={(event) => { setProductFilter(event.target.value); setDetailPage(1); }}><option value="">All products</option>{catalog.filter((category) => !categoryFilter || category.id === categoryFilter).flatMap((category) => category.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>))}</select></label><label className="text-xs text-slate-600">Yard<select className={`${inputClass} mt-1 w-full`} value={yardFilter} onChange={(event) => { setYardFilter(event.target.value); setBinFilter(''); setDetailPage(1); }}><option value="">All yards</option>{yards.map((yard) => <option key={yard._id} value={yard._id}>{yard.code} - {yard.name}</option>)}</select></label><label className="text-xs text-slate-600">Bin<select className={`${inputClass} mt-1 w-full`} value={binFilter} onChange={(event) => { setBinFilter(event.target.value); setDetailPage(1); }}><option value="">All bins</option>{bins.filter((bin) => !yardFilter || bin.yardId === yardFilter).map((bin) => <option key={bin._id} value={bin._id}>{bin.code} - {bin.name}</option>)}</select></label><label className="text-xs text-slate-600">Classification<select className={`${inputClass} mt-1 w-full`} value={stageFilter} onChange={(event) => { setStageFilter(event.target.value); setDetailPage(1); }}><option value="">All classifications</option>{['RAW_UNSORTED', 'SEGREGATED', 'PROCESSED_GRADED', 'REJECTED_DAMAGED', 'REUSABLE_RESALE_READY', 'SORTING_IN_PROGRESS', 'BALED_READY_FOR_SALE'].map((stage) => <option key={stage} value={stage}>{label(stage)}</option>)}</select></label></div>
      <div className="flex flex-wrap gap-2">{(['stock', 'movements', 'sales', 'aging'] as const).map((dataset) => <button key={dataset} type="button" disabled={busy} onClick={() => void exportReport(dataset)} className="rounded border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-emerald-800 disabled:opacity-50">Download {label(dataset)} CSV</button>)}</div>
      {detailReport && <>
        <ReportTable title="Current available stock and valuation" rows={detailReport.currentStock.rows} totals={detailReport.currentStock.totals} columns={[['dimensionName', 'Name'], ['quantityKg', 'Available KG'], ['acquisitionValuePaise', 'Acquisition value']]} />
        <ReportTable title="Movement audit totals" rows={detailReport.movements.rows} totals={detailReport.movements.totals} columns={[['dimensionName', 'Name'], ['movementType', 'Movement'], ['direction', 'Direction'], ['quantityKg', 'KG'], ['valuePaise', 'Value'], ['count', 'Records']]} />
        <ReportTable title="Confirmed sales and margin" rows={detailReport.confirmedSales.rows} totals={detailReport.confirmedSales.totals} columns={[['dimensionName', 'Name'], ['quantityKg', 'Sold KG'], ['salesPaise', 'Sales'], ['cogsPaise', 'COGS'], ['marginPaise', 'Margin']]} />
        <p className="text-xs text-slate-500">Current stock aging uses receipt cohorts for new traced KG stock. Legacy/untracked stock is shown as unknown. Estimated values use current weighted-average cost, not FIFO or historical purchase-lot cost.</p>
        <ReportTable title="Stock aging by group" rows={detailReport.stockAging.rows} totals={detailReport.stockAging.totals} columns={[['ageBucket', 'Age bucket'], ['dimensionName', 'Name'], ['quantityKg', 'KG'], ['estimatedAcquisitionValuePaise', 'Estimated value']]} />
        <div className="flex items-center justify-end gap-2 text-xs"><button type="button" disabled={busy || detailPage <= 1} onClick={() => setDetailPage((page) => Math.max(1, page - 1))} className="rounded border px-2 py-1 disabled:opacity-40">Previous</button><span>Page {detailPage}</span><button type="button" disabled={busy || Math.max(detailReport.currentStock.total, detailReport.movements.total, detailReport.confirmedSales.total) <= detailPage * 25} onClick={() => setDetailPage((page) => page + 1)} className="rounded border px-2 py-1 disabled:opacity-40">Next</button></div>
      </>}
    </div>
    <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]"><select aria-label="Count bin" className={inputClass} value={selectedBinId} onChange={(event) => setSelectedBinId(event.target.value)}><option value="">Select bin for count</option>{bins.map((bin) => <option key={bin._id} value={bin._id}>{bin.code} - {bin.name} ({kg(bin.currentKg)})</option>)}</select><select aria-label="Assign physical count" className={inputClass} value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}><option value="">Assign approved employee</option>{assignees.map((employee) => <option key={employee.userId} value={employee.userId}>{employee.name} ({employee.employeeCode})</option>)}</select><button type="button" disabled={busy || !selectedBinId || !assigneeId} onClick={createCount} className="rounded bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create count session</button></div>
    <div className="space-y-3">{sessions.map((session) => <article key={session._id} className="rounded border border-slate-200 p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><strong>{session.sessionCode}</strong><span className="ml-2 rounded bg-slate-100 px-2 py-1 text-xs">{label(session.status)}</span><p className="text-xs text-slate-600">Assigned: {session.assignedEmployeeNameSnapshot} - expected {kg(session.expectedTotalKg)}</p>{session.status === 'SUBMITTED' && <p className="text-xs">Counted {kg(session.countedTotalKg || 0)}; variance {kg(session.varianceKg || 0)}; value variance {money(session.varianceValuePaise || 0)} {session.approvalRequired ? '(approval required)' : ''}</p>}{session.rejectionReason && <p className="text-xs text-rose-700">Recount requested: {session.rejectionReason}</p>}</div><div className="flex flex-wrap gap-2">{session.status === 'SUBMITTED' && session.approvalRequired && <><button type="button" disabled={busy} className="text-sm text-emerald-800 underline" onClick={() => approve(session)}>Approve variance</button><button type="button" disabled={busy} className="text-sm text-rose-700 underline" onClick={() => reject(session)}>Reject / recount</button></>}{session.status === 'SUBMITTED' && !session.approvalRequired && <button type="button" disabled={busy} className="text-sm text-emerald-800 underline" onClick={() => finalize(session)}>Finalize count</button>}{session.status === 'APPROVED' && <button type="button" disabled={busy} className="text-sm text-emerald-800 underline" onClick={() => finalize(session)}>Finalize approved count</button>}</div></div>
      {(session.status === 'DRAFT' || session.status === 'REJECTED') && <div className="mt-3 space-y-2">{session.lines.map((line) => { const key = `${session._id}:${line.lineKey}`; return <div key={line.lineKey} className="grid gap-2 text-sm sm:grid-cols-[1fr_130px_1.5fr]"><span>{line.productNameSnapshot} - {label(line.classification)} - expected {kg(line.expectedKg)}</span><input className={inputClass} type="number" min="0" step="0.001" aria-label={`Count ${line.productNameSnapshot}`} placeholder="Count kg" value={counts[key] ?? ''} onChange={(event) => setCounts((current) => ({ ...current, [key]: event.target.value }))} /><input className={inputClass} aria-label={`Count note ${line.productNameSnapshot}`} placeholder="Discrepancy note (optional)" value={notes[key] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))} /></div>; })}<textarea className={`${inputClass} w-full`} aria-label="Count session notes" placeholder="Session notes" value={notes[session._id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [session._id]: event.target.value }))} /><button type="button" disabled={busy || session.lines.some((line) => counts[`${session._id}:${line.lineKey}`] === undefined)} onClick={() => submitCount(session)} className="rounded bg-emerald-800 px-3 py-2 text-sm text-white disabled:opacity-50">Submit physical count</button></div>}
    </article>)}{sessions.length === 0 && <p className="text-sm text-slate-500">No physical count sessions at this Service Location.</p>}</div>
  </section>;
}

function ReportTable({ title, rows, totals, columns }: { title: string; rows: DetailRow[]; totals: Record<string, number>; columns: Array<[keyof DetailRow, string]> }) {
  return <div className="overflow-x-auto rounded border border-slate-200"><h5 className="border-b bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800">{title}</h5><table className="min-w-full divide-y divide-slate-100 text-xs"><thead><tr>{columns.map(([, heading]) => <th key={heading} className="whitespace-nowrap px-3 py-2 text-left font-medium text-slate-500">{heading}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, index) => <tr key={`${String(row.dimensionId)}-${String(row.movementType)}-${String(row.ageBucket)}-${index}`}>{columns.map(([field]) => { const value = row[field]; const monetary = field === 'acquisitionValuePaise' || field === 'estimatedAcquisitionValuePaise' || field === 'valuePaise' || field === 'salesPaise' || field === 'cogsPaise' || field === 'marginPaise'; const quantity = field === 'quantityKg'; return <td key={String(field)} className="whitespace-nowrap px-3 py-2 text-slate-700">{typeof value === 'number' ? monetary ? money(value) : quantity ? kg(value) : value : value || '—'}</td>; })}</tr>) : <tr><td colSpan={columns.length} className="px-3 py-4 text-center text-slate-500">No records match this report range.</td></tr>}<tr className="border-t bg-slate-50 font-semibold">{columns.map(([field]) => { const value = field === 'dimensionName' ? 'TOTAL' : totals[String(field)]; const monetary = field === 'acquisitionValuePaise' || field === 'estimatedAcquisitionValuePaise' || field === 'valuePaise' || field === 'salesPaise' || field === 'cogsPaise' || field === 'marginPaise'; return <td key={String(field)} className="whitespace-nowrap px-3 py-2">{typeof value === 'number' ? monetary ? money(value) : field === 'quantityKg' ? kg(value) : value : value || '—'}</td>; })}</tr></tbody></table></div>;
}
