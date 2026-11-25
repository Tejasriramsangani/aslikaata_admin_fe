'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { Button, DialogSurface, StatusBadge } from '../../components/ui';
import { CustomerInsights, CustomerMetric } from '../../components/customers/CustomerInsights';
import { CustomerPickupComposer } from '../../components/customers/CustomerPickupComposer';
import { CustomerProfileEditor } from '../../components/customers/CustomerProfileEditor';
import { CustomerSupportPanel } from '../../components/customers/CustomerSupportPanel';
import { adminApiClient } from '../../lib/api-client';

interface Address { _id: string; line1: string; city: string; pincode: string; state?: string; isDefault?: boolean }
interface Customer { id: string; fullName: string | null; mobile: string; status: string; createdAt?: string; area?: string; pickupCount?: number }
interface PickupRow { _id: string; pickupCode: string; status: string; scheduledDate: string }
interface CustomerDetail extends Customer { email?: string | null; profileUpdatedAt?: string; addresses: Address[]; pickups: PickupRow[] }
interface CustomerPage { items: Customer[]; total: number; page: number; limit: number; summary: { total: number; active: number; withPickups: number; repeat: number; newInPeriod: number | null; openSupport: number } }
interface PickupHistory { items: PickupRow[]; total: number; page: number; limit: number }

const pickupStatuses = ['REQUESTED', 'SCHEDULED', 'ASSIGNED', 'ON_THE_WAY', 'ARRIVED', 'VERIFIED', 'IN_PROGRESS', 'MEASURED', 'SUMMARY_READY', 'CUSTOMER_CONFIRMED', 'PAYMENT_PENDING', 'SETTLED', 'OTP_VERIFIED', 'INVOICED', 'COMPLETED', 'CANCELLED', 'FAILED'];
const inputClass = 'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
const formatDate = (value?: string) => value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Unavailable';

export default function CustomersPage() {
  const router = useRouter();
  const sequence = useRef(0); const detailSequence = useRef(0);
  const [page, setPage] = useState(1); const [query, setQuery] = useState(''); const [status, setStatus] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [sort, setSort] = useState('newest');
  const [data, setData] = useState<CustomerPage | null>(null); const [customer, setCustomer] = useState<CustomerDetail | null>(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<PickupHistory | null>(null); const [historyPage, setHistoryPage] = useState(1); const [historyStatus, setHistoryStatus] = useState(''); const [historyDate, setHistoryDate] = useState('');

  const load = useCallback(async () => {
    const request = ++sequence.current; setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '15', q: query.trim(), status, from, to, sort });
      const result = await adminApiClient.get<CustomerPage>(`/admin/customer-reports?${params}`);
      if (request !== sequence.current) return;
      if (result.success) setData(result.data); else { setData(null); setError(result.error || 'Unable to load customers.'); }
    } catch { if (request === sequence.current) { setData(null); setError('Unable to load customers.'); } }
    finally { if (request === sequence.current) setLoading(false); }
  }, [page, query, status, from, to, sort]);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 250); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => {
    if (!customer) return;
    let active = true; const params = new URLSearchParams({ page: String(historyPage), limit: '10' });
    if (historyStatus) params.set('status', historyStatus); if (historyDate) params.set('date', historyDate);
    void adminApiClient.get<PickupHistory>(`/admin/customers/${encodeURIComponent(customer.id)}/pickups?${params}`).then((result) => {
      if (!active) return;
      if (result.success) setHistory(result.data); else { setHistory(null); setError(result.error || 'Unable to load pickup history.'); }
    }).catch(() => { if (active) setError('Unable to load pickup history.'); });
    return () => { active = false; };
  }, [customer, historyPage, historyStatus, historyDate]);

  const openCustomer = async (id: string) => {
    const request = ++detailSequence.current; setError('');
    const result = await adminApiClient.get<CustomerDetail>(`/admin/customers/${encodeURIComponent(id)}`);
    if (request !== detailSequence.current) return;
    if (result.success) { setHistory(null); setHistoryPage(1); setHistoryStatus(''); setHistoryDate(''); setCustomer(result.data); }
    else setError(result.error || 'Unable to load customer.');
  };
  const closeCustomer = () => { detailSequence.current += 1; setCustomer(null); setHistory(null); };
  const clearFilters = () => { setStatus(''); setFrom(''); setTo(''); setQuery(''); setSort('newest'); setPage(1); };
  const exportPage = () => {
    const cell = (value: unknown) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
    const csv = [['Customer ID', 'Name', 'Status', 'Pickups', 'Since'], ...(data?.items ?? []).map((item) => [item.id, item.fullName, item.status, item.pickupCount, item.createdAt])].map((row) => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'customers-current-page.csv'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return <AdminAppShell><div className="space-y-5">
    <header><h1 className="text-xl font-bold tracking-tight">Customer Management</h1><p className="mt-1 text-sm text-muted-foreground">Search customer accounts, review service history and manage supported operations.</p></header>
    <section aria-label="Customer summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"><CustomerMetric label="Matching customers" value={data?.summary.total} /><CustomerMetric label="Active accounts" value={data?.summary.active} /><CustomerMetric label="New in period" value={data?.summary.newInPeriod} /><CustomerMetric label="With pickups" value={data?.summary.withPickups} /><CustomerMetric label="Repeat requesters" value={data?.summary.repeat} /><CustomerMetric label="Open support" value={data?.summary.openSupport} /></section>
    <p className="text-xs text-muted-foreground">Summary values respect the directory filters. Repeat requesters have more than one pickup request.</p>
    <section className="panel p-3" aria-label="Customer filters"><div className="flex flex-wrap items-end gap-2"><label className="relative w-full max-w-xs text-xs text-muted-foreground">Search<input aria-label="Search customers" placeholder="Name, mobile or customer ID" maxLength={80} value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} className={`${inputClass} mt-1 w-full`} /></label><label className="text-xs text-muted-foreground">Account status<select className={`${inputClass} mt-1 block min-w-36`} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{['ACTIVE', 'SUSPENDED', 'DELETED'].map((item) => <option key={item}>{item}</option>)}</select></label><label className="text-xs text-muted-foreground">Registered from<input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className={`${inputClass} mt-1 block`} /></label><label className="text-xs text-muted-foreground">Registered through<input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className={`${inputClass} mt-1 block`} /></label><label className="text-xs text-muted-foreground">Sort<select aria-label="Sort customers" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }} className={`${inputClass} mt-1 block`}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option></select></label><Button variant="ghost" size="sm" onClick={clearFilters}>Clear</Button><Button variant="outline" size="sm" disabled={!data || loading} onClick={exportPage}>Export current page</Button></div><p className="mt-2 text-xs text-muted-foreground">Customer type and area filters are unavailable. Export is limited to the current filtered page and excludes contact details.</p></section>
    {error && <div role="alert" className="panel border-destructive/30 bg-danger-soft p-3 text-sm text-destructive">{error}</div>}
    <section className="panel overflow-hidden" aria-label="Customer directory"><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>{['Customer ID', 'Customer', 'Mobile', 'Area', 'Pickups', 'Since', 'Status', 'Action'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5 font-semibold">{label}</th>)}</tr></thead><tbody>{data?.items.map((item) => <tr key={item.id} className="border-t hover:bg-secondary/60"><td className="num whitespace-nowrap px-3 py-2.5 text-xs">{item.id}</td><td className="whitespace-nowrap px-3 py-2.5 font-medium">{item.fullName || 'Name not provided'}</td><td className="num whitespace-nowrap px-3 py-2.5">{item.mobile}</td><td className="whitespace-nowrap px-3 py-2.5">{item.area || 'Unavailable'}</td><td className="num px-3 py-2.5 text-right">{item.pickupCount ?? 'Unavailable'}</td><td className="whitespace-nowrap px-3 py-2.5">{formatDate(item.createdAt)}</td><td className="whitespace-nowrap px-3 py-2.5"><StatusBadge status={item.status}>{item.status}</StatusBadge></td><td className="whitespace-nowrap px-3 py-2.5"><Button variant="ghost" size="sm" onClick={() => void openCustomer(item.id)}>View</Button></td></tr>)}{!loading && !data?.items.length && <tr><td colSpan={8} className="p-10 text-center text-sm text-muted-foreground">No customers match the selected filters.</td></tr>}{loading && !data && <tr><td colSpan={8} className="p-10 text-center text-sm text-muted-foreground">Loading customers...</td></tr>}</tbody></table></div><footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground"><span>{loading ? 'Refreshing...' : data ? `${data.total} customers` : 'Customer count unavailable'}</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="num">Page {page}</span><Button variant="outline" size="sm" disabled={loading || !data || page * data.limit >= data.total} onClick={() => setPage((value) => value + 1)}>Next</Button></div></footer></section>

    {customer && <div className="fixed inset-0 z-50 flex justify-end bg-foreground/30" onClick={closeCustomer}><DialogSurface label="Customer details" onClose={closeCustomer} onClick={(event) => event.stopPropagation()} className="h-full w-full max-w-4xl overflow-y-auto border-l border-border bg-background shadow-sm"><header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b bg-card px-4 py-3 md:px-6"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-lg font-bold">{customer.fullName || 'Customer'}</h2><StatusBadge status={customer.status}>{customer.status}</StatusBadge></div><p className="num mt-1 text-xs text-muted-foreground">{customer.mobile}{customer.email ? ` · ${customer.email}` : ''}</p></div><Button variant="ghost" size="sm" onClick={closeCustomer}>Close</Button></header><div className="space-y-5 p-4 md:p-6"><section className="panel p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">Customer profile</h3><p className="mt-1 text-xs text-muted-foreground">Joined {formatDate(customer.createdAt)} · Customer ID <span className="num">{customer.id}</span></p></div><div className="flex flex-wrap gap-2"><CustomerPickupComposer customerId={customer.id} addresses={customer.addresses} onCreated={async (pickupCode) => { await openCustomer(customer.id); await load(); router.push(`/pickups?pickup=${encodeURIComponent(pickupCode)}`); }} /><CustomerSupportPanel id={customer.id} /></div></div><CustomerProfileEditor customer={customer} onSaved={async () => { await openCustomer(customer.id); await load(); }} /></section>
      <CustomerInsights key={customer.id} id={customer.id} />
      <section className="panel overflow-hidden"><div className="border-b p-3"><h3 className="text-sm font-semibold">Saved addresses</h3><p className="mt-1 text-xs text-muted-foreground">Verified addresses available for pickup creation.</p></div>{customer.addresses.length ? <div className="grid gap-2 p-3 sm:grid-cols-2">{customer.addresses.map((address) => <article key={address._id} className="rounded-md border border-border p-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">{address.line1}</p>{address.isDefault && <span className="ui-badge" data-tone="success">Default</span>}</div><p className="mt-1 text-xs text-muted-foreground">{[address.city, address.state, address.pincode].filter(Boolean).join(', ')}</p></article>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">No saved addresses.</p>}</section>
      <section className="panel overflow-hidden"><div className="flex flex-wrap items-end justify-between gap-3 border-b p-3"><div><h3 className="text-sm font-semibold">Pickup history</h3><p className="mt-1 text-xs text-muted-foreground">Open a pickup to view its timeline, assignment, weighing and settlement details.</p></div><div className="flex flex-wrap gap-2"><select aria-label="Filter pickup status" value={historyStatus} onChange={(event) => { setHistoryPage(1); setHistoryStatus(event.target.value); }} className={inputClass}><option value="">All statuses</option>{pickupStatuses.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select><input aria-label="Filter pickup date" type="date" value={historyDate} onChange={(event) => { setHistoryPage(1); setHistoryDate(event.target.value); }} className={inputClass} /></div></div>{history?.items.length ? <div className="divide-y">{history.items.map((pickup) => <Link key={pickup._id} href={`/pickups?pickup=${encodeURIComponent(pickup.pickupCode)}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm transition-colors hover:bg-secondary/60"><div><p className="num font-semibold text-primary">{pickup.pickupCode}</p><p className="mt-1 text-xs text-muted-foreground">Scheduled {pickup.scheduledDate || 'Unavailable'}</p></div><StatusBadge status={pickup.status}>{pickup.status.replaceAll('_', ' ')}</StatusBadge></Link>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">{history ? 'No pickups match the selected filters.' : 'Loading pickup history...'}</p>}<footer className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground"><span>{history?.total ?? 'Unavailable'} pickups</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={historyPage <= 1} onClick={() => setHistoryPage((value) => value - 1)}>Previous</Button><span className="num">Page {historyPage}</span><Button variant="outline" size="sm" disabled={!history || historyPage * history.limit >= history.total} onClick={() => setHistoryPage((value) => value + 1)}>Next</Button></div></footer></section>
    </div></DialogSurface></div>}
  </div></AdminAppShell>;
}
