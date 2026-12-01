'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminApiClient } from '../../lib/api-client';
import { Button, DialogSurface } from '../ui';

type Row = { pickupId: string; pickupCode: string; customerId: string; customerName?: string; employeeName?: string; serviceLocationId: string | null; completedAt: string; productNameSnapshot?: string; quantityGrams: number; pieceCount: number; unit: 'KG' | 'PIECE'; appliedUnitRatePaise?: number; paidPaise?: number; pickupStatus: string; settlementStatus?: string; settlementReference?: string; invoiceNumber?: string };
type Report = { summary: { completedPickups: number; uniqueCustomers: number; totalWeightGrams: number; totalPieces: number; totalPaidPaise: number; unvaluedLineCount?: number; averageRealizedRatePerKgPaise?: number | null; averageRealizedRatePerPiecePaise?: number | null; latestCollectionAt?: string | null }; serviceLocationBreakdown?: Array<{ serviceLocationId: string | null; completedPickups: number; totalWeightGrams: number; totalPieces: number; totalPaidPaise: number }>; items: Row[]; total: number; page: number; limit: number };
type Filters = { q: string; from: string; to: string; serviceLocationId: string; sort: string };
const emptyFilters: Filters = { q: '', from: '', to: '', serviceLocationId: '', sort: 'newest' };
const money = (paise?: number) => typeof paise === 'number' ? `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Unavailable';

export function ProductTransactionsDialog({ productId, productName, onClose }: { productId: string; productName: string; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Filters>(emptyFilters);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '15', sort: filters.sort });
    if (filters.q) params.set('q', filters.q);
    if (filters.from) params.set('from', new Date(`${filters.from}T00:00:00`).toISOString());
    if (filters.to) params.set('to', new Date(`${filters.to}T23:59:59.999`).toISOString());
    if (filters.serviceLocationId) params.set('serviceLocationId', filters.serviceLocationId);
    void adminApiClient.get<Report>(`/admin/catalog/products/${encodeURIComponent(productId)}/completed-transactions?${params}`).then((result) => {
      if (!active) return;
      if (result.success) { setReport(result.data); setError(''); }
      else { setReport(null); setError(result.error || 'Transaction history is unavailable.'); }
    });
    return () => { active = false; };
  }, [productId, page, filters]);
  return <DialogSurface label={`${productName} completed transactions`} onClose={onClose} className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto bg-card p-4">
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{productName} transactions</h2><p className="text-xs text-muted-foreground">Completed pickups and their saved product prices.</p></div><Button size="sm" variant="outline" onClick={onClose}>Close</Button></div>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {!report && !error && <p className="mt-4 text-sm">Loading transactions…</p>}
    <form className="mt-4 flex flex-wrap items-end gap-2 text-xs" onSubmit={(event) => { event.preventDefault(); setPage(1); setFilters({ ...draft, q: draft.q.trim(), serviceLocationId: draft.serviceLocationId.trim() }); }}>
      <label className="grid gap-1">Pickup ID<input className="rounded-md border bg-background px-2 py-2" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="Search pickup" /></label>
      <label className="grid gap-1">From<input className="rounded-md border bg-background px-2 py-2" type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
      <label className="grid gap-1">To<input className="rounded-md border bg-background px-2 py-2" type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
      <label className="grid gap-1">Service Location ID<input className="rounded-md border bg-background px-2 py-2" value={draft.serviceLocationId} onChange={(event) => setDraft({ ...draft, serviceLocationId: event.target.value })} placeholder="Optional location ID" /></label>
      <label className="grid gap-1">Sort<select className="rounded-md border bg-background px-2 py-2" value={draft.sort} onChange={(event) => setDraft({ ...draft, sort: event.target.value })}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="amountHigh">Amount high to low</option><option value="amountLow">Amount low to high</option></select></label>
      <Button size="sm" type="submit">Apply</Button>
      <Button size="sm" variant="outline" type="button" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); }}>Clear</Button>
    </form>
    {report && <><div className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{[
      ['Completed pickups', report.summary.completedPickups], ['Customers', report.summary.uniqueCustomers],
      ['Collected KG', `${(report.summary.totalWeightGrams / 1000).toLocaleString('en-IN')} kg`], ['Collected pieces', report.summary.totalPieces], ['Known product amounts', money(report.summary.totalPaidPaise)],
      ['Average / kg', report.summary.averageRealizedRatePerKgPaise == null ? 'Unavailable' : money(report.summary.averageRealizedRatePerKgPaise)],
      ['Average / pc', report.summary.averageRealizedRatePerPiecePaise == null ? 'Unavailable' : money(report.summary.averageRealizedRatePerPiecePaise)],
      ['Latest collection', report.summary.latestCollectionAt ? new Date(report.summary.latestCollectionAt).toLocaleString('en-IN') : 'Unavailable'],
    ].map(([label, value]) => <div key={label} className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{label}</p><strong>{value}</strong></div>)}</div>
      {!!report.summary.unvaluedLineCount && <p className="mt-2 text-xs text-amber-800">{report.summary.unvaluedLineCount} legacy line items have no saved product amount. Totals include only known amounts; average rates are unavailable.</p>}
      {!!report.serviceLocationBreakdown?.length && <details className="mt-3 text-xs"><summary className="cursor-pointer font-semibold">Service Location breakdown</summary><div className="mt-2 grid gap-1">{report.serviceLocationBreakdown.map((location) => <div className="rounded border p-2" key={location.serviceLocationId || 'unknown'}>{location.serviceLocationId || 'Unknown location'} · {location.completedPickups} pickups · {(location.totalWeightGrams / 1000).toLocaleString('en-IN')} kg · {location.totalPieces} pcs · {money(location.totalPaidPaise)}</div>)}</div></details>}
      <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground">{['Completed', 'Pickup', 'Customer', 'Service Location', 'Employee', 'Product', 'Quantity', 'Applied rate', 'Product amount', 'Payment', 'Pickup status'].map((value) => <th className="whitespace-nowrap p-2" key={value}>{value}</th>)}</tr></thead><tbody>{report.items.map((row) => <tr className="border-t" key={`${row.pickupId}-${row.unit}-${row.productNameSnapshot || ''}`}><td className="whitespace-nowrap p-2">{row.completedAt ? new Date(row.completedAt).toLocaleString('en-IN') : 'Unavailable'}</td><td className="p-2"><Link className="font-semibold text-primary underline" href={`/pickups?pickup=${encodeURIComponent(row.pickupCode)}`}>{row.pickupCode}</Link></td><td className="p-2">{row.customerName || row.customerId}</td><td className="p-2">{row.serviceLocationId || 'Unavailable'}</td><td className="p-2">{row.employeeName || 'Unavailable'}</td><td className="p-2">{row.productNameSnapshot || productName}</td><td className="whitespace-nowrap p-2">{row.unit === 'PIECE' ? `${row.pieceCount} pcs` : `${(row.quantityGrams / 1000).toLocaleString('en-IN')} kg`}</td><td className="whitespace-nowrap p-2">{money(row.appliedUnitRatePaise)}/{row.unit === 'PIECE' ? 'pc' : 'kg'}</td><td className="whitespace-nowrap p-2">{money(row.paidPaise)}</td><td className="p-2">{row.settlementStatus || 'Unavailable'}{row.settlementReference ? <span className="block text-xs text-muted-foreground">{row.settlementReference}</span> : null}{row.invoiceNumber ? <span className="block text-xs text-muted-foreground">{row.invoiceNumber}</span> : null}</td><td className="p-2">{row.pickupStatus}</td></tr>)}</tbody></table>{!report.items.length && <p className="p-5 text-sm text-muted-foreground">No completed transactions for this product.</p>}</div>
      <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="self-center text-xs">Page {page}</span><Button size="sm" variant="outline" disabled={page * report.limit >= report.total} onClick={() => setPage(page + 1)}>Next</Button></div>
    </>}
  </DialogSurface>;
}
