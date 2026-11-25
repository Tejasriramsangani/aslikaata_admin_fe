'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient } from '../../lib/api-client';
import { Skeleton, StatusBadge } from '../ui';

export type EmployeeAvailabilityReport = {
  employee: { id: string; employeeCode: string; fullName: string; accountStatus: string | null; profileStatus: string; onDuty: boolean; dutyChangedAt: string | null };
  date: string;
  timezone: string;
  restrictions: { workingDay: boolean; holiday: boolean; holidayCoverage: string; reasons: string[] };
  capacity: { dailyLimit: number; dayLoad: number; remaining: number; employeeSlotLimit: number };
  slots: Array<{ id: string; displayLabel: string; startTime: string; endTime: string; isAvailable: boolean; reasons: string[]; globalCapacity: number; globalBooked: number; globalRemaining: number; employeeSlotCapacity: number; employeeBooked: number; employeeRemaining: number; bookings: Array<{ id: string; pickupCode: string; status: string; scheduledDate: string; timeSlot: string | null; city: string | null }> }>;
  workload: { activeAssigned: number; scheduled: number; inProgress: number; completedToday: number; upcoming: Array<{ _id: string; pickupCode: string; status: string; scheduledDate: string; timeSlotSnapshot?: { displayLabel?: string }; addressSnapshot?: { city?: string } }> };
  excludedPickupId: string | null;
};

const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const words = (value: string) => value.replaceAll('_', ' ');
const when = (value?: string | null) => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Unavailable';
function Metric({ label, value, hint }: { label: string; value: number; hint?: string }) { return <div className="panel p-3"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="num mt-1.5 text-xl font-semibold">{value}</p>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>; }

export function EmployeeAvailabilityPanel({ employeeId }: { employeeId: string }) {
  const { admin } = useAdminAuth();
  const [date, setDate] = useState(todayIst());
  const [report, setReport] = useState<EmployeeAvailabilityReport | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);

  useEffect(() => {
    const current = ++requestId.current;
    let active = true;
    void adminApiClient.get<EmployeeAvailabilityReport>(`/admin/employees/${encodeURIComponent(employeeId)}/availability?date=${encodeURIComponent(date)}`).then((result) => {
      if (!active || current !== requestId.current) return;
      if (result.success) { setReport(result.data); setError(''); } else { setReport(null); setError(result.error || 'Employee availability is unavailable.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [employeeId, date]);

  const changeDate = (value: string) => { setLoading(true); setReport(null); setDate(value); };
  const canOpenPickupManagement = admin?.role === 'SUPER_ADMIN' || admin?.role === 'DISPATCHER';
  return <section className="space-y-4">
    <div className="panel flex flex-wrap items-end justify-between gap-3 p-3"><label className="text-xs text-muted-foreground">Availability date<input aria-label="Employee availability date" type="date" value={date} onChange={(event) => changeDate(event.target.value)} className="mt-1 block h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" /></label>{canOpenPickupManagement && <div className="flex flex-wrap gap-2"><Link href="/pickups?quick=unassigned&dispatchTools=1" className="ui-button" data-variant="outline" data-size="sm">Open pickup assignment</Link><Link href="/scheduling" className="ui-button" data-variant="ghost" data-size="sm">Scheduling settings</Link></div>}</div>
    {loading && <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-48" /></div>}
    {error && <p role="alert" className="panel border-destructive/30 bg-danger-soft p-3 text-sm text-destructive">{error}</p>}
    {report && <>
      <section className="panel p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">Duty and scheduling state</h3><p className="mt-1 text-xs text-muted-foreground">{report.date} · {report.timezone}</p></div><div className="flex flex-wrap gap-2"><StatusBadge status={report.employee.accountStatus || 'INACTIVE'}>Account: {report.employee.accountStatus || 'Unavailable'}</StatusBadge><StatusBadge status={report.employee.onDuty ? 'ACTIVE' : 'INACTIVE'}>{report.employee.onDuty ? 'On duty' : 'Off duty'}</StatusBadge><StatusBadge status={report.restrictions.reasons.length ? 'INACTIVE' : 'ACTIVE'}>{report.restrictions.reasons.length ? 'Unavailable' : 'Available'}</StatusBadge></div></div><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-xs text-muted-foreground">Profile status</dt><dd className="mt-1">{words(report.employee.profileStatus)}</dd></div><div><dt className="text-xs text-muted-foreground">Last duty change</dt><dd className="num mt-1">{when(report.employee.dutyChangedAt)}</dd></div><div><dt className="text-xs text-muted-foreground">Day restriction</dt><dd className="mt-1">{report.restrictions.reasons.length ? report.restrictions.reasons.map(words).join(', ') : 'None'}</dd></div></dl>{report.restrictions.holidayCoverage === 'GLOBAL_ONLY_EMPLOYEE_AREA_UNAVAILABLE' && <p className="mt-3 rounded-md bg-cream p-3 text-xs text-muted-foreground">Global holidays are enforced. Division-specific holiday evaluation is unavailable because employee operational areas are not stored.</p>}</section>
      <section aria-label="Employee workload" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"><Metric label="Active assigned" value={report.workload.activeAssigned} /><Metric label="Scheduled" value={report.workload.scheduled} /><Metric label="In progress" value={report.workload.inProgress} /><Metric label="Completed today" value={report.workload.completedToday} /><Metric label="Day workload" value={report.capacity.dayLoad} hint={`Limit ${report.capacity.dailyLimit}`} /><Metric label="Remaining capacity" value={report.capacity.remaining} /></section>
      <section className="panel overflow-hidden"><header className="border-b p-3"><h3 className="text-sm font-semibold">Configured pickup slots</h3><p className="mt-1 text-xs text-muted-foreground">Actual active slots with global and employee-specific bookings. Unavailable slots cannot be selected here.</p></header>{report.slots.length ? <div className="grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-3">{report.slots.map((slot) => <article key={slot.id} className={`rounded-md border p-3 ${slot.isAvailable ? 'border-border bg-card' : 'border-warning/30 bg-cream'}`}><div className="flex items-start justify-between gap-2"><div><h4 className="text-sm font-semibold">{slot.displayLabel}</h4><p className="num mt-1 text-xs text-muted-foreground">{slot.startTime}–{slot.endTime}</p></div><StatusBadge status={slot.isAvailable ? 'ACTIVE' : 'INACTIVE'}>{slot.isAvailable ? 'Available' : 'Unavailable'}</StatusBadge></div><dl className="mt-3 grid grid-cols-2 gap-2 text-xs"><div><dt className="text-muted-foreground">Employee slot</dt><dd className="num mt-1">{slot.employeeBooked}/{slot.employeeSlotCapacity}</dd></div><div><dt className="text-muted-foreground">Global slot</dt><dd className="num mt-1">{slot.globalBooked}/{slot.globalCapacity}</dd></div></dl>{slot.reasons.length > 0 && <p className="mt-2 text-xs text-warning">{slot.reasons.map(words).join(', ')}</p>}{slot.bookings.length > 0 && <div className="mt-3 border-t pt-2"><p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Booked pickups</p>{slot.bookings.map((pickup) => <div key={pickup.id} className="mt-2 flex items-center justify-between gap-2 text-xs"><div><p className="num font-medium">{pickup.pickupCode}</p><p className="text-muted-foreground">{pickup.city || 'Location unavailable'} · {words(pickup.status)}</p></div>{canOpenPickupManagement && <Link href={`/pickups?pickup=${encodeURIComponent(pickup.pickupCode)}`} className="font-semibold text-primary hover:underline">Open</Link>}</div>)}</div>}</article>)}</div> : <p className="p-10 text-center text-sm text-muted-foreground">No active pickup slots are configured.</p>}</section>
      <section className="panel overflow-hidden"><header className="border-b p-3"><h3 className="text-sm font-semibold">Upcoming pickup assignments</h3><p className="mt-1 text-xs text-muted-foreground">Current assignments only, bounded to the next 20 records.</p></header>{report.workload.upcoming.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>{['Pickup','Date / slot','Location','Status','Action'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5 font-semibold">{label}</th>)}</tr></thead><tbody>{report.workload.upcoming.map((pickup) => <tr key={pickup._id} className="border-t hover:bg-secondary/60"><td className="num px-3 py-2.5 font-medium">{pickup.pickupCode}</td><td className="whitespace-nowrap px-3 py-2.5"><span className="num">{pickup.scheduledDate}</span><p className="text-xs text-muted-foreground">{pickup.timeSlotSnapshot?.displayLabel || 'Time unavailable'}</p></td><td className="px-3 py-2.5">{pickup.addressSnapshot?.city || 'Unavailable'}</td><td className="px-3 py-2.5"><StatusBadge status={pickup.status}>{words(pickup.status)}</StatusBadge></td><td className="px-3 py-2.5">{canOpenPickupManagement ? <Link href={`/pickups?pickup=${encodeURIComponent(pickup.pickupCode)}`} className="text-xs font-semibold text-primary hover:underline">View pickup</Link> : <span className="text-xs text-muted-foreground">Restricted</span>}</td></tr>)}</tbody></table></div> : <p className="p-10 text-center text-sm text-muted-foreground">No upcoming assignments.</p>}</section>
    </>}
  </section>;
}
