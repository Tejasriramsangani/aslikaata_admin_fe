'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient, type ApiResponse } from '../../lib/api-client';
import { Button, DialogSurface, Skeleton, StatusBadge } from '../ui';
import type { EmployeeAvailabilityReport } from '../workforce/EmployeeAvailabilityPanel';
import { PickupActivityTimelineModal } from './PickupActivityTimelineModal';

const STATUSES = ['REQUESTED', 'SCHEDULED', 'ASSIGNED', 'ON_THE_WAY', 'ARRIVED', 'VERIFIED', 'IN_PROGRESS', 'MEASURED', 'SUMMARY_READY', 'CUSTOMER_CONFIRMED', 'PAYMENT_PENDING', 'SETTLED', 'OTP_VERIFIED', 'INVOICED', 'COMPLETED', 'CANCELLED', 'FAILED'] as const;
type PickupStatus = typeof STATUSES[number];
type ColumnKey = 'REQUEST' | 'ONGOING' | 'COMPLETED' | 'CANCELLED';
const COLUMNS: Array<{ key: ColumnKey; label: string }> = [{ key: 'REQUEST', label: 'Request' }, { key: 'ONGOING', label: 'Ongoing' }, { key: 'COMPLETED', label: 'Completed' }, { key: 'CANCELLED', label: 'Cancelled' }];
const REQUEST = new Set<PickupStatus>(['REQUESTED', 'SCHEDULED', 'ASSIGNED']);
const ONGOING = new Set<PickupStatus>(['ON_THE_WAY', 'ARRIVED', 'VERIFIED', 'IN_PROGRESS', 'MEASURED', 'SUMMARY_READY', 'CUSTOMER_CONFIRMED', 'PAYMENT_PENDING', 'SETTLED', 'OTP_VERIFIED', 'INVOICED']);
const ACTIVE_STAGES: PickupStatus[] = ['ASSIGNED', 'ON_THE_WAY', 'ARRIVED', 'VERIFIED', 'IN_PROGRESS', 'MEASURED', 'SUMMARY_READY', 'CUSTOMER_CONFIRMED', 'PAYMENT_PENDING', 'SETTLED', 'OTP_VERIFIED', 'INVOICED'];

interface PickupSummary {
  _id: string; pickupCode: string; status: PickupStatus; pickupSize?: 'SMALL' | 'LARGE' | null; scheduledDate: string;
  timeSlotSnapshot?: { displayLabel?: string }; estimatedWeightSnapshot?: { displayLabel?: string };
  addressSnapshot?: { line1?: string; city?: string; pincode?: string }; assignment?: { employeeName?: string } | null;
}
interface PickupPage { items: PickupSummary[]; total: number; page: number; limit: number }
interface PickupDetails extends PickupSummary {
  preparation?: { tools?: string[]; remarks?: string };
  customerId?: string; createdAt?: string; timeSlotId?: string; settlementPreference?: string;
  addressSnapshot?: { line1?: string; line2?: string; city?: string; state?: string; pincode?: string; landmark?: string };
  categories?: Array<{ _id?: string; name?: string } | string>;
  assignment?: { employeeName?: string; employeeProfileId?: string; employeeCode?: string; vehicleType?: string; vehicleNumber?: string; assignedAt?: string } | null;
  timestamps?: Record<string, string | null | undefined>;
  items?: Array<{ productName?: string; categoryId?: string; unit?: string; pricingModel?: string; pieceCount?: number; netWeightGrams?: number; ratePerKgSnapshot?: number; appliedUnitRatePaise?: number; amount?: number }>;
  totals?: { netWeightGrams?: number; totalPieceCount?: number; totalAmount?: number }; closure?: { reason?: string; notes?: string; closedBy?: string };
}
interface Activity { events: Array<{ _id: string; toStatus: string; occurredAt: string }>; items: Array<{ categoryId: string; netWeightGrams: number }>; totals: { netWeightGrams?: number } }
interface Payment { settlement: { status: string; type: string; amount: number; settledAt?: string; receiptNumber?: string } | null }
interface History { items: Array<{ _id: string; toStatus: string; occurredAt: string; payload?: { employeeName?: string; employeeCode?: string; action?: string; reason?: string } }> }
interface Counts { requested: number | null; completedToday: number | null; cancelledToday: number | null }

const words = (value: string) => value.replaceAll('_', ' ');
const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const when = (value?: string | null) => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Data unavailable';
const money = (paise?: number) => Number.isFinite(paise) ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((paise ?? 0) / 100) : 'Data unavailable';
const columnFor = (status: PickupStatus): ColumnKey => REQUEST.has(status) ? 'REQUEST' : ONGOING.has(status) ? 'ONGOING' : status === 'COMPLETED' ? 'COMPLETED' : 'CANCELLED';

function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return <div className="panel p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="num mt-1.5 text-2xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{hint}</p></div>;
}

function PickupCard({ pickup, onOpen, canAssign }: { pickup: PickupSummary; onOpen: (pickup: PickupSummary) => void; canAssign: boolean }) {
  const column = columnFor(pickup.status);
  const overdue = ['REQUEST', 'ONGOING'].includes(column) && pickup.scheduledDate < todayIst();
  const stage = ACTIVE_STAGES.indexOf(pickup.status);
  return <article className="rounded-md border border-border bg-card p-3 transition-colors hover:border-primary">
    <button type="button" onClick={() => onOpen(pickup)} className="w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
      <div className="flex items-start justify-between gap-2"><span className="num text-sm font-semibold">{pickup.pickupCode}</span><StatusBadge status={pickup.status}>{words(pickup.status)}</StatusBadge></div>
      <div className="mt-3 space-y-2 text-xs"><div><p className="text-muted-foreground">Customer</p><p className="font-medium">Available in details</p></div><div><p className="text-muted-foreground">Location</p><p className="line-clamp-2">{[pickup.addressSnapshot?.line1, pickup.addressSnapshot?.city].filter(Boolean).join(', ') || 'Data unavailable'}</p></div><div className="flex justify-between gap-3"><div><p className="text-muted-foreground">Schedule</p><p className="num">{pickup.scheduledDate || 'Unavailable'}</p><p>{pickup.timeSlotSnapshot?.displayLabel || 'Time unavailable'}</p></div>{overdue && <span className="ui-badge self-start" data-tone="error">Overdue</span>}</div><div><p className="text-muted-foreground">Material / estimate</p><p>Materials unavailable · {pickup.estimatedWeightSnapshot?.displayLabel || 'weight unavailable'}</p></div><div><p className="text-muted-foreground">Employee</p><p className="font-medium">{pickup.assignment?.employeeName || 'Unassigned'}</p></div></div>
      {column === 'ONGOING' && <div className="mt-3 border-t pt-2"><p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Verified stage</p><p className="mt-1 text-xs font-semibold text-primary">{stage >= 0 ? `${stage + 1}. ` : ''}{words(pickup.status)}</p></div>}
      {column === 'COMPLETED' && <p className="mt-3 border-t pt-2 text-xs text-muted-foreground">Completion, collection and payment details in drawer.</p>}
      {column === 'CANCELLED' && <p className="mt-3 border-t pt-2 text-xs text-muted-foreground">Reason and terminal timestamp in drawer.</p>}
    </button><div className="mt-3 flex items-center border-t pt-2"><button type="button" onClick={() => onOpen(pickup)} className="text-xs font-semibold text-primary hover:underline">View details</button>{canAssign && column === 'REQUEST' && !pickup.assignment?.employeeName && <Link href={`/dispatch?pickup=${encodeURIComponent(pickup.pickupCode)}`} className="ml-auto text-xs font-semibold text-primary hover:underline">Assign employee</Link>}</div>
  </article>;
}

function BoardColumn({ column, items, loading, onOpen, canAssign }: { column: { key: ColumnKey; label: string }; items: PickupSummary[]; loading: boolean; onOpen: (pickup: PickupSummary) => void; canAssign: boolean }) {
  return <section className="panel flex min-h-[28rem] min-w-0 flex-col overflow-hidden"><header className="flex items-center justify-between border-b bg-muted/60 px-3 py-2.5"><h2 className="text-xs font-semibold uppercase tracking-wide">{column.label}</h2><span className="num rounded-md bg-card px-2 py-0.5 text-xs">{items.length}</span></header><div className="flex max-h-[65vh] flex-1 flex-col gap-2 overflow-y-auto p-2">{loading ? Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-52" />) : items.length ? items.map((pickup) => <PickupCard key={pickup._id} pickup={pickup} onOpen={onOpen} canAssign={canAssign} />) : <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">No {column.label.toLowerCase()} pickups on this page.</div>}</div></section>;
}

export function PickupKanbanScreen() {
  const { admin } = useAdminAuth();
  const adminRole = admin?.role;
  const [query, setQuery] = useState(''); const [status, setStatus] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [page, setPage] = useState(1);
  useEffect(() => { let active = true; const code = new URLSearchParams(window.location.search).get('pickup'); if (code) void Promise.resolve().then(() => { if (active) setQuery(code); }); return () => { active = false; }; }, []);
  const [data, setData] = useState<PickupPage | null>(null); const [counts, setCounts] = useState<Counts>({ requested: null, completedToday: null, cancelledToday: null });
  const [activeColumn, setActiveColumn] = useState<ColumnKey>('REQUEST'); const [loading, setLoading] = useState(false); const [error, setError] = useState(''); const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [selected, setSelected] = useState<PickupDetails | null>(null); const [detailsLoading, setDetailsLoading] = useState(false); const [activity, setActivity] = useState<Activity | null>(null); const [payment, setPayment] = useState<Payment | null>(null); const [history, setHistory] = useState<History | null>(null); const [detailsError, setDetailsError] = useState('');
  const [timelinePickupId, setTimelinePickupId] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState({ assignment: false, unassignment: false, reassignment: false }); const [employees, setEmployees] = useState<Array<{ _id: string; fullName: string; employeeCode?: string }>>([]);
  const [replacement, setReplacement] = useState(''); const [reason, setReason] = useState(''); const [cancelReason, setCancelReason] = useState(''); const [rescheduleDate, setRescheduleDate] = useState(''); const [actionBusy, setActionBusy] = useState(false);
  const [replacementAvailability, setReplacementAvailability] = useState<EmployeeAvailabilityReport | null>(null);
  const [replacementAvailabilityLoading, setReplacementAvailabilityLoading] = useState(false);
  const [replacementAvailabilityError, setReplacementAvailabilityError] = useState('');
  const requestId = useRef(0); const exactDate = from && to && from === to ? from : ''; const unsupportedRange = Boolean((from || to) && (!from || !to || from !== to));

  useEffect(() => {
    if (!replacement || !selected?.scheduledDate) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setReplacementAvailabilityLoading(true);
      void adminApiClient.get<EmployeeAvailabilityReport>(
        `/admin/employees/${encodeURIComponent(replacement)}/availability?date=${encodeURIComponent(selected.scheduledDate)}&excludePickupId=${encodeURIComponent(selected._id)}`
      ).then((res) => {
        if (!active) return;
        setReplacementAvailabilityLoading(false);
        if (res.success) {
          setReplacementAvailability(res.data);
          setReplacementAvailabilityError('');
        } else {
          setReplacementAvailability(null);
          setReplacementAvailabilityError(res.error || 'Failed to verify availability');
        }
      });
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [replacement, selected?._id, selected?.scheduledDate]);

  const replacementSlot = replacementAvailability?.slots.find((s) => s.id === selected?.timeSlotId);

  const makeParams = useCallback((overrides?: { status?: string; date?: string; limit?: string; page?: string }) => { const value = new URLSearchParams({ page: overrides?.page ?? String(page), limit: overrides?.limit ?? '40' }); if (query.trim()) value.set('q', query.trim()); const nextStatus = overrides?.status ?? status; const nextDate = overrides?.date ?? exactDate; if (nextStatus) value.set('status', nextStatus); if (nextDate) value.set('date', nextDate); return value; }, [page, query, status, exactDate]);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    if (unsupportedRange) { setError('The current API supports one scheduled date, not a range. Choose the same From and To date or clear the dates.'); setData(null); return; }
    setLoading(true); setError('');
    try { const today = todayIst(); const [board, requested, completed, cancelled] = await Promise.all([
      adminApiClient.get<PickupPage>(`/admin/pickups/search?${makeParams()}`),
      adminApiClient.get<PickupPage>(`/admin/pickups/search?${makeParams({ status: 'REQUESTED', limit: '1', page: '1' })}`),
      adminApiClient.get<PickupPage>(`/admin/pickups/search?${makeParams({ status: 'COMPLETED', date: today, limit: '1', page: '1' })}`),
      adminApiClient.get<PickupPage>(`/admin/pickups/search?${makeParams({ status: 'CANCELLED', date: today, limit: '1', page: '1' })}`),
    ]); if (id !== requestId.current) return; if (!board.success) throw new Error(board.error || 'Unable to load pickups.'); setData(board.data); setCounts({ requested: requested.success ? requested.data.total : null, completedToday: completed.success ? completed.data.total : null, cancelledToday: cancelled.success ? cancelled.data.total : null }); setLastUpdated(new Date()); }
    catch (caught) { if (id === requestId.current) { setData(null); setError(caught instanceof Error ? caught.message : 'Unable to load pickups.'); } }
    finally { if (id === requestId.current) setLoading(false); }
  }, [makeParams, unsupportedRange]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 250); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { if (admin?.role !== 'SUPER_ADMIN' && admin?.role !== 'DISPATCHER') return; let active = true; void Promise.all([adminApiClient.get<{ assignment: boolean; unassignment: boolean; reassignment: boolean }>('/admin/dispatch/capabilities'), adminApiClient.get<Array<{ _id: string; fullName: string; employeeCode?: string }>>('/admin/employees?status=APPROVED')]).then(([caps, staff]) => { if (!active) return; if (caps.success) setCapabilities(caps.data); setEmployees(staff.success && Array.isArray(staff.data) ? staff.data : []); }); return () => { active = false; }; }, [admin?.role]);

  const openPickup = useCallback(async (pickup: PickupSummary) => {
    setDetailsLoading(true); setDetailsError(''); setActivity(null); setPayment(null); setHistory(null); setReplacement(''); setReplacementAvailability(null); setReplacementAvailabilityError(''); setReason(''); setCancelReason(''); setRescheduleDate(pickup.scheduledDate);
    try { const detail = await adminApiClient.get<PickupDetails>(`/pickups/${encodeURIComponent(pickup._id)}`); if (!detail.success) throw new Error(detail.error || 'Unable to load details.'); setSelected(detail.data); const id = encodeURIComponent(pickup._id); const work: Array<Promise<void>> = [adminApiClient.get<Activity>(`/admin/pickups/${id}/activity`).then((response) => { if (response.success) setActivity(response.data); }), adminApiClient.get<History>(`/admin/pickups/${id}/assignment-history`).then((response) => { if (response.success) setHistory(response.data); })]; if (adminRole === 'SUPER_ADMIN') work.push(adminApiClient.get<Payment>(`/admin/pickups/${id}/payment`).then((response) => { if (response.success) setPayment(response.data); })); await Promise.all(work); }
    catch (caught) { setDetailsError(caught instanceof Error ? caught.message : 'Unable to load details.'); } finally { setDetailsLoading(false); }
  }, [adminRole]);
  useEffect(() => {
    const pickupCode = new URLSearchParams(window.location.search).get('pickup');
    if (!pickupCode) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const result = await adminApiClient.get<PickupPage>(`/admin/pickups/search?${new URLSearchParams({ q: pickupCode, page: '1', limit: '1' })}`);
      if (!active) return;
      const match = result.success ? result.data.items[0] : undefined;
      if (match) {
        await openPickup(match);
      } else {
        setDetailsError(result.success ? 'Pickup not found.' : result.error || 'Unable to open pickup.');
      }
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [openPickup]);
  const refreshSelected = async () => { if (!selected) return; const response = await adminApiClient.get<PickupDetails>(`/pickups/${encodeURIComponent(selected._id)}`); if (response.success) setSelected(response.data); await load(); };
  const mutate = async (request: () => Promise<ApiResponse<unknown>>) => { setActionBusy(true); setDetailsError(''); try { const result = await request(); if (!result.success) throw new Error(result.error || 'Action failed.'); await refreshSelected(); } catch (caught) { setDetailsError(caught instanceof Error ? caught.message : 'Action failed.'); } finally { setActionBusy(false); } };

  const canWrite = admin?.role === 'SUPER_ADMIN' || admin?.role === 'DISPATCHER';
  const grouped = useMemo(() => Object.fromEntries(COLUMNS.map((column) => [column.key, data?.items.filter((pickup) => columnFor(pickup.status) === column.key) ?? []])) as Record<ColumnKey, PickupSummary[]>, [data]);
  const clear = () => { setQuery(''); setStatus(''); setFrom(''); setTo(''); setPage(1); };
  const close = () => { setSelected(null); setActivity(null); setPayment(null); setHistory(null); setReplacement(''); setReplacementAvailability(null); setReplacementAvailabilityError(''); setReason(''); setDetailsError(''); };
  const terminal = selected && ['COMPLETED', 'CANCELLED', 'FAILED'].includes(selected.status);
  const cancellable = selected && ['REQUESTED', 'SCHEDULED', 'ASSIGNED', 'ON_THE_WAY', 'ARRIVED'].includes(selected.status);
  const reschedulable = selected && !['ON_THE_WAY', 'ARRIVED', 'VERIFIED', 'IN_PROGRESS', 'CUSTOMER_CONFIRMED', 'SETTLED', 'COMPLETED', 'CANCELLED', 'FAILED'].includes(selected.status);

  return <div className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-xl font-bold tracking-tight">Pickup Management</h1><p className="mt-1 text-sm text-muted-foreground">Manage requests, assignments and collection progress in one place.</p><p className="mt-1 text-xs text-muted-foreground">{lastUpdated ? `Last updated ${lastUpdated.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : 'Not refreshed yet'}</p></div><Button variant="outline" size="sm" loading={loading} onClick={() => void load()} leadingIcon={<RefreshCw />}>Refresh</Button></header>
    <section className="grid grid-cols-2 gap-3 md:grid-cols-5"><Stat label="Total Requests" value={data?.total ?? (loading ? '…' : 'Unavailable')} hint="Matching server filters" /><Stat label="New Requests" value={counts.requested ?? 'Unavailable'} hint="REQUESTED · supported filters" /><Stat label="Ongoing Pickups" value={grouped.ONGOING.length} hint="Current page; global grouped count unavailable" /><Stat label="Completed Today" value={counts.completedToday ?? 'Unavailable'} hint="Scheduled today · current COMPLETED" /><Stat label="Cancelled Today" value={counts.cancelledToday ?? 'Unavailable'} hint="Scheduled today · current CANCELLED" /></section>
    <section className="panel p-3"><div className="flex flex-wrap items-end gap-2"><label className="relative w-full max-w-xs text-xs text-muted-foreground">Pickup ID<span className="relative mt-1 block"><Search className="absolute left-2.5 top-2.5 size-4" /><input aria-label="Search pickup ID" maxLength={80} value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} placeholder="Search pickup ID" className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm" /></span></label>{[['From', from, setFrom], ['To', to, setTo]].map(([label, value, setter]) => <label key={String(label)} className="text-xs text-muted-foreground">{String(label)}<input aria-label={`Scheduled date ${String(label).toLowerCase()}`} type="date" value={String(value)} onChange={(event) => { setPage(1); (setter as (value: string) => void)(event.target.value); }} className="mt-1 block h-9 rounded-md border border-input bg-background px-2 text-sm" /></label>)}<label className="text-xs text-muted-foreground">Status<select aria-label="Pickup status" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} className="mt-1 block h-9 min-w-40 rounded-md border border-input bg-background px-2 text-sm"><option value="">All statuses</option>{STATUSES.map((item) => <option key={item}>{item}</option>)}</select></label>{['Employee', 'Service location'].map((label) => <label key={label} className="text-xs text-muted-foreground">{label}<select aria-label={`${label} filter unavailable`} disabled className="mt-1 block h-9 min-w-40 rounded-md border border-input bg-background px-2 text-sm"><option>Reporting integration required</option></select></label>)}<Button variant="ghost" size="sm" onClick={clear} leadingIcon={<X />}>Clear filters</Button></div><p className="mt-2 text-xs text-muted-foreground">Customer search, true date ranges, employee and location filters are absent from the paginated API. A single scheduled day works when From and To match.</p></section>
    {error && <div role="alert" className="panel border-destructive/30 bg-danger-soft p-4 text-sm text-destructive"><p>{error}</p><Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>Retry</Button></div>}
    <nav className="grid grid-cols-4 gap-1 rounded-md border bg-card p-1 md:hidden">{COLUMNS.map((column) => <button key={column.key} onClick={() => setActiveColumn(column.key)} className={`rounded-md px-1 py-2 text-xs font-medium ${activeColumn === column.key ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground'}`}>{column.label}<span className="num ml-1">{grouped[column.key].length}</span></button>)}</nav>
    <div className="md:hidden"><BoardColumn column={COLUMNS.find((item) => item.key === activeColumn) ?? COLUMNS[0]} items={grouped[activeColumn]} loading={loading} onOpen={openPickup} canAssign={canWrite && capabilities.assignment} /></div>
    <div className="hidden gap-3 overflow-x-auto pb-2 md:flex xl:grid xl:grid-cols-4">{COLUMNS.map((column) => <div key={column.key} className="w-[19rem] shrink-0 xl:w-auto"><BoardColumn column={column} items={grouped[column.key]} loading={loading} onOpen={openPickup} canAssign={canWrite && capabilities.assignment} /></div>)}</div>
    <footer className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground"><span>{data ? `${data.items.length} on page · ${data.total} matching` : 'No page loaded'}</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="num">Page {page}</span><Button variant="outline" size="sm" disabled={loading || !data || page * data.limit >= data.total} onClick={() => setPage((value) => value + 1)}>Next</Button></div></footer>

    {(selected || detailsLoading || detailsError) && <div className="fixed inset-0 z-50 flex justify-end bg-foreground/40" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><DialogSurface label="Pickup details" onClose={close} className="h-full w-full max-w-xl overflow-y-auto border-l border-border bg-card p-5 shadow-sm"><div className="flex justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-muted-foreground">Pickup details</p><h2 className="num mt-1 text-xl font-bold">{selected?.pickupCode ?? 'Loading…'}</h2></div><button onClick={close} aria-label="Close details" className="rounded-md p-2 hover:bg-muted"><X /></button></div>{detailsLoading && !selected ? <div className="mt-6 space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /><Skeleton className="h-32" /></div> : selected && <div className="mt-5 space-y-4">
      {detailsError && <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-destructive">{detailsError}</p>}
      <section className="rounded-md border p-3"><div className="flex justify-between"><h3 className="text-sm font-semibold">Customer information</h3><StatusBadge status={selected.status}>{words(selected.status)}</StatusBadge></div><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><Info label="Customer" value={selected.customerId ? `Customer ${selected.customerId}` : 'Data unavailable'} /><Info label="Mobile" value="Not exposed for this role" /><Info wide label="Pickup address" value={[selected.addressSnapshot?.line1, selected.addressSnapshot?.line2, selected.addressSnapshot?.city, selected.addressSnapshot?.state, selected.addressSnapshot?.pincode].filter(Boolean).join(', ') || 'Data unavailable'} />{selected.addressSnapshot?.landmark && <Info wide label="Landmark" value={selected.addressSnapshot.landmark} />}</dl></section>
      <section className="rounded-md border p-3"><h3 className="text-sm font-semibold">Pickup information</h3><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><Info label="Scrap size" value={selected.pickupSize === 'SMALL' ? 'Small / Our Rider' : selected.pickupSize === 'LARGE' ? 'Large / Our Mini Truck' : 'Not specified'} /><Info wide label="Pickup requirements" value={selected.preparation?.tools?.join(', ') || 'No special tools requested'} /><Info wide label="Customer remarks" value={selected.preparation?.remarks || 'No remarks'} /><Info label="Requested materials" value={selected.categories?.map((item) => typeof item === 'string' ? item : item.name ?? item._id).join(', ') || 'Data unavailable'} /><Info label="Estimated quantity" value={selected.estimatedWeightSnapshot?.displayLabel || 'Data unavailable'} /><Info label="Requested" value={when(selected.createdAt ?? selected.timestamps?.requestedAt)} /><Info label="Scheduled" value={`${selected.scheduledDate} · ${selected.timeSlotSnapshot?.displayLabel || 'time unavailable'}`} /></dl></section>
      <section className="rounded-md border p-3"><h3 className="text-sm font-semibold">Assignment</h3><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><Info label="Employee" value={selected.assignment?.employeeName || 'Unassigned'} /><Info label="Vehicle" value={[selected.assignment?.vehicleType, selected.assignment?.vehicleNumber].filter(Boolean).join(' · ') || 'Data unavailable'} /><Info label="Assigned at" value={when(selected.assignment?.assignedAt ?? selected.timestamps?.assignedAt)} /><Info label="Assignment status" value={selected.assignment ? 'Assigned' : 'Unassigned'} /></dl>{history?.items.slice(0, 5).map((entry) => <p key={entry._id} className="mt-2 text-xs text-muted-foreground">{when(entry.occurredAt)} · {entry.payload?.action || entry.toStatus} {entry.payload?.employeeName || entry.payload?.employeeCode || ''}</p>)}</section>
      <section className="rounded-md border p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Operational progress</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setTimelinePickupId(selected._id)}
            className="text-xs font-bold"
          >
            Full Timeline & Audit ↗
          </Button>
        </div>
        <p className="mt-2 text-sm font-medium text-primary">Current stage: {words(selected.status)}</p>
        {activity?.events.length ? <ol className="mt-3 space-y-2 border-l pl-3">{activity.events.map((event) => <li key={event._id} className="text-xs"><b>{words(event.toStatus)}</b><span className="ml-2 text-muted-foreground">{when(event.occurredAt)}</span></li>)}</ol> : <p className="mt-2 text-xs text-muted-foreground">No recorded progress events available.</p>}
      </section>
      {(selected.items?.length || activity?.items.length || selected.status === 'COMPLETED') && <section className="rounded-md border p-3"><h3 className="text-sm font-semibold">Collection details</h3><p className="mt-2 text-sm">Net weight: <b className="num">{Number.isFinite(selected.totals?.netWeightGrams ?? activity?.totals.netWeightGrams) ? `${((selected.totals?.netWeightGrams ?? activity?.totals.netWeightGrams ?? 0) / 1000).toLocaleString('en-IN')} kg` : 'Data unavailable'}</b> · Total pieces: <b className="num">{selected.totals?.totalPieceCount ?? selected.items?.reduce((sum, item) => sum + (item.unit === 'PIECE' ? item.pieceCount || 0 : 0), 0) ?? 0}</b></p>{selected.items?.map((item, index) => { const piece = item.unit === 'PIECE' || item.pricingModel?.includes('PIECE'); const rate = item.appliedUnitRatePaise ?? item.ratePerKgSnapshot; return <div key={`${item.productName ?? item.categoryId}-${index}`} className="mt-2 grid grid-cols-2 gap-2 border-t pt-2 text-xs"><span>{item.productName || item.categoryId || 'Material'}</span><span className="num text-right">{piece ? `${item.pieceCount || 0} pcs` : `${(item.netWeightGrams ?? 0) / 1000} kg`} · {Number.isFinite(rate) ? `${money(rate)}/${piece ? 'piece' : 'kg'}` : 'rate unavailable'} · {money(item.amount)}</span></div>;})}<p className="mt-3 text-sm">Final amount: <b className="num">{money(selected.totals?.totalAmount)}</b></p></section>}
      {(admin?.role === 'SUPER_ADMIN' || ['PAYMENT_PENDING', 'SETTLED', 'COMPLETED'].includes(selected.status)) && <section className="rounded-md border p-3"><h3 className="text-sm font-semibold">Payment</h3>{payment?.settlement ? <dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><Info label="Status" value={words(payment.settlement.status)} /><Info label="Method" value={words(payment.settlement.type)} /><Info label="Amount" value={money(payment.settlement.amount)} /><Info label="Reference" value={payment.settlement.receiptNumber || 'Data unavailable'} /></dl> : <p className="mt-2 text-sm text-muted-foreground">Payment details unavailable for this role or record.</p>}</section>}
      {['CANCELLED', 'FAILED'].includes(selected.status) && <section className="rounded-md border border-destructive/30 bg-danger-soft p-3"><h3 className="text-sm font-semibold">{selected.status === 'FAILED' ? 'Failure' : 'Cancellation'}</h3><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><Info label="Reason" value={selected.closure?.reason || 'Data unavailable'} /><Info label="Timestamp" value={when(selected.status === 'FAILED' ? selected.timestamps?.failedAt : selected.timestamps?.cancelledAt)} /><Info label="Closed by" value={selected.closure?.closedBy || 'Data unavailable'} /></dl></section>}
      {canWrite && !terminal && <section className="rounded-md border p-3"><h3 className="text-sm font-semibold">Authorized actions</h3><div className="mt-3 flex flex-wrap gap-2">{capabilities.assignment && REQUEST.has(selected.status) && !selected.assignment && <Link href={`/dispatch?pickup=${encodeURIComponent(selected.pickupCode)}`} className="ui-button" data-variant="primary" data-size="sm">Assign employee</Link>}{capabilities.unassignment && selected.status === 'ASSIGNED' && <Button variant="outline" size="sm" loading={actionBusy} onClick={() => { const value = window.prompt('Reason for removing the assignment:'); if (value?.trim()) void mutate(() => adminApiClient.post(`/admin/pickups/${encodeURIComponent(selected._id)}/unassign`, { reason: value.trim() })); }}>Remove assignment</Button>}</div>
        {capabilities.reassignment && selected.status === 'ASSIGNED' && <div className="mt-3 grid gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Quick Reassignment</span>
            <Link href={`/dispatch?tab=assigned&pickup=${encodeURIComponent(selected.pickupCode)}`} className="text-xs font-semibold text-primary hover:underline">
              Open in Dispatch Console →
            </Link>
          </div>
          <select aria-label="Replacement employee" value={replacement} onChange={(event) => { setReplacement(event.target.value); setReplacementAvailability(null); setReplacementAvailabilityError(''); }} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">Choose replacement employee</option>
            {employees.filter((employee) => employee._id !== selected.assignment?.employeeProfileId).map((employee) => (
              <option key={employee._id} value={employee._id}>{employee.fullName} {employee.employeeCode ? `(${employee.employeeCode})` : ''}</option>
            ))}
          </select>
          {replacement && (
            <div className="rounded-md border border-border bg-muted/30 p-2.5 text-xs">
              {replacementAvailabilityLoading ? (
                <p className="text-muted-foreground">Checking replacement employee availability…</p>
              ) : replacementAvailabilityError ? (
                <p className="text-destructive">{replacementAvailabilityError}</p>
              ) : replacementSlot ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{selected.timeSlotSnapshot?.displayLabel || 'Scheduled slot'}</span>
                    <span className="ui-badge" data-tone={replacementSlot.isAvailable ? 'success' : 'warning'}>
                      {replacementSlot.isAvailable ? 'Available' : replacementSlot.reasons.map((r) => r.replaceAll('_', ' ')).join(', ')}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    Slot load <span className="num">{replacementSlot.employeeBooked}/{replacementSlot.employeeSlotCapacity}</span> · Day load <span className="num">{replacementAvailability?.capacity.dayLoad}/{replacementAvailability?.capacity.dailyLimit}</span>
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground">Slot availability check unavailable.</p>
              )}
            </div>
          )}
          <div>
            <textarea aria-label="Reassignment reason" value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} placeholder="Reassignment reason (required, max 300 chars)" className="w-full rounded-md border border-input bg-background p-3 text-sm" />
            <div className="flex justify-end text-[10px] text-muted-foreground mt-0.5">
              {reason.length}/300
            </div>
          </div>
          <Button
            size="sm"
            loading={actionBusy}
            disabled={!replacement || !reason.trim() || reason.length > 300 || replacementAvailabilityLoading || (Boolean(replacementSlot) && !replacementSlot?.isAvailable)}
            onClick={() => void mutate(() => adminApiClient.post(`/admin/pickups/${encodeURIComponent(selected._id)}/reassign`, { employeeProfileId: replacement, vehicleType: selected.assignment?.vehicleType || 'THREE_WHEELER', vehicleNumber: selected.assignment?.vehicleNumber || 'UNASSIGNED', reason: reason.trim() }))}
          >
            Confirm reassignment
          </Button>
        </div>}
        {reschedulable && <div className="mt-3 grid gap-2 border-t pt-3"><label className="text-xs text-muted-foreground">Reschedule date<input type="date" value={rescheduleDate} onChange={(event) => setRescheduleDate(event.target.value)} className="mt-1 block h-9 w-full rounded-md border border-input bg-background px-3 text-sm" /></label><Button variant="outline" size="sm" loading={actionBusy} disabled={!rescheduleDate} onClick={() => void mutate(() => adminApiClient.patch(`/admin/pickups/${encodeURIComponent(selected._id)}/reschedule`, { scheduledDate: rescheduleDate, reason: 'Rescheduled from Pickup Management' }))}>Reschedule</Button></div>}
        {cancellable && <div className="mt-3 grid gap-2 border-t pt-3"><textarea aria-label="Cancellation reason" maxLength={300} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="Cancellation reason" className="rounded-md border border-input bg-background p-3 text-sm" /><Button variant="destructive" size="sm" loading={actionBusy} disabled={!cancelReason.trim()} onClick={() => void mutate(() => adminApiClient.post(`/admin/pickups/${encodeURIComponent(selected._id)}/cancel`, { reason: cancelReason.trim() }))}>Cancel pickup</Button></div>}
      </section>}
    </div>}</DialogSurface></div>}

    {timelinePickupId && (
      <PickupActivityTimelineModal
        pickupId={timelinePickupId}
        onClose={() => setTimelinePickupId(null)}
      />
    )}
  </div>;
}

function Info({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return <div className={wide ? 'col-span-2' : ''}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words">{value}</dd></div>;
}
