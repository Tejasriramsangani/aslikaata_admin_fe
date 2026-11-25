'use client';

import Link from 'next/link';
import { Search } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient } from '../../lib/api-client';
import { Button, Skeleton, StatusBadge } from '../ui';
import type { EmployeeAvailabilityReport } from './EmployeeAvailabilityPanel';

type AssignmentRow = {
  id: string; pickupCode: string; customerName: string | null; customerMobile: string | null;
  scheduledDate: string; timeSlot: string | null; status: string; city: string | null;
  scrapWeightKg: number | null; isCurrentAssignment: boolean; assignedAt: string | null;
  currentEmployeeName: string | null; currentEmployeeCode: string | null;
};
type AssignmentEvent = {
  _id: string; eventType: string; occurredAt: string; actor?: { name?: string; role?: string };
  pickupCode?: string; action: string; reason?: string; previousEmployeeName?: string;
};
type AssignmentReport = {
  items: AssignmentRow[]; total: number; page: number; limit: number;
  events: { items: AssignmentEvent[]; total: number; page: number; limit: number };
  summary: {
    totalAssigned: number; currentAssigned: number; completed: number; cancelled: number;
    todayAssigned: number; todayScheduled: number; completedToday: number; remainingCapacity: number;
    collectedKg: number; completionRate: number | null; completionRateDenominator: number;
  };
  dailyCompletions: Array<{ date: string; completed: number }>;
  scope: { date: string; timezone: string; completionRateDefinition: string };
};

const views: Array<[string, string]> = [
  ['current', 'Current'], ['upcoming', 'Upcoming'], ['in-progress', 'In progress'],
  ['completed', 'Completed'], ['cancelled', 'Cancelled'], ['former', 'Former'], ['all', 'All assigned'],
];
const todayIst = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const words = (value: string) => value.replaceAll('_', ' ');
const when = (value?: string | null) => value
  ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
  : 'Unavailable';

function Metric({ label, value, hint }: { label: string; value: string | number | null; hint?: string }) {
  return <div className="panel p-3">
    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
    <p className="num mt-1.5 text-xl font-semibold">{value ?? 'Unavailable'}</p>
    {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
  </div>;
}

export function EmployeeAssignmentsPanel({ employeeId, onOpenAvailability }: { employeeId: string; onOpenAvailability: () => void }) {
  const { admin } = useAdminAuth();
  const [view, setView] = useState('current');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [eventPage, setEventPage] = useState(1);
  const [report, setReport] = useState<AssignmentReport | null>(null);
  const [availability, setAvailability] = useState<EmployeeAvailabilityReport | null>(null);
  const [reportError, setReportError] = useState('');
  const [availabilityError, setAvailabilityError] = useState('');
  const [reportLoading, setReportLoading] = useState(true);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '15', eventPage: String(eventPage), view });
    if (deferredSearch.trim()) params.set('q', deferredSearch.trim());
    void adminApiClient.get<AssignmentReport>(`/admin/employees/${encodeURIComponent(employeeId)}/assignments?${params}`).then((result) => {
      if (!active) return;
      if (result.success) { setReport(result.data); setReportError(''); }
      else { setReport(null); setReportError(result.error || 'Assignment workload is unavailable.'); }
      setReportLoading(false);
    });
    return () => { active = false; };
  }, [employeeId, page, eventPage, view, deferredSearch]);

  useEffect(() => {
    let active = true;
    void adminApiClient.get<EmployeeAvailabilityReport>(`/admin/employees/${encodeURIComponent(employeeId)}/availability?date=${todayIst()}`).then((result) => {
      if (!active) return;
      if (result.success) { setAvailability(result.data); setAvailabilityError(''); }
      else { setAvailability(null); setAvailabilityError(result.error || 'Slot availability is unavailable.'); }
      setAvailabilityLoading(false);
    });
    return () => { active = false; };
  }, [employeeId]);

  const canOpenPickupManagement = admin?.role === 'SUPER_ADMIN' || admin?.role === 'DISPATCHER';
  const availableSlots = availability?.slots.filter((slot) => slot.isAvailable).length ?? null;
  const bookedSlots = availability?.slots.filter((slot) => slot.employeeBooked > 0).length ?? null;
  const maxTrend = Math.max(1, ...(report?.dailyCompletions.map((item) => item.completed) ?? [1]));

  return <section className="space-y-4">
    <div className="panel flex flex-wrap items-center justify-between gap-3 p-3">
      <div><h3 className="text-sm font-semibold">Assignment and workload management</h3><p className="mt-1 text-xs text-muted-foreground">Read-only operational reporting. Assignment changes remain in the authorized Pickup and Dispatch workflows.</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onOpenAvailability}>View availability</Button>
        {canOpenPickupManagement && <><Link href="/pickups" className="ui-button" data-variant="outline" data-size="sm">Open Pickup Management</Link><Link href="/pickups?quick=assigned&dispatchTools=1" className="ui-button" data-variant="primary" data-size="sm">Open pickup operations</Link></>}
      </div>
    </div>

    {reportError && <p role="alert" className="panel border-destructive/30 bg-danger-soft p-3 text-sm text-destructive">{reportError}</p>}
    {availabilityError && <p role="status" className="panel bg-cream p-3 text-xs text-muted-foreground">Slot metrics unavailable: {availabilityError}</p>}
    {reportLoading && !report ? <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-52" /></div> : report && <>
      <section aria-label="Today's employee workload" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Metric label="Today assigned" value={report.summary.todayAssigned} />
        <Metric label="Today scheduled" value={report.summary.todayScheduled} />
        <Metric label="Active pickups" value={report.summary.currentAssigned} />
        <Metric label="Completed today" value={report.summary.completedToday} hint={`${report.scope.date} · ${report.scope.timezone}`} />
        <Metric label="Remaining capacity" value={report.summary.remainingCapacity} />
        <Metric label="Booked / available slots" value={availabilityLoading || bookedSlots == null || availableSlots == null ? null : `${bookedSlots} / ${availableSlots}`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Metric label="Assigned pickups" value={report.summary.totalAssigned} /><Metric label="Completed" value={report.summary.completed} />
            <Metric label="Completion rate" value={report.summary.completionRate == null ? null : `${report.summary.completionRate}%`} hint={`Terminal records: ${report.summary.completionRateDenominator}`} />
            <Metric label="Collected (kg)" value={report.summary.collectedKg} /><Metric label="Cancelled" value={report.summary.cancelled} />
          </div>
          <p className="mt-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">{report.scope.completionRateDefinition}</p>
        </div>
        <div className="panel p-3">
          <h4 className="text-sm font-semibold">Daily completions</h4><p className="mt-1 text-xs text-muted-foreground">Seven Asia/Kolkata calendar days, including zero-completion days.</p>
          <div className="mt-3 space-y-2">{report.dailyCompletions.map((item) => <div key={item.date} className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-2 text-xs"><span className="num text-muted-foreground">{item.date.slice(5)}</span><span className="h-2 overflow-hidden rounded-sm bg-muted"><span className="block h-full bg-primary" style={{ width: `${(item.completed / maxTrend) * 100}%` }} /></span><span className="num text-right">{item.completed}</span></div>)}</div>
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b p-3">
          <div className="flex flex-wrap gap-1">{views.map(([value, label]) => <Button key={value} size="sm" variant={view === value ? 'secondary' : 'ghost'} aria-pressed={view === value} onClick={() => { setReportLoading(true); setView(value); setPage(1); }}>{label}</Button>)}</div>
          <label className="relative w-full max-w-xs text-xs text-muted-foreground">Search<span className="relative mt-1 block"><Search className="absolute left-2.5 top-2.5 size-4" /><input value={search} maxLength={80} onChange={(event) => { setReportLoading(true); setPage(1); setSearch(event.target.value); }} placeholder="Pickup ID or customer" className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" /></span></label>
        </div>
        {reportLoading && <div className="border-b p-3"><Skeleton className="h-8" /></div>}
        {report.items.length ? <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>{['Pickup', 'Customer', 'Schedule', 'Status', 'Assignment', 'Scrap weight', 'Action'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5 font-semibold">{label}</th>)}</tr></thead>
          <tbody>{report.items.map((pickup) => <tr key={pickup.id} className="border-t hover:bg-secondary/60">
            <td className="num whitespace-nowrap px-3 py-2.5 font-medium">{pickup.pickupCode}</td>
            <td className="min-w-40 px-3 py-2.5"><p>{pickup.customerName || 'Name unavailable'}</p><p className="num text-xs text-muted-foreground">{pickup.customerMobile || 'Mobile unavailable'}</p></td>
            <td className="whitespace-nowrap px-3 py-2.5"><p className="num">{pickup.scheduledDate}</p><p className="text-xs text-muted-foreground">{pickup.timeSlot || 'Time unavailable'} · {pickup.city || 'Location unavailable'}</p></td>
            <td className="px-3 py-2.5"><StatusBadge status={pickup.status}>{words(pickup.status)}</StatusBadge></td>
            <td className="min-w-40 px-3 py-2.5"><StatusBadge status={pickup.isCurrentAssignment ? 'ACTIVE' : 'INACTIVE'}>{pickup.isCurrentAssignment ? 'Current' : 'Former'}</StatusBadge><p className="mt-1 text-xs text-muted-foreground">{pickup.currentEmployeeName || pickup.currentEmployeeCode || 'Unassigned'}{pickup.assignedAt ? ` · ${when(pickup.assignedAt)}` : ''}</p></td>
            <td className="num whitespace-nowrap px-3 py-2.5 text-right">{pickup.scrapWeightKg == null ? 'Unavailable' : `${pickup.scrapWeightKg.toLocaleString('en-IN')} kg`}</td>
            <td className="px-3 py-2.5">{canOpenPickupManagement ? <Link href={`/pickups?pickup=${encodeURIComponent(pickup.pickupCode)}`} className="text-xs font-semibold text-primary hover:underline">View pickup</Link> : <span className="text-xs text-muted-foreground">Restricted</span>}</td>
          </tr>)}</tbody>
        </table></div> : !reportLoading && <p className="p-10 text-center text-sm text-muted-foreground">No assignments match this view.</p>}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground"><span>{report.total} assignments</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={page <= 1 || reportLoading} onClick={() => { setReportLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="num">Page {page} / {Math.max(1, Math.ceil(report.total / report.limit))}</span><Button size="sm" variant="outline" disabled={reportLoading || page * report.limit >= report.total} onClick={() => { setReportLoading(true); setPage((value) => value + 1); }}>Next</Button></div></footer>
      </section>

      <section className="panel overflow-hidden">
        <header className="border-b p-3"><h3 className="text-sm font-semibold">Assignment and reassignment history</h3><p className="mt-1 text-xs text-muted-foreground">Persisted assignment events only.</p></header>
        {report.events.items.length ? <ol className="divide-y">{report.events.items.map((event) => <li key={event._id} className="p-3 text-sm"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{words(event.action || event.eventType)}</p><p className="mt-1 text-xs text-muted-foreground">{event.pickupCode || 'Pickup reference unavailable'} · {event.actor?.name || 'Actor unavailable'} · {event.actor?.role || 'Role unavailable'}</p></div><time className="num whitespace-nowrap text-xs text-muted-foreground">{when(event.occurredAt)}</time></div>{event.previousEmployeeName && <p className="mt-1 text-xs text-muted-foreground">Previous employee: {event.previousEmployeeName}</p>}{event.reason && <p className="mt-1 text-xs text-muted-foreground">Reason: {event.reason}</p>}{event.pickupCode && canOpenPickupManagement && <Link href={`/pickups?pickup=${encodeURIComponent(event.pickupCode)}`} className="mt-2 inline-block text-xs font-semibold text-primary hover:underline">View pickup</Link>}</li>)}</ol> : <p className="p-10 text-center text-sm text-muted-foreground">No persisted assignment events.</p>}
        <footer className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground"><span>{report.events.total} events</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={eventPage <= 1 || reportLoading} onClick={() => { setReportLoading(true); setEventPage((value) => value - 1); }}>Previous</Button><span className="num">Page {eventPage}</span><Button size="sm" variant="outline" disabled={reportLoading || eventPage * report.events.limit >= report.events.total} onClick={() => { setReportLoading(true); setEventPage((value) => value + 1); }}>Next</Button></div></footer>
      </section>
    </>}
  </section>;
}
