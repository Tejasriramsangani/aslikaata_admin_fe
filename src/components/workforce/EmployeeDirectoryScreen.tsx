'use client';

import { useAdminNav } from '../../context/AdminNavContext';
import { RefreshCw, Search, X } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { Button, Skeleton, StatusBadge } from '../ui';
import { EmployeeDetailsDialog, type EmployeeDetailSection, type EmployeeDetailTarget } from './EmployeeDetailsDialog';

type Employee = {
  id: string;
  employeeCode: string;
  fullName: string;
  mobile: string | null;
  role: 'EMPLOYEE';
  assignedArea: string | null;
  status: string;
  accountStatus: string | null;
  onDuty: boolean;
  dutyChangedAt: string | null;
  activeAssignments: number;
  completedPickups: number;
  completedToday: number;
  todayLoad: number;
  dailyLimit: number;
  joinedAt: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
};

type Directory = {
  items: Employee[];
  total: number;
  page: number;
  limit: number;
  summary: { total: number; active: number; onDuty: number; offDuty: number; currentlyAssigned: number; completedToday: number };
  scope: { timezone: string; date: string };
};

const controlClass = 'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
const when = (value: string | null | undefined, dateOnly = false) => value
  ? new Intl.DateTimeFormat('en-IN', dateOnly ? { timeZone: 'Asia/Kolkata', dateStyle: 'medium' } : { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : 'Unavailable';

function Metric({ label, value, hint }: { label: string; value: number | null | undefined; hint?: string }) {
  return <div className="panel p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="num mt-1.5 text-2xl font-semibold">{value ?? '—'}</p>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>;
}

function availabilityLabel(employee: Employee) {
  if (employee.status !== 'APPROVED' || employee.accountStatus !== 'ACTIVE') return 'Not eligible';
  if (!employee.onDuty) return 'Off duty';
  if (employee.todayLoad >= employee.dailyLimit) return 'At capacity';
  return 'Available';
}

export function EmployeeDirectoryScreen() {
  const { selectedDivisionId, setSelectedDivisionId, divisions } = useAdminNav();
  const [data, setData] = useState<Directory | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [page, setPage] = useState(1);
  const [accountStatus, setAccountStatus] = useState('');
  const [employeeStatus, setEmployeeStatus] = useState('');
  const [duty, setDuty] = useState('');
  const [role, setRole] = useState('');
  const [sort, setSort] = useState('joining-newest');
  const [refresh, setRefresh] = useState(0);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeDetailTarget | null>(null);
  const [detailSection, setDetailSection] = useState<EmployeeDetailSection>('profile');

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '15', sort, divisionId: selectedDivisionId });
    if (deferredQuery.trim()) params.set('q', deferredQuery.trim());
    if (accountStatus) params.set('accountStatus', accountStatus);
    if (employeeStatus) params.set('employeeStatus', employeeStatus);
    if (duty) params.set('duty', duty);
    if (role) params.set('role', role);
    void adminApiClient.get<Directory>(`/admin/employees/directory?${params}`).then((result) => {
      if (!active) return;
      if (result.success) { setData(result.data); setError(''); }
      else { setData(null); setError(result.error || 'Employee directory is unavailable.'); }
    });
    return () => { active = false; };
  }, [page, deferredQuery, accountStatus, employeeStatus, duty, role, sort, refresh, selectedDivisionId]);

  useEffect(() => { const changed = () => setRefresh(n => n + 1); window.addEventListener('aslikaata:employee-allocation-changed', changed); return () => window.removeEventListener('aslikaata:employee-allocation-changed', changed); }, []);
  const openEmployee = (employee: Employee, section: EmployeeDetailSection) => {
    setSelectedEmployee({ id: employee.id, employeeCode: employee.employeeCode, fullName: employee.fullName });
    setDetailSection(section);
  };
  const clear = () => { setQuery(''); setAccountStatus(''); setEmployeeStatus(''); setDuty(''); setRole(''); setSort('joining-newest'); setPage(1); };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-xl font-bold tracking-tight">Employee Management</h1><p className="mt-1 text-sm text-muted-foreground">Database-backed workforce accounts, duty state and pickup workload.</p></div>
      <Button variant="outline" size="sm" onClick={() => setRefresh((value) => value + 1)} leadingIcon={<RefreshCw />}>Refresh</Button>
    </div>

    <section aria-label="Workforce overview" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Metric label="Total employees" value={data?.summary.total} />
      <Metric label="Active employees" value={data?.summary.active} hint="Approved profile and active account" />
      <Metric label="On duty" value={data?.summary.onDuty} hint="Employee-controlled duty switch" />
      <Metric label="Off duty" value={data?.summary.offDuty} />
      <Metric label="Currently assigned" value={data?.summary.currentlyAssigned} hint="At least one open pickup" />
      <Metric label="Completed today" value={data?.summary.completedToday} hint={data ? `${data.scope.date} · ${data.scope.timezone}` : undefined} />
    </section>

    <section className="panel p-3" aria-label="Employee filters">
      <div className="flex flex-wrap items-end gap-2">
        <label className="relative w-full max-w-xs text-xs text-muted-foreground">Search<span className="relative mt-1 block"><Search className="absolute left-2.5 top-2.5 size-4" /><input maxLength={80} value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} placeholder="Name, employee ID or mobile" className={`${controlClass} w-full pl-8`} /></span></label>
        <label className="text-xs text-muted-foreground">Account status<select value={accountStatus} onChange={(event) => { setPage(1); setAccountStatus(event.target.value); }} className={`${controlClass} mt-1 block min-w-36`}><option value="">All accounts</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="DELETED">Deleted</option></select></label>
        <label className="text-xs text-muted-foreground">Profile status<select value={employeeStatus} onChange={(event) => { setPage(1); setEmployeeStatus(event.target.value); }} className={`${controlClass} mt-1 block min-w-40`}><option value="">All profiles</option>{['ONBOARDING','PENDING_REVIEW','APPROVED','SUSPENDED','REJECTED'].map((value) => <option key={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Duty status<select value={duty} onChange={(event) => { setPage(1); setDuty(event.target.value); }} className={`${controlClass} mt-1 block min-w-32`}><option value="">All duty states</option><option value="ON">On duty</option><option value="OFF">Off duty</option></select></label>
        <label className="text-xs text-muted-foreground">Role<select value={role} onChange={(event) => { setPage(1); setRole(event.target.value); }} className={`${controlClass} mt-1 block min-w-32`}><option value="">All roles</option><option value="EMPLOYEE">Employee</option></select></label>
        <label className="text-xs text-muted-foreground">Assigned area<select aria-label="Employee Service Location" value={selectedDivisionId} onChange={e => { setPage(1); setSelectedDivisionId(e.target.value); }} className={`${controlClass} mt-1 block min-w-40`}>{divisions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Sort by<select value={sort} onChange={(event) => { setPage(1); setSort(event.target.value); }} className={`${controlClass} mt-1 block min-w-40`}><option value="joining-newest">Newest joining</option><option value="joining-oldest">Oldest joining</option><option value="name">Employee name</option><option value="completed-desc">Completed pickups</option></select></label>
        <Button variant="ghost" size="sm" onClick={clear} leadingIcon={<X />}>Clear</Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Primary Service Location comes from the employee profile. Pickup metrics are scoped to the selected location; historical ownership is preserved.</p>
    </section>

    {error && <div role="alert" className="panel border-destructive/30 bg-danger-soft p-4 text-sm text-destructive">{error}</div>}

    <section className="panel overflow-hidden" aria-label="Employee directory">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>{['Employee','Mobile','Role / area','Duty / availability','Account','Active pickups','Completed','Joining date','Actions'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5 font-semibold">{label}</th>)}</tr></thead>
          <tbody>
            {!data ? Array.from({ length: 5 }, (_, index) => <tr key={index} className="border-t"><td colSpan={9} className="px-3 py-2.5"><Skeleton className="h-8" /></td></tr>) : data.items.length ? data.items.map((employee) => <tr key={employee.id} className="border-t hover:bg-secondary/60">
              <td className="min-w-48 px-3 py-2.5"><button type="button" onClick={() => void openEmployee(employee, 'profile')} className="text-left font-semibold text-primary hover:underline">{employee.fullName}</button><p className="num mt-0.5 text-xs text-muted-foreground">{employee.employeeCode}</p></td>
              <td className="num whitespace-nowrap px-3 py-2.5">{employee.mobile || 'Unavailable'}</td>
              <td className="whitespace-nowrap px-3 py-2.5"><p>Employee</p><p className="text-xs text-muted-foreground">{employee.assignedArea || 'Area not assigned'}</p></td>
              <td className="whitespace-nowrap px-3 py-2.5"><StatusBadge status={employee.onDuty ? 'ACTIVE' : 'INACTIVE'}>{employee.onDuty ? 'On duty' : 'Off duty'}</StatusBadge><p className="mt-1 text-xs text-muted-foreground">{availabilityLabel(employee)} · <span className="num">{employee.todayLoad}/{employee.dailyLimit}</span> today</p></td>
              <td className="whitespace-nowrap px-3 py-2.5"><StatusBadge status={employee.accountStatus || 'INACTIVE'}>{employee.accountStatus || 'Unavailable'}</StatusBadge><p className="mt-1 text-xs text-muted-foreground">Profile: {employee.status.replaceAll('_', ' ')}</p></td>
              <td className="num px-3 py-2.5 text-right">{employee.activeAssignments}</td>
              <td className="num px-3 py-2.5 text-right">{employee.completedPickups}</td>
              <td className="num whitespace-nowrap px-3 py-2.5 text-xs">{when(employee.joinedAt, true)}</td>
              <td className="px-3 py-2.5"><div className="flex items-center gap-1"><Button variant="ghost" size="sm" onClick={() => openEmployee(employee, 'profile')}>View</Button><Button variant="ghost" size="sm" onClick={() => openEmployee(employee, 'assignments')}>Assignments</Button><Button variant="ghost" size="sm" onClick={() => openEmployee(employee, 'availability')}>Availability</Button></div></td>
            </tr>) : <tr><td colSpan={9} className="p-10 text-center text-sm text-muted-foreground">No employees match the selected filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground"><span>{data?.total ?? 'Unavailable'} employees</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="num">Page {page}{data ? ` / ${Math.max(1, Math.ceil(data.total / data.limit))}` : ''}</span><Button size="sm" variant="outline" disabled={!data || page * data.limit >= data.total} onClick={() => setPage((value) => value + 1)}>Next</Button></div></footer>
    </section>

    {selectedEmployee && <EmployeeDetailsDialog employee={selectedEmployee} initialSection={detailSection} onClose={() => setSelectedEmployee(null)} />}
  </div>;
}
