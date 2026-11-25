'use client';

import NextLink from 'next/link';
import { Search, X } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useDeferredValue, useEffect, useState } from 'react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient } from '../../lib/api-client';
import { Button, DialogSurface, Skeleton, StatusBadge } from '../ui';
import { EmployeeAvailabilityPanel } from './EmployeeAvailabilityPanel';
import { EmployeeAssignmentsPanel } from './EmployeeAssignmentsPanel';

export type EmployeeDetailSection = 'profile' | 'assignments' | 'performance' | 'history' | 'activity' | 'availability';
export type EmployeeDetailTarget = { id: string; employeeCode: string; fullName: string };

type Overview = {
  id: string; employeeCode: string; fullName: string; mobile: string | null; role: string; status: string;
  accountStatus: string | null; onDuty: boolean; dutyChangedAt: string | null; joinedAt: string | null;
  vehicleType: string | null; vehicleNumber: string | null; assignedArea: string | null;
  hr: { dateOfBirth: string | null; gender: string | null; approvedAt: string | null; suspendedReason: string | null } | null;
  availability: { date: string; timezone: string; todayLoad: number; dailyLimit: number; dutyEligible: boolean };
};
type Performance = { totalAssigned: number; completed: number; active: number; cancelled: number; totalScrapCollectedKg: number; completedToday: number; scope: { timezone: string; date: string; attribution: string } };
type PickupRow = { id: string; pickupCode: string; customerName: string | null; customerMobile: string | null; scheduledDate: string; timeSlot: string | null; status: string; scrapWeightKg: number | null; assignment: { employeeCode?: string; employeeName?: string; assignedAt?: string; relationship: 'CURRENT' | 'FORMER' }; paymentStatus: string | null };
type PickupPage = { items: PickupRow[]; total: number; page: number; limit: number; paymentVisible: boolean };
type ActivityEvent = { _id: string; source: string; eventType: string; occurredAt: string; actor?: { name?: string; role?: string }; fromStatus?: string; toStatus?: string; pickupCode?: string; details?: { onDuty?: boolean; action?: string; reason?: string } };
type ActivityPage = { items: ActivityEvent[]; total: number; page: number; limit: number; coverage: string[] };

const controlClass = 'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
const words = (value: string) => value.replaceAll('_', ' ');
const when = (value?: string | null, dateOnly = false) => value ? new Intl.DateTimeFormat('en-IN', dateOnly ? { timeZone: 'Asia/Kolkata', dateStyle: 'medium' } : { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Unavailable';

function Metric({ label, value, hint }: { label: string; value: string | number | null | undefined; hint?: string }) {
  return <div className="panel p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="num mt-1.5 break-words text-2xl font-semibold">{value ?? 'Unavailable'}</p>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>;
}

function Link(props: ComponentProps<typeof NextLink>) {
  const { admin } = useAdminAuth();
  const allowed = admin?.role === 'SUPER_ADMIN' || admin?.role === 'DISPATCHER';
  return allowed ? <NextLink {...props} /> : <span className="text-xs text-muted-foreground">Restricted</span>;
}

export function EmployeeDetailsDialog({ employee, initialSection, onClose }: { employee: EmployeeDetailTarget; initialSection: EmployeeDetailSection; onClose: () => void }) {
  const [section, setSection] = useState<EmployeeDetailSection>(initialSection);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [performance, setPerformance] = useState<Performance | null>(null);
  const [baseError, setBaseError] = useState('');
  const [history, setHistory] = useState<PickupPage | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('scheduled-newest');
  const [activity, setActivity] = useState<ActivityPage | null>(null);
  const [activityPage, setActivityPage] = useState(1);
  const [activityError, setActivityError] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([
      adminApiClient.get<Overview>(`/admin/employees/${encodeURIComponent(employee.id)}/overview`),
      adminApiClient.get<Performance>(`/admin/employees/${encodeURIComponent(employee.id)}/performance`),
    ]).then(([profile, metrics]) => {
      if (!active) return;
      if (profile.success) setOverview(profile.data);
      if (metrics.success) setPerformance(metrics.data);
      if (!profile.success || !metrics.success) setBaseError(profile.error || metrics.error || 'Employee details are unavailable.');
    });
    return () => { active = false; };
  }, [employee.id]);

  useEffect(() => {
    if (section !== 'history') return;
    let active = true;
    const params = new URLSearchParams({ page: String(historyPage), limit: '15', sort });
    if (deferredSearch.trim()) params.set('q', deferredSearch.trim());
    if (status) params.set('status', status);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    void adminApiClient.get<PickupPage>(`/admin/employees/${encodeURIComponent(employee.id)}/pickups?${params}`).then((result) => {
      if (!active) return;
      if (result.success) { setHistory(result.data); setHistoryError(''); }
      else { setHistory(null); setHistoryError(result.error || 'Pickup history is unavailable.'); }
    });
    return () => { active = false; };
  }, [employee.id, section, historyPage, deferredSearch, status, from, to, sort]);

  useEffect(() => {
    if (section !== 'activity') return;
    let active = true;
    void adminApiClient.get<ActivityPage>(`/admin/employees/${encodeURIComponent(employee.id)}/activity?page=${activityPage}&limit=15`).then((result) => {
      if (!active) return;
      if (result.success) { setActivity(result.data); setActivityError(''); }
      else { setActivity(null); setActivityError(result.error || 'Employee activity is unavailable.'); }
    });
    return () => { active = false; };
  }, [employee.id, section, activityPage]);

  const tabs: Array<[EmployeeDetailSection, string]> = [['profile','Profile'],['assignments','Assignments'],['performance','Performance'],['history','Pickup history'],['activity','Activity'],['availability','Availability']];
  const clearHistory = () => { setSearch(''); setStatus(''); setFrom(''); setTo(''); setSort('scheduled-newest'); setHistoryPage(1); };

  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-foreground/30 p-2 sm:p-4">
    <DialogSurface label={`Employee ${employee.employeeCode}`} onClose={onClose} className="max-h-[94vh] w-full max-w-6xl overflow-y-auto bg-card shadow-sm">
      <header className="sticky top-0 z-20 border-b bg-card">
        <div className="flex flex-wrap items-start justify-between gap-3 p-4"><div><p className="num text-xs text-muted-foreground">{employee.employeeCode}</p><h2 className="text-lg font-bold">{overview?.fullName || employee.fullName}</h2><p className="mt-1 text-xs text-muted-foreground">Employee details, verified operational metrics and persisted activity.</p></div><Button variant="ghost" size="sm" onClick={onClose}>Close</Button></div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-3" aria-label="Employee detail sections">{tabs.map(([value, label]) => <Button key={value} size="sm" variant={section === value ? 'secondary' : 'ghost'} onClick={() => setSection(value)}>{label}</Button>)}</nav>
      </header>
      <div className="space-y-4 p-4">
        {baseError && <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-destructive">{baseError}</p>}
        {!overview || !performance ? <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /></div> : <>
          {section === 'profile' && <div className="grid gap-4 lg:grid-cols-3">
            <section className="panel p-4 lg:col-span-2"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-sm font-semibold">Employee profile</h3><p className="mt-1 text-xs text-muted-foreground">Contact verification state is not stored separately.</p></div><div className="flex gap-2"><StatusBadge status={overview.status}>{words(overview.status)}</StatusBadge><StatusBadge status={overview.accountStatus || 'INACTIVE'}>{overview.accountStatus || 'Account unavailable'}</StatusBadge></div></div><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-xs text-muted-foreground">Employee ID</dt><dd className="num mt-1">{overview.employeeCode}</dd></div><div><dt className="text-xs text-muted-foreground">Mobile</dt><dd className="num mt-1">{overview.mobile || 'Unavailable'}</dd></div><div><dt className="text-xs text-muted-foreground">Role</dt><dd className="mt-1">Employee</dd></div><div><dt className="text-xs text-muted-foreground">Joining date</dt><dd className="num mt-1">{when(overview.joinedAt, true)}</dd></div><div><dt className="text-xs text-muted-foreground">Assigned area</dt><dd className="mt-1">{overview.assignedArea || 'Not recorded on employee profile'}</dd></div><div><dt className="text-xs text-muted-foreground">Vehicle</dt><dd className="mt-1">{[overview.vehicleType, overview.vehicleNumber].filter(Boolean).join(' · ') || 'Not recorded'}</dd></div></dl></section>
            <section className="panel p-4"><h3 className="text-sm font-semibold">Duty status</h3><div className="mt-3"><StatusBadge status={overview.onDuty ? 'ACTIVE' : 'INACTIVE'}>{overview.onDuty ? 'On duty' : 'Off duty'}</StatusBadge></div><dl className="mt-3 space-y-3 text-sm"><div><dt className="text-xs text-muted-foreground">Last recorded change</dt><dd className="num mt-1">{when(overview.dutyChangedAt)}</dd></div><div><dt className="text-xs text-muted-foreground">Today’s capacity</dt><dd className="num mt-1">{overview.availability.todayLoad} / {overview.availability.dailyLimit}</dd></div></dl></section>
            <section className="panel p-4 lg:col-span-3"><h3 className="text-sm font-semibold">HR information</h3>{overview.hr ? <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4"><div><dt className="text-xs text-muted-foreground">Date of birth</dt><dd className="num mt-1">{when(overview.hr.dateOfBirth, true)}</dd></div><div><dt className="text-xs text-muted-foreground">Gender</dt><dd className="mt-1">{overview.hr.gender || 'Unavailable'}</dd></div><div><dt className="text-xs text-muted-foreground">Approved at</dt><dd className="num mt-1">{when(overview.hr.approvedAt)}</dd></div><div><dt className="text-xs text-muted-foreground">Suspension reason</dt><dd className="mt-1">{overview.hr.suspendedReason || 'Not applicable'}</dd></div></dl> : <p className="mt-2 text-sm text-muted-foreground">Restricted to Super Admin.</p>}<p className="mt-4 rounded-md bg-cream p-3 text-xs text-muted-foreground">No safe admin profile-edit contract currently exists. Verified mobile, roles and account status remain unchanged; KYC approval continues through the existing authorized HR workflow.</p></section>
          </div>}

          {section === 'performance' && <section><div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"><Metric label="Total assigned" value={performance.totalAssigned} /><Metric label="Completed" value={performance.completed} /><Metric label="Active pickups" value={performance.active} /><Metric label="Cancelled" value={performance.cancelled} /><Metric label="Scrap collected (kg)" value={performance.totalScrapCollectedKg} /><Metric label="Completed today" value={performance.completedToday} hint={`${performance.scope.date} · ${performance.scope.timezone}`} /></div><p className="mt-3 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">{performance.scope.attribution}</p></section>}

          {section === 'assignments' && <EmployeeAssignmentsPanel employeeId={employee.id} onOpenAvailability={() => setSection('availability')} />}

          {section === 'availability' && <EmployeeAvailabilityPanel employeeId={employee.id} />}

          {section === 'history' && <section className="panel overflow-hidden"><div className="flex flex-wrap items-end gap-2 border-b p-3"><label className="relative w-full max-w-xs text-xs text-muted-foreground">Search<span className="relative mt-1 block"><Search className="absolute left-2.5 top-2.5 size-4" /><input value={search} maxLength={80} onChange={(event) => { setHistoryPage(1); setSearch(event.target.value); }} placeholder="Pickup ID or customer" className={`${controlClass} w-full pl-8`} /></span></label><label className="text-xs text-muted-foreground">Status<select value={status} onChange={(event) => { setHistoryPage(1); setStatus(event.target.value); }} className={`${controlClass} mt-1 block min-w-40`}><option value="">All statuses</option>{['REQUESTED','SCHEDULED','ASSIGNED','ON_THE_WAY','ARRIVED','VERIFIED','IN_PROGRESS','MEASURED','SUMMARY_READY','CUSTOMER_CONFIRMED','PAYMENT_PENDING','SETTLED','OTP_VERIFIED','INVOICED','COMPLETED','CANCELLED','FAILED'].map((value) => <option key={value}>{words(value)}</option>)}</select></label><label className="text-xs text-muted-foreground">From<input type="date" value={from} onChange={(event) => { setHistoryPage(1); setFrom(event.target.value); }} className={`${controlClass} mt-1 block`} /></label><label className="text-xs text-muted-foreground">To<input type="date" value={to} onChange={(event) => { setHistoryPage(1); setTo(event.target.value); }} className={`${controlClass} mt-1 block`} /></label><label className="text-xs text-muted-foreground">Sort<select value={sort} onChange={(event) => { setHistoryPage(1); setSort(event.target.value); }} className={`${controlClass} mt-1 block min-w-44`}><option value="scheduled-newest">Scheduled newest</option><option value="scheduled-oldest">Scheduled oldest</option><option value="requested-newest">Requested newest</option><option value="completed-newest">Completed newest</option></select></label><Button variant="ghost" size="sm" leadingIcon={<X />} onClick={clearHistory}>Clear</Button></div>{historyError && <p role="alert" className="m-3 rounded-md bg-danger-soft p-3 text-sm text-destructive">{historyError}</p>}{!history ? <div className="space-y-2 p-3"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : history.items.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>{['Pickup','Customer','Pickup date / time','Status','Scrap weight','Assignment','Payment','Action'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5 font-semibold">{label}</th>)}</tr></thead><tbody>{history.items.map((pickup) => <tr key={pickup.id} className="border-t hover:bg-secondary/60"><td className="num whitespace-nowrap px-3 py-2.5 font-medium">{pickup.pickupCode}</td><td className="min-w-40 px-3 py-2.5"><p>{pickup.customerName || 'Name unavailable'}</p><p className="num text-xs text-muted-foreground">{pickup.customerMobile || 'Mobile unavailable'}</p></td><td className="whitespace-nowrap px-3 py-2.5"><p className="num">{pickup.scheduledDate}</p><p className="text-xs text-muted-foreground">{pickup.timeSlot || 'Time unavailable'}</p></td><td className="px-3 py-2.5"><StatusBadge status={pickup.status}>{words(pickup.status)}</StatusBadge></td><td className="num whitespace-nowrap px-3 py-2.5 text-right">{pickup.scrapWeightKg == null ? 'Unavailable' : `${pickup.scrapWeightKg.toLocaleString('en-IN')} kg`}</td><td className="min-w-44 px-3 py-2.5"><StatusBadge status={pickup.assignment.relationship === 'CURRENT' ? 'ACTIVE' : 'INACTIVE'}>{pickup.assignment.relationship === 'CURRENT' ? 'Current' : 'Previously assigned'}</StatusBadge><p className="mt-1 text-xs text-muted-foreground">{pickup.assignment.employeeName || pickup.assignment.employeeCode || 'Assignment details unavailable'}</p></td><td className="px-3 py-2.5">{history.paymentVisible ? <StatusBadge status={pickup.paymentStatus || 'INACTIVE'}>{pickup.paymentStatus || 'Not recorded'}</StatusBadge> : <span className="text-xs text-muted-foreground">Restricted</span>}</td><td className="px-3 py-2.5"><Link href={`/pickups?pickup=${encodeURIComponent(pickup.pickupCode)}`} className="text-xs font-semibold text-primary underline-offset-4 hover:underline">View pickup</Link></td></tr>)}</tbody></table></div> : <p className="p-10 text-center text-sm text-muted-foreground">No pickup history matches the selected filters.</p>}<footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground"><span>{history?.total ?? 'Unavailable'} pickups</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={historyPage <= 1} onClick={() => setHistoryPage((value) => value - 1)}>Previous</Button><span className="num">Page {historyPage}{history ? ` / ${Math.max(1, Math.ceil(history.total / history.limit))}` : ''}</span><Button size="sm" variant="outline" disabled={!history || historyPage * history.limit >= history.total} onClick={() => setHistoryPage((value) => value + 1)}>Next</Button></div></footer></section>}

          {section === 'activity' && <section className="panel overflow-hidden"><header className="border-b p-3"><h3 className="text-sm font-semibold">Employee activity</h3><p className="mt-1 text-xs text-muted-foreground">Persisted pickup, assignment, profile-audit and latest duty-change records.</p></header>{activityError && <p role="alert" className="m-3 rounded-md bg-danger-soft p-3 text-sm text-destructive">{activityError}</p>}{!activity ? <div className="space-y-2 p-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div> : activity.items.length ? <ol className="divide-y">{activity.items.map((event) => <li key={`${event.source}-${event._id}`} className="p-3 text-sm hover:bg-secondary/40"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{words(event.eventType)}</p><p className="mt-1 text-xs text-muted-foreground">{event.actor?.name || 'Actor name unavailable'} · {event.actor?.role || 'Role unavailable'}{event.pickupCode ? ` · ${event.pickupCode}` : ''}</p></div><div className="flex items-center gap-2"><StatusBadge status="INACTIVE">{event.source}</StatusBadge><time className="num whitespace-nowrap text-xs text-muted-foreground">{when(event.occurredAt)}</time></div></div>{event.fromStatus && <p className="mt-1 text-xs text-muted-foreground">{words(event.fromStatus)} → {words(event.toStatus || 'UNKNOWN')}</p>}{event.details?.action && <p className="mt-1 text-xs text-muted-foreground">{words(event.details.action)}{event.details.reason ? ` · ${event.details.reason}` : ''}</p>}{event.pickupCode && <Link href={`/pickups?pickup=${encodeURIComponent(event.pickupCode)}`} className="mt-2 inline-block text-xs font-semibold text-primary hover:underline">View pickup</Link>}</li>)}</ol> : <p className="p-10 text-center text-sm text-muted-foreground">No persisted employee activity is available.</p>}<footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground"><span>{activity?.total ?? 'Unavailable'} events</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={activityPage <= 1} onClick={() => setActivityPage((value) => value - 1)}>Previous</Button><span className="num">Page {activityPage}</span><Button size="sm" variant="outline" disabled={!activity || activityPage * activity.limit >= activity.total} onClick={() => setActivityPage((value) => value + 1)}>Next</Button></div></footer>{activity?.coverage?.map((message) => <p key={message} className="border-t bg-muted/30 p-3 text-xs text-muted-foreground">{message}</p>)}</section>}
        </>}
      </div>
    </DialogSurface>
  </div>;
}
