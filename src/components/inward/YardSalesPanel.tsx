'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, RefreshCw, ShoppingCart } from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';

type Stock = { _id: string; productId: string; productName: string; categoryName: string; stage: string; currentTonnageKg: number; averageInwardCostPerKgRupees: number; marketWholesaleRatePerKgRupees: number; binId?: string; yardId?: string; yardLocation: string };
type Buyer = { _id: string; name: string; buyerType: string; phone?: string | null; outstandingReceivablePaise: number; confirmedSaleCount: number };
type SaleLine = { productId: string; productNameSnapshot: string; binId: string; classification: string; quantityKg: number; sellingRatePaisePerKg: number; lineSubtotalPaise: number };
type Sale = { _id: string; saleCode: string; status: string; buyerId: string; buyerNameSnapshot: string; lines: SaleLine[]; subtotalPaise: number; totalPaise: number; paidAmountPaise: number; pendingPaymentPaise: number; outstandingReceivablePaise: number; costOfGoodsSoldPaise: number; grossMarginPaise: number; createdAt: string };
type Payment = { _id: string; saleId: string; amountPaise: number; paymentMethod: string; paymentReference?: string | null; reconciliationReference?: string | null; status: string; createdAt: string };
type PaymentAuditEvent = { action: string; actorId: string; actorRole?: string; createdAt: string; metadata?: Record<string, unknown> };
type Page<T> = { items: T[]; total: number; page: number; limit: number; totalPages: number };
type ApiResult<T> = { success: boolean; data: T; error?: string | null };
type DraftLine = { stockId: string; quantityKg: string; rateRupees: string; overrideReason: string };
const inputClass = 'min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm';
const cardClass = 'rounded-lg border border-slate-200 bg-white p-4';
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const money = (paise: number) => String.fromCharCode(0x20b9) + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function YardSalesPanel({ divisionId, onChanged }: { divisionId: string; onChanged: () => void }) {
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [stock, setStock] = useState<Stock[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<{ payment: Payment; events: PaymentAuditEvent[] } | null>(null);
  const [buyerId, setBuyerId] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerType, setBuyerType] = useState('BUSINESS');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerBusiness, setBuyerBusiness] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ stockId: '', quantityKg: '', rateRupees: '', overrideReason: '' }]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [salesPage, setSalesPage] = useState(1);
  const [salesPageCount, setSalesPageCount] = useState(1);
  const [salesTotal, setSalesTotal] = useState(0);
  const [paymentSaleId, setPaymentSaleId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const draftRetry = useRef<{ fingerprint: string; requestId: string } | null>(null);
  const confirmRetry = useRef(new Map<string, string>());
  const paymentRetry = useRef<{ fingerprint: string; requestId: string } | null>(null);

  const reload = useCallback(async () => {
    const query = new URLSearchParams({ divisionId, page: '1', limit: '100' });
    const saleQuery = new URLSearchParams({ divisionId, page: String(salesPage), limit: '25' });
    if (statusFilter) saleQuery.set('status', statusFilter);
    if (search.trim()) saleQuery.set('q', search.trim());
    const [buyerResult, stockResult, salesResult, paymentResult] = await Promise.all([
      adminApiClient.get<Page<Buyer>>(`/admin/operations/yard-buyers?${query}&status=ACTIVE`),
      adminApiClient.get<{ items: Stock[] }>(`/admin/operations/inventory-dashboard?${query}`),
      adminApiClient.get<Page<Sale>>(`/admin/operations/yard-sales?${saleQuery}`),
      adminApiClient.get<Page<Payment>>(`/admin/operations/yard-sale-payments?${query}`),
    ]);
    setBuyers(buyerResult.success ? buyerResult.data.items ?? [] : []);
    setStock(stockResult.success ? (stockResult.data.items ?? []).filter((row) => row.binId && row.currentTonnageKg > 0) : []);
    setSales(salesResult.success ? salesResult.data.items ?? [] : []);
    setSalesPageCount(salesResult.success ? salesResult.data.totalPages || 1 : 1);
    setSalesTotal(salesResult.success ? salesResult.data.total : 0);
    setPayments(paymentResult.success ? paymentResult.data.items ?? [] : []);
    const failed = [buyerResult, stockResult, salesResult, paymentResult].find((result) => !result.success);
    if (failed) setError(failed.error || 'Could not load Yard Sales data.'); else setError('');
  }, [divisionId, search, salesPage, statusFilter]);
  useEffect(() => { if (divisionId !== 'all') void Promise.resolve().then(() => reload()); }, [divisionId, reload]);

  const perform = async (action: () => Promise<ApiResult<unknown>>, success: string) => {
    setBusy(true); setError(''); setNotice('');
    try { const result = await action(); if (!result.success) { setError(result.error || 'Operation was not saved.'); return false; } setNotice(success); await reload(); onChanged(); return true; }
    catch { setError('Operation failed. Retry the same request after checking the connection.'); return false; }
    finally { setBusy(false); }
  };

  const createBuyer = () => {
    const payload = { divisionId, name: buyerName, buyerType, phone: buyerPhone || undefined, businessName: buyerBusiness || undefined };
    void perform(() => adminApiClient.post('/admin/operations/yard-buyers', payload), 'Buyer profile created.').then((saved) => { if (saved) { setBuyerName(''); setBuyerPhone(''); setBuyerBusiness(''); } });
  };

  const createDraft = () => {
    if (!buyerId) { setError('Choose a buyer before creating a sale offer.'); return; }
    const saleLines = lines.map((line) => {
      const available = stock.find((item) => item._id === line.stockId);
      if (!available) return null;
      return { productId: available.productId, binId: available.binId, classification: available.stage, quantityKg: Number(line.quantityKg), ...(line.rateRupees ? { sellingRatePaisePerKg: Math.round(Number(line.rateRupees) * 100) } : {}), ...(line.overrideReason.trim() ? { rateOverrideReason: line.overrideReason.trim() } : {}) };
    });
    if (saleLines.some((line) => line === null) || saleLines.some((line) => !line || !Number.isFinite(line.quantityKg) || line.quantityKg <= 0)) { setError('Choose available stock and a valid quantity for every sale line.'); return; }
    const body = { divisionId, buyerId, lines: saleLines };
    const fingerprint = JSON.stringify(body);
    if (!draftRetry.current || draftRetry.current.fingerprint !== fingerprint) draftRetry.current = { fingerprint, requestId: crypto.randomUUID() };
    void perform(() => adminApiClient.post('/admin/operations/yard-sales/drafts', { ...body, requestId: draftRetry.current!.requestId }), 'Sales draft / offer created. Stock was not deducted.').then((saved) => {
      if (saved) { draftRetry.current = null; setLines([{ stockId: '', quantityKg: '', rateRupees: '', overrideReason: '' }]); }
    });
  };

  const confirmSale = (sale: Sale) => {
    const requestId = confirmRetry.current.get(sale._id) || crypto.randomUUID(); confirmRetry.current.set(sale._id, requestId);
    void perform(() => adminApiClient.post(`/admin/operations/yard-sales/${sale._id}/confirm`, { divisionId, requestId }), 'Sale confirmed; KG stock outward, COGS and margin were recorded.').then((saved) => { if (saved) confirmRetry.current.delete(sale._id); });
  };

  const recordPayment = () => {
    if (!paymentSaleId) { setError('Choose a confirmed sale to record a collection.'); return; }
    const body = { divisionId, saleId: paymentSaleId, paymentMethod, amountPaise: Math.round(Number(paymentAmount) * 100), paymentReference: paymentReference || undefined };
    const fingerprint = JSON.stringify(body);
    if (!paymentRetry.current || paymentRetry.current.fingerprint !== fingerprint) paymentRetry.current = { fingerprint, requestId: crypto.randomUUID() };
    void perform(() => adminApiClient.post('/admin/operations/yard-sale-payments', { ...body, paymentRequestId: paymentRetry.current!.requestId }), paymentMethod === 'CASH' ? 'Cash collection recorded.' : 'Electronic collection saved as pending reconciliation.').then((saved) => { if (saved) { paymentRetry.current = null; setPaymentAmount(''); setPaymentReference(''); } });
  };

  const promptReverseSale = (sale: Sale) => {
    const reason = window.prompt('Reason for reversing the sale (all goods must be returned):'); if (!reason?.trim()) return;
    void perform(() => adminApiClient.post(`/admin/operations/yard-sales/${sale._id}/reverse`, { divisionId, requestId: crypto.randomUUID(), reason }), 'Sale reversed and returned stock restored at saved COGS.');
  };
  const promptReconcile = (payment: Payment) => {
    const reference = window.prompt('Enter the verified bank/provider reconciliation reference:'); if (!reference?.trim()) return;
    void perform(() => adminApiClient.patch(`/admin/operations/yard-sale-payments/${payment._id}/reconcile`, { divisionId, reconciliationReference: reference }), 'Electronic collection reconciled.');
  };
  const promptPaymentReverse = (payment: Payment) => {
    const pending = payment.status === 'PENDING_RECONCILIATION';
    const reason = window.prompt(pending ? 'Reason for cancelling this unreconciled collection:' : 'Refund or reversal reason:'); if (!reason?.trim()) return;
    const reference = window.prompt(pending ? 'Reference for the verified cancellation:' : 'Verified refund/reversal reference:'); if (!reference?.trim()) return;
    void perform(() => adminApiClient.patch(`/admin/operations/yard-sale-payments/${payment._id}/reverse`, { divisionId, reason, reference, outcome: pending ? 'REVERSED' : 'REFUNDED' }), pending ? 'Pending collection cancelled.' : 'Payment refund recorded.');
  };
  const showPaymentHistory = async (payment: Payment) => {
    if (paymentHistory?.payment._id === payment._id) { setPaymentHistory(null); return; }
    const response = await adminApiClient.get<{ payment: Payment; events: PaymentAuditEvent[] }>(`/admin/operations/yard-sale-payments/${payment._id}?divisionId=${encodeURIComponent(divisionId)}`);
    if (response.success) setPaymentHistory(response.data);
    else setError(response.error || 'Could not load payment history.');
  };
  const cancelDraft = (sale: Sale) => {
    const reason = window.prompt('Reason for cancelling this unconfirmed sale:'); if (!reason?.trim()) return;
    void perform(() => adminApiClient.post(`/admin/operations/yard-sales/${sale._id}/cancel`, { divisionId, reason }), 'Draft cancelled.');
  };

  if (divisionId === 'all') return null;
  return <section className={cardClass}>
    <header className="mb-3 flex items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 font-bold"><ShoppingCart size={17} /> Yard Sales &amp; Receivables</h3><p className="mt-1 text-xs text-slate-600">Drafts do not move stock. Confirmation is transactional. Electronic payments remain pending until Accountant reconciliation. No sales tax rule is configured; tax is currently 0 and cannot be supplied by the client.</p></div><button type="button" aria-label="Refresh Yard Sales" className="rounded border p-2" onClick={() => void reload()}><RefreshCw size={15} /></button></header>
    {error && <p role="alert" className="mb-3 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">{error}</p>}{notice && <p role="status" className="mb-3 rounded border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-800">{notice}</p>}
    <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
      <div className="space-y-4">
        <div className="rounded-md border border-slate-100 p-3"><h4 className="mb-2 text-sm font-bold">Buyer profiles</h4><div className="grid gap-2 sm:grid-cols-2"><input className={inputClass} aria-label="Buyer name" placeholder="Buyer / dealer name" value={buyerName} onChange={(event) => setBuyerName(event.target.value)} /><select className={inputClass} aria-label="Buyer type" value={buyerType} onChange={(event) => setBuyerType(event.target.value)}>{['BUSINESS', 'DEALER', 'INDIVIDUAL', 'THIRD_PARTY'].map((type) => <option key={type} value={type}>{label(type)}</option>)}</select><input className={inputClass} aria-label="Buyer phone" placeholder="Phone (optional)" value={buyerPhone} onChange={(event) => setBuyerPhone(event.target.value)} /><input className={inputClass} aria-label="Business name" placeholder="Business name (optional)" value={buyerBusiness} onChange={(event) => setBuyerBusiness(event.target.value)} /><button type="button" disabled={busy || !buyerName.trim()} onClick={createBuyer} className="rounded bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Add buyer</button></div><div className="mt-3 max-h-36 space-y-1 overflow-y-auto text-xs">{buyers.map((buyer) => <p key={buyer._id}>{buyer.name}   {label(buyer.buyerType)}   {buyer.confirmedSaleCount} sales   receivable {money(buyer.outstandingReceivablePaise)}</p>)}</div></div>
        <div className="rounded-md border border-slate-100 p-3"><div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-bold">Create sales draft / offer</h4><button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800" onClick={() => setLines((current) => [...current, { stockId: '', quantityKg: '', rateRupees: '', overrideReason: '' }])}><Plus size={13} /> Add line</button></div><div className="space-y-2"><select className={inputClass} aria-label="Sale buyer" value={buyerId} onChange={(event) => setBuyerId(event.target.value)}><option value="">Select buyer</option>{buyers.map((buyer) => <option key={buyer._id} value={buyer._id}>{buyer.name}   {buyer.buyerType}</option>)}</select>{lines.map((line, index) => <div key={`sale-line-${index}`} className="grid gap-2 rounded border border-slate-100 p-2 sm:grid-cols-2"><select className={inputClass} aria-label={`Available stock line ${index + 1}`} value={line.stockId} onChange={(event) => setLines((current) => current.map((row, i) => i === index ? { ...row, stockId: event.target.value } : row))}><option value="">Select stock / grade / bin</option>{stock.map((item) => <option key={item._id} value={item._id}>{item.productName}   {label(item.stage)}   {item.yardLocation}   {item.currentTonnageKg} kg   market  {item.marketWholesaleRatePerKgRupees}/kg</option>)}</select><input className={inputClass} aria-label={`Sale quantity kg line ${index + 1}`} type="number" min="0.001" step="0.001" placeholder="Quantity kg" value={line.quantityKg} onChange={(event) => setLines((current) => current.map((row, i) => i === index ? { ...row, quantityKg: event.target.value } : row))} /><input className={inputClass} aria-label={`Negotiated sale rate rupees line ${index + 1}`} type="number" min="0.01" step="0.01" placeholder="Rate  /kg (blank = yard market)" value={line.rateRupees} onChange={(event) => setLines((current) => current.map((row, i) => i === index ? { ...row, rateRupees: event.target.value } : row))} /><input className={inputClass} aria-label={`Rate override reason line ${index + 1}`} placeholder="Override reason (required if rate differs)" value={line.overrideReason} onChange={(event) => setLines((current) => current.map((row, i) => i === index ? { ...row, overrideReason: event.target.value } : row))} /></div>)}<button type="button" disabled={busy || !buyerId || !lines.every((line) => line.stockId && Number(line.quantityKg) > 0)} onClick={createDraft} className="w-full rounded bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Create draft (no stock deduction)</button></div></div>
      </div>
      <div className="space-y-3"><div className="flex gap-2"><input className={inputClass} aria-label="Search yard sales" placeholder="Search sale code, buyer or product" value={search} onChange={(event) => { setSalesPage(1); setSearch(event.target.value); }} /><select className={inputClass} aria-label="Filter sales by status" value={statusFilter} onChange={(event) => { setSalesPage(1); setStatusFilter(event.target.value); }}><option value="">All statuses</option>{['DRAFT', 'CONFIRMED', 'CANCELLED', 'REVERSED'].map((status) => <option key={status} value={status}>{label(status)}</option>)}</select><button type="button" className="rounded border px-3" onClick={() => void reload()}>Search</button></div><div className="overflow-x-auto"><table className="w-full min-w-[750px] text-left text-xs"><thead className="border-b uppercase text-slate-500"><tr><th className="p-2">Sale / buyer</th><th className="p-2">State / items</th><th className="p-2">Total / COGS / margin</th><th className="p-2">Paid / pending / due</th><th className="p-2">Actions</th></tr></thead><tbody>{sales.map((sale) => <tr key={sale._id} className="border-b align-top"><td className="p-2 font-semibold">{sale.saleCode}<span className="block font-normal">{sale.buyerNameSnapshot}</span><span className="block text-slate-500">{new Date(sale.createdAt).toLocaleString()}</span></td><td className="p-2">{label(sale.status)}{sale.lines.map((line, index) => <span key={index} className="block text-slate-600">{line.productNameSnapshot}   {line.quantityKg} kg   {label(line.classification)}</span>)}</td><td className="p-2">{money(sale.totalPaise)}<span className="block">COGS {money(sale.costOfGoodsSoldPaise)}</span><span className="block">Margin {money(sale.grossMarginPaise)}</span></td><td className="p-2">{money(sale.paidAmountPaise)}<span className="block">Pending {money(sale.pendingPaymentPaise)}</span><span className="block">Due {money(sale.outstandingReceivablePaise)}</span></td><td className="space-y-1 p-2">{sale.status === 'DRAFT' && <><button type="button" disabled={busy} className="block text-emerald-800 underline disabled:opacity-50" onClick={() => confirmSale(sale)}>Confirm sale</button><button type="button" disabled={busy} className="block text-rose-700 underline disabled:opacity-50" onClick={() => cancelDraft(sale)}>Cancel draft</button></>}{sale.status === 'CONFIRMED' && <><button type="button" className="block text-emerald-800 underline" onClick={() => setPaymentSaleId(sale._id)}>Record payment</button><button type="button" className="block text-rose-700 underline" onClick={() => promptReverseSale(sale)}>Reverse with stock return</button></>}</td></tr>)}</tbody></table>{!sales.length && <p className="py-5 text-center text-sm text-slate-500">No yard sales found.</p>}</div>
        <div className="flex items-center justify-between text-sm"><span>{salesTotal} sales   page {salesPage} of {salesPageCount}</span><div className="flex gap-2"><button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={salesPage <= 1} onClick={() => setSalesPage((page) => page - 1)}>Previous</button><button type="button" className="rounded border px-3 py-1 disabled:opacity-40" disabled={salesPage >= salesPageCount} onClick={() => setSalesPage((page) => page + 1)}>Next</button></div></div>\n        {paymentSaleId && <div className="grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4"><select className={inputClass} aria-label="Payment method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank transfer</option></select><input className={inputClass} aria-label="Sale payment amount rupees" type="number" min="0.01" step="0.01" placeholder="Amount  " value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /><input className={inputClass} aria-label="Payment reference" placeholder="Required for electronic payment" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /><button type="button" disabled={busy || !Number(paymentAmount)} className="rounded bg-emerald-800 px-3 py-2 text-sm text-white disabled:opacity-50" onClick={recordPayment}>Save payment</button></div>}
        <div className="max-h-48 overflow-y-auto divide-y rounded-md border border-slate-100">{payments.map((payment) => <div key={payment._id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-xs"><span>{payment.paymentMethod}   {money(payment.amountPaise)}   {label(payment.status)}{payment.paymentReference ? `   ${payment.paymentReference}` : ''}</span><span className="flex gap-2"><button type="button" className="text-slate-700 underline" onClick={() => void showPaymentHistory(payment)}>History</button>{payment.status === 'PENDING_RECONCILIATION' && <><button type="button" className="text-emerald-800 underline" onClick={() => promptReconcile(payment)}>Reconcile</button><button type="button" className="text-rose-700 underline" onClick={() => promptPaymentReverse(payment)}>Cancel pending</button></>}{payment.status === 'COMPLETED' && <button type="button" className="text-rose-700 underline" onClick={() => promptPaymentReverse(payment)}>Refund / reverse</button>}</span></div>)}{!payments.length && <p className="p-3 text-xs text-slate-500">No sale payments.</p>}</div>{paymentHistory && <section className="rounded-lg border bg-slate-50 p-3"><h4 className="text-sm font-bold">Collection history · {paymentHistory.payment.paymentMethod} · {money(paymentHistory.payment.amountPaise)}</h4><p className="text-xs text-slate-600">{paymentHistory.payment.paymentReference || 'No original reference'} · {paymentHistory.payment.reconciliationReference || 'Not reconciled'} · {label(paymentHistory.payment.status)}</p><ol className="mt-2 space-y-1">{paymentHistory.events.map((event, index) => <li key={`${event.action}-${event.createdAt}-${index}`} className="text-xs text-slate-700">{new Date(event.createdAt).toLocaleString()} · {label(event.action)} · {event.actorRole || 'Staff'} ({event.actorId})</li>)}{!paymentHistory.events.length && <li className="text-xs text-slate-500">No persisted payment audit events are available.</li>}</ol></section>}</div>
    </div>
  </section>;
}
