"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Search, UserPlus, RefreshCw, CheckCircle2, Clock3, Archive } from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { Button } from '../ui';
import { useAdminNav } from '../../context/AdminNavContext';
import { useAdminAuth } from '../../context/AdminAuthContext';

type Supplier = {
  _id: string; name: string; businessName?: string | null; phone?: string | null;
  supplierType: string; status: string; purchaseCount?: number; purchasedPaise?: number; outstandingPaise?: number;
};
type Payment = { _id: string; supplierId: string; paymentMethod: string; amountPaise: number; status: string; paymentReference?: string | null; reconciliationReference?: string | null; reversalReference?: string | null; allocations?: { purchaseVoucherId: string; amountPaise: number }[]; createdAt: string };
type Purchase = { _id: string; voucherNumber: string; supplierId?: string; sellerName: string; grandTotalPaise?: number; grandTotalRupees: number; paidAmountPaise?: number; pendingPaymentPaise?: number; paymentStatus: string };
type PaymentAuditEvent = { action: string; actorId: string; actorRole?: string; createdAt: string; metadata?: Record<string, unknown> };

const rupees = (paise = 0) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function YardSupplierManagementScreen() {
  const { selectedDivisionId } = useAdminNav();
  const { admin } = useAdminAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<{ payment: Payment; events: PaymentAuditEvent[] } | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [supplierPage, setSupplierPage] = useState(1);
  const [supplierPages, setSupplierPages] = useState(0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState('INDIVIDUAL');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [identityLast4, setIdentityLast4] = useState('');
  const [purchaseId, setPurchaseId] = useState('');
  const [historySupplierId, setHistorySupplierId] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const paymentRequestIdRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (selectedDivisionId === 'all') return;
    const [supplierResponse, paymentResponse, purchaseResponse] = await Promise.all([
      adminApiClient.get(`/admin/operations/yard-suppliers?q=${encodeURIComponent(query)}&page=${supplierPage}&limit=25${statusFilter !== 'ALL' ? `&status=${statusFilter}` : ''}${typeFilter !== 'ALL' ? `&type=${typeFilter}` : ''}`),
      adminApiClient.get('/admin/operations/yard-purchase-payments?page=1&limit=50'),
      adminApiClient.get('/admin/operations/inward-vouchers?channel=YARD_WALK_IN'),
    ]);
    if (supplierResponse.success) setSuppliers(supplierResponse.data?.items || []);
    if (supplierResponse.success) setSupplierPages(Number(supplierResponse.data?.pages || 0));
    if (paymentResponse.success) setPayments(paymentResponse.data?.items || []);
    if (purchaseResponse.success) setPurchases((purchaseResponse.data || []).filter((purchase: Purchase) => purchase.supplierId));
  }, [selectedDivisionId, query, statusFilter, typeFilter, supplierPage]);

  useEffect(() => {
    if (selectedDivisionId === 'all') {
      queueMicrotask(() => { setSuppliers([]); setPayments([]); setPurchases([]); });
      return;
    }
    queueMicrotask(() => { void load(); });
  }, [load, selectedDivisionId]);

  const createSupplier = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage('');
    const response = await adminApiClient.post('/admin/operations/yard-suppliers', { divisionId: selectedDivisionId, name, phone, supplierType: type, businessName, email, gstin, address, identityLast4 });
    setBusy(false);
    if (!response.success) { setMessage(response.error || 'Could not save supplier.'); return; }
    setName(''); setPhone(''); setBusinessName(''); setEmail(''); setGstin(''); setAddress(''); setIdentityLast4(''); setMessage('Supplier profile saved.'); await load();
  };

  const reconcile = async (payment: Payment) => {
    const reference = window.prompt('Enter the verified bank/UPI reconciliation reference:');
    if (!reference?.trim()) return;
    setBusy(true);
    const response = await adminApiClient.patch(`/admin/operations/yard-purchase-payments/${payment._id}/reconcile`, { divisionId: selectedDivisionId, reconciliationReference: reference.trim() });
    setBusy(false); setMessage(response.success ? 'Payment reconciled; purchase payable balances updated.' : response.error || 'Reconciliation failed.'); await load();
  };

  const showPaymentHistory = async (payment: Payment) => {
    if (paymentHistory?.payment._id === payment._id) { setPaymentHistory(null); return; }
    const response = await adminApiClient.get<{ payment: Payment; events: PaymentAuditEvent[] }>(`/admin/operations/yard-purchase-payments/${payment._id}?divisionId=${encodeURIComponent(selectedDivisionId)}`);
    if (response.success) setPaymentHistory(response.data);
    else setMessage(response.error || 'Could not load payment history.');
  };

  const reversePayment = async (payment: Payment) => {
    const outcome = window.prompt('Type REVERSED or REFUNDED to match the verified accounting action:');
    if (outcome !== 'REVERSED' && outcome !== 'REFUNDED') return;
    const reason = window.prompt('Enter the reason for this payment reversal/refund:');
    if (!reason?.trim()) return;
    const reference = window.prompt('Enter the bank/cash reversal or refund reference:');
    if (!reference?.trim()) return;
    setBusy(true);
    const response = await adminApiClient.patch(`/admin/operations/yard-purchase-payments/${payment._id}/reverse`, { divisionId: selectedDivisionId, outcome, reason: reason.trim(), reference: reference.trim() });
    setBusy(false); setMessage(response.success ? `Payment recorded as ${outcome.toLowerCase()}; purchase balance was reopened.` : response.error || 'Payment reversal failed.'); await load();
  };

  const recordPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    const purchase = purchases.find((item) => item._id === purchaseId);
    const amountPaise = Math.round(Number(paymentAmount) * 100);
    if (!purchase || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) { setMessage('Select a purchase and enter a positive amount.'); return; }
    if (paymentMethod !== 'CASH' && paymentReference.trim().length < 3) { setMessage('Enter the bank or UPI reference. Electronic payments remain pending until reconciled.'); return; }
    paymentRequestIdRef.current ??= crypto.randomUUID();
    setBusy(true);
    const response = await adminApiClient.post('/admin/operations/yard-purchase-payments', {
      divisionId: selectedDivisionId, paymentRequestId: paymentRequestIdRef.current, paymentMethod, amountPaise,
      paymentReference: paymentReference.trim() || undefined,
      allocations: [{ purchaseVoucherId: purchaseId, amountPaise }],
    });
    setBusy(false); setMessage(response.success ? 'Payment recorded. Non-cash payment remains pending until reconciliation.' : response.error || 'Payment could not be recorded.');
    if (response.success) { setPaymentAmount(''); setPurchaseId(''); setPaymentReference(''); paymentRequestIdRef.current = null; await load(); }
  };

  const toggleSupplier = async (supplier: Supplier) => {
    setBusy(true);
    const response = await adminApiClient.patch(`/admin/operations/yard-suppliers/${supplier._id}`, { divisionId: selectedDivisionId, status: supplier.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' });
    setBusy(false); setMessage(response.success ? 'Supplier status updated.' : response.error || 'Supplier update failed.'); await load();
  };

  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-lg font-bold text-slate-900">Yard Suppliers & Purchase Payments</h2><p className="text-sm text-slate-500">Supplier identity, purchase history and payable status for the selected Service Location.</p></div>
      <Button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"><RefreshCw size={15}/>Refresh</Button>
    </div>
    {selectedDivisionId === 'all' && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Select one Service Location to manage suppliers and record purchases.</p>}
    {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
    <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.6fr)]">
      {(admin?.role === 'SUPER_ADMIN' || admin?.role === 'YARD_MANAGER') && <form onSubmit={createSupplier} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="flex items-center gap-2 font-bold text-slate-800"><UserPlus size={17}/>Add supplier</h3>
        <label className="block text-xs font-semibold text-slate-600">Name<input required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="block text-xs font-semibold text-slate-600">Phone (used for duplicate detection)<input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="block text-xs font-semibold text-slate-600">Supplier type<select value={type} onChange={(e) => setType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="INDIVIDUAL">Individual</option><option value="KABADIWALA">Kabadiwala</option><option value="SCRAP_COLLECTOR">Scrap collector</option><option value="BUSINESS">Business</option><option value="THIRD_PARTY_DEALER">Third-party dealer</option></select></label>
        <label className="block text-xs font-semibold text-slate-600">Business name (optional)<input value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="block text-xs font-semibold text-slate-600">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="block text-xs font-semibold text-slate-600">GSTIN (optional)<input maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" /></label>
        <label className="block text-xs font-semibold text-slate-600">Address<input maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="block text-xs font-semibold text-slate-600">Optional identity last 4 only<input maxLength={4} value={identityLast4} onChange={(e) => setIdentityLast4(e.target.value.slice(0, 4))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <p className="text-xs text-slate-500">Optional identity details are limited to the last four characters. Full government IDs are not stored.</p>
        <Button disabled={busy || selectedDivisionId === 'all'} className="w-full rounded-lg bg-emerald-800 px-3 py-2 text-sm font-bold text-white">Save supplier</Button>
      </form>}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid gap-2 md:grid-cols-[minmax(220px,1fr)_180px_200px]">
          <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input aria-label="Search suppliers" placeholder="Search suppliers by name or phone" value={query} onChange={(e) => { setSupplierPage(1); setQuery(e.target.value); }} className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"/></div>
          <select aria-label="Filter supplier status" value={statusFilter} onChange={(e) => { setSupplierPage(1); setStatusFilter(e.target.value); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="ARCHIVED">Archived</option><option value="ALL">All statuses</option></select>
          <select aria-label="Filter supplier type" value={typeFilter} onChange={(e) => { setSupplierPage(1); setTypeFilter(e.target.value); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="ALL">All supplier types</option><option value="INDIVIDUAL">Individual</option><option value="KABADIWALA">Kabadiwala</option><option value="SCRAP_COLLECTOR">Scrap collector</option><option value="BUSINESS">Business</option><option value="THIRD_PARTY_DEALER">Third-party dealer</option></select>
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Supplier</th><th>Type</th><th>Purchases</th><th>Outstanding</th><th>Status</th><th>History</th><th></th></tr></thead><tbody className="divide-y divide-slate-100">{suppliers.map((supplier) => <tr key={supplier._id}><td className="py-3"><b>{supplier.name}</b><div className="text-xs text-slate-500">{supplier.businessName || supplier.phone || 'No contact recorded'}</div></td><td>{supplier.supplierType.replaceAll('_', ' ')}</td><td>{supplier.purchaseCount || 0}<div className="text-xs text-slate-500">{rupees(supplier.purchasedPaise)}</div></td><td className="font-semibold">{rupees(supplier.outstandingPaise)}</td><td>{supplier.status}</td><td><Button onClick={() => setHistorySupplierId(historySupplierId === supplier._id ? '' : supplier._id)} className="rounded-md border border-slate-200 px-2 py-1 text-xs">View</Button></td><td>{(admin?.role === 'SUPER_ADMIN' || admin?.role === 'YARD_MANAGER') && <Button disabled={busy} onClick={() => void toggleSupplier(supplier)} className="rounded-md border border-slate-200 px-2 py-1 text-xs">{supplier.status === 'ACTIVE' ? <><Archive size={13} className="mr-1 inline"/>Deactivate</> : 'Activate'}</Button>}</td></tr>)}</tbody></table>{suppliers.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No suppliers found for this Service Location.</p>}</div>
        <div className="mt-3 flex items-center justify-end gap-2 text-xs text-slate-600"><Button disabled={supplierPage <= 1 || busy} onClick={() => setSupplierPage((page) => Math.max(1, page - 1))} className="rounded border border-slate-200 px-2 py-1">Previous</Button><span>Page {supplierPage} of {Math.max(supplierPages, 1)}</span><Button disabled={supplierPage >= supplierPages || busy} onClick={() => setSupplierPage((page) => page + 1)} className="rounded border border-slate-200 px-2 py-1">Next</Button></div>
        {historySupplierId && <div className="mt-3 rounded-lg border border-slate-200 p-3"><h4 className="mb-2 text-sm font-bold">Purchase history · {suppliers.find((supplier) => supplier._id === historySupplierId)?.name}</h4><div className="space-y-2">{purchases.filter((purchase) => purchase.supplierId === historySupplierId).map((purchase) => <div key={purchase._id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2 text-sm"><span>{purchase.voucherNumber} · {purchase.paymentStatus}</span><b>{rupees(Number(purchase.grandTotalPaise ?? Math.round(purchase.grandTotalRupees * 100)))}</b></div>)}{purchases.filter((purchase) => purchase.supplierId === historySupplierId).length === 0 && <p className="text-xs text-slate-500">No recent purchases for this supplier.</p>}</div></div>}
      </div>
    </div>
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      {(admin?.role === 'SUPER_ADMIN' || admin?.role === 'YARD_MANAGER') && <form onSubmit={recordPayment} className="mb-5 grid gap-3 rounded-lg bg-slate-50 p-3 md:grid-cols-4">
        <label className="text-xs font-semibold text-slate-600">Purchase<select required value={purchaseId} onChange={(e) => { paymentRequestIdRef.current = null; setPurchaseId(e.target.value); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2"><option value="">Select outstanding purchase</option>{purchases.filter((purchase) => Number(purchase.grandTotalPaise ?? Math.round(purchase.grandTotalRupees * 100)) > Number(purchase.paidAmountPaise || 0) + Number(purchase.pendingPaymentPaise || 0)).map((purchase) => <option key={purchase._id} value={purchase._id}>{purchase.voucherNumber} · {purchase.sellerName} · {rupees(Number(purchase.grandTotalPaise ?? Math.round(purchase.grandTotalRupees * 100)) - Number(purchase.paidAmountPaise || 0) - Number(purchase.pendingPaymentPaise || 0))}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-600">Amount (₹)<input required type="number" min="0.01" step="0.01" value={paymentAmount} onChange={(e) => { paymentRequestIdRef.current = null; setPaymentAmount(e.target.value); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2"/></label>
        <label className="text-xs font-semibold text-slate-600">Method<select value={paymentMethod} onChange={(e) => { paymentRequestIdRef.current = null; setPaymentMethod(e.target.value); if (e.target.value === 'CASH') setPaymentReference(''); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2"><option value="CASH">Cash</option><option value="UPI_INSTANT">UPI</option><option value="NEFT_RTGS">Bank transfer</option></select></label>
        {paymentMethod !== 'CASH' && <label className="text-xs font-semibold text-slate-600">UPI / bank reference<input required minLength={3} maxLength={120} value={paymentReference} onChange={(e) => { paymentRequestIdRef.current = null; setPaymentReference(e.target.value); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2" /><span className="mt-1 block font-normal text-amber-700">Reference capture does not confirm receipt; payment remains pending reconciliation.</span></label>}
        <Button disabled={busy || selectedDivisionId === 'all'} className="self-end rounded-md bg-emerald-800 px-3 py-2 text-xs font-bold text-white">Record payment</Button>
      </form>}
      <h3 className="mb-3 font-bold text-slate-800">Recent purchase payments</h3>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Date</th><th>Method</th><th>Amount</th><th>Allocated purchases</th><th>Status</th><th>Reference</th><th></th></tr></thead><tbody className="divide-y divide-slate-100">{payments.map((payment) => <tr key={payment._id}><td className="py-3">{new Date(payment.createdAt).toLocaleString()}</td><td>{payment.paymentMethod}</td><td className="font-semibold">{rupees(payment.amountPaise)}</td><td>{payment.allocations?.map((allocation) => <div key={allocation.purchaseVoucherId} className="text-xs">{purchases.find((purchase) => purchase._id === allocation.purchaseVoucherId)?.voucherNumber || allocation.purchaseVoucherId.slice(-8)} · {rupees(allocation.amountPaise)}</div>) || '—'}</td><td>{payment.status === 'COMPLETED' ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={14}/>Reconciled</span> : <span className="inline-flex items-center gap-1 text-amber-700"><Clock3 size={14}/>{payment.status.replaceAll('_', ' ')}</span>}</td><td>{payment.reconciliationReference || payment.paymentReference || payment.reversalReference || '—'}</td><td className="flex gap-1"><Button disabled={busy} onClick={() => void showPaymentHistory(payment)} className="rounded-md border border-slate-200 px-2 py-1 text-xs">History</Button>{payment.status === 'PENDING_RECONCILIATION' && (admin?.role === 'SUPER_ADMIN' || admin?.role === 'ACCOUNTANT') && <Button disabled={busy} onClick={() => void reconcile(payment)} className="rounded-md bg-emerald-800 px-2 py-1 text-xs font-semibold text-white">Reconcile</Button>}{payment.status === 'COMPLETED' && (admin?.role === 'SUPER_ADMIN' || admin?.role === 'ACCOUNTANT') && <Button disabled={busy} onClick={() => void reversePayment(payment)} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Reverse / refund</Button>}</td></tr>)}</tbody></table>{payments.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No purchase payments recorded.</p>}{paymentHistory && <section className="m-3 rounded-lg border bg-slate-50 p-3"><h4 className="text-sm font-bold">Payment history · {paymentHistory.payment.paymentMethod} · {rupees(paymentHistory.payment.amountPaise)}</h4><p className="text-xs text-slate-600">{paymentHistory.payment.paymentReference || 'No original reference'} · {paymentHistory.payment.reconciliationReference || 'Not reconciled'} · {paymentHistory.payment.status}</p><ol className="mt-2 space-y-1">{paymentHistory.events.map((event, index) => <li key={`${event.action}-${event.createdAt}-${index}`} className="text-xs text-slate-700">{new Date(event.createdAt).toLocaleString()} · {event.action.replaceAll('_', ' ')} · {event.actorRole || 'Staff'} ({event.actorId})</li>)}{!paymentHistory.events.length && <li className="text-xs text-slate-500">No persisted payment audit events are available.</li>}</ol></section>}</div>
    </div>
  </section>;
}
