'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';

type Employee = { _id: string; fullName: string; onDuty: boolean; activeJobs: number };
type PickupItem = { categoryId: string; netWeightGrams: number; amount: number };
export type DashboardPickup = {
  id: string;
  status: string;
  completedAt?: string;
  assignmentEmployeeProfileId?: string;
  items?: PickupItem[] | null;
  hasAssignment: boolean;
};
type Stock = { _id: string; categoryName: string; stage: string; currentTonnageKg: number; averageInwardCostPerKgRupees: number };
type Category = { _id?: string; id?: string; name: string };
type Props = { refreshKey: number; employees: Employee[] | null; pickups: DashboardPickup[]; pickupsLoaded: boolean; from: string; to: string; valid: boolean };

const businessDay = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
};
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const number = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <div className="panel p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="num mt-1.5 break-words text-xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{hint}</p></div>;
}
function Missing({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 rounded-md border border-dashed border-border bg-muted/40 p-5 text-sm text-muted-foreground">{children}</div>;
}
function Bars({ rows, label }: { rows: Array<{ key: string; name: string; value: number }>; label: (value: number) => string }) {
  const maximum = Math.max(1, ...rows.map((row) => row.value));
  if (!rows.length) return <p className="p-8 text-sm text-muted-foreground">No activity in this period.</p>;
  return <div className="mt-4 space-y-3">{rows.map((row) => <div key={row.key} className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-3 text-xs"><span className="truncate" title={row.name}>{row.name}</span><div className="h-4 overflow-hidden rounded-sm bg-muted"><div className="h-full bg-chart-1" style={{ width: `${Math.max(2, row.value / maximum * 100)}%` }} title={`${row.name}: ${label(row.value)}`} /></div><span className="num text-right">{label(row.value)}</span></div>)}</div>;
}

export function WorkforceScrapInventory({ refreshKey, employees, pickups, pickupsLoaded, from, to, valid }: Props) {
  const [stock, setStock] = useState<Stock[] | null>(null);
  const [categoryNames, setCategoryNames] = useState<Map<string, string> | null>(null);
  const [stockSearch, setStockSearch] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  useEffect(() => {
    let active = true;
    void Promise.all([adminApiClient.get<Stock[]>('/admin/operations/yard-stock'), adminApiClient.get<Category[]>('/catalog/categories')]).then(([stockResponse, categoryResponse]) => {
      if (!active) return;
      setStock(stockResponse.success && Array.isArray(stockResponse.data) ? stockResponse.data : null);
      setCategoryNames(categoryResponse.success && Array.isArray(categoryResponse.data) ? new Map(categoryResponse.data.map((category) => [String(category.id ?? category._id), category.name])) : null);
    }).catch(() => { if (active) { setStock(null); setCategoryNames(null); } });
    return () => { active = false; };
  }, [refreshKey]);

  const inPeriod = (value?: string) => {
    const day = businessDay(value);
    return valid && !!day && (!from || day >= from) && (!to || day <= to);
  };
  const completed = pickups.filter((pickup) => pickup.status === 'COMPLETED' && inPeriod(pickup.completedAt));
  const completionDatesComplete = pickups.filter((pickup) => pickup.status === 'COMPLETED').every((pickup) => !!businessDay(pickup.completedAt));
  const completionReady = pickupsLoaded && valid && completionDatesComplete;
  const itemsComplete = completed.every((pickup) => Array.isArray(pickup.items) && pickup.items.length > 0 && pickup.items.every((item) =>
    !!item.categoryId && Number.isFinite(item.netWeightGrams) && item.netWeightGrams > 0 && Number.isFinite(item.amount) && item.amount >= 0));
  const scrapReady = completionReady && itemsComplete;
  const categoryMap = new Map<string, { grams: number; paise: number; pickups: Set<string> }>();
  if (scrapReady) for (const pickup of completed) for (const item of pickup.items ?? []) {
    const row = categoryMap.get(item.categoryId) ?? { grams: 0, paise: 0, pickups: new Set<string>() };
    row.grams += item.netWeightGrams; row.paise += item.amount; row.pickups.add(pickup.id); categoryMap.set(item.categoryId, row);
  }
  const scrapRows = Array.from(categoryMap, ([id, row]) => ({ id, name: categoryNames?.get(id) ?? `Category ${id}`, kg: row.grams / 1000, rupees: row.paise / 100, collections: row.pickups.size })).sort((a, b) => b.kg - a.kg);
  const totalKg = scrapRows.reduce((sum, row) => sum + row.kg, 0);
  const totalRupees = scrapRows.reduce((sum, row) => sum + row.rupees, 0);
  const performance = employees?.map((employee) => {
    const employeePickups = completed.filter((pickup) => pickup.assignmentEmployeeProfileId === employee._id);
    return { employee, completed: employeePickups.length, kg: employeePickups.reduce((sum, pickup) => sum + (pickup.items ?? []).reduce((itemSum, item) => itemSum + item.netWeightGrams / 1000, 0), 0) };
  }) ?? [];
  const performanceReady = completionReady && completed.every((pickup) => !!pickup.assignmentEmployeeProfileId);
  const collectedPerformanceReady = performanceReady && itemsComplete;
  const pendingAssignments = pickupsLoaded ? pickups.filter((pickup) => ['REQUESTED', 'SCHEDULED'].includes(pickup.status) && !pickup.hasAssignment).length : null;
  const filteredEmployees = employees?.filter((employee) => employee.fullName.toLowerCase().includes(employeeSearch.trim().toLowerCase())) ?? [];

  const stockValid = stock !== null && stock.every((item) => !!item.categoryName && Number.isFinite(item.currentTonnageKg) && item.currentTonnageKg >= 0);
  const stockMap = new Map<string, { kg: number; value: number; valueValid: boolean; stages: Set<string> }>();
  if (stockValid) for (const item of stock) {
    const row = stockMap.get(item.categoryName) ?? { kg: 0, value: 0, valueValid: true, stages: new Set<string>() };
    row.kg += item.currentTonnageKg;
    if (Number.isFinite(item.averageInwardCostPerKgRupees) && item.averageInwardCostPerKgRupees >= 0) row.value += item.currentTonnageKg * item.averageInwardCostPerKgRupees; else row.valueValid = false;
    row.stages.add(item.stage); stockMap.set(item.categoryName, row);
  }
  const stockRows = Array.from(stockMap).filter(([name]) => name.toLowerCase().includes(stockSearch.trim().toLowerCase()));
  const totalStock = stockValid ? Array.from(stockMap.values()).reduce((sum, row) => sum + row.kg, 0) : null;
  const valuationReady = stockValid && Array.from(stockMap.values()).every((row) => row.valueValid);
  const inventoryValue = valuationReady ? Array.from(stockMap.values()).reduce((sum, row) => sum + row.value, 0) : null;
  const unavailable = 'Data unavailable';

  return <div className="space-y-5">
    <section aria-labelledby="workforce-title"><h2 id="workforce-title" className="text-sm font-semibold">Employee operations &amp; productivity</h2><p className="mt-1 text-xs text-muted-foreground">Duty and workload are current snapshots. Completed work uses completion dates in the selected period.</p>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6"><Metric label="Total Employees" value={employees ? String(employees.length) : unavailable} hint="Current employee snapshot" /><Metric label="On-Duty Employees" value={employees ? String(employees.filter((employee) => employee.onDuty).length) : unavailable} hint="Current duty status" /><Metric label="Available Employees" value={unavailable} hint="Explicit availability field required" /><Metric label="Assigned Employees" value={employees ? String(employees.filter((employee) => employee.activeJobs > 0).length) : unavailable} hint="Employees with current active jobs" /><Metric label="Absent Employees" value={unavailable} hint="Verified attendance records required" /><Metric label="Pending Employee Assignments" value={pendingAssignments == null ? unavailable : String(pendingAssignments)} hint="Current unassigned request/schedule queue" /></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2"><div className="panel overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b p-3"><div className="mr-auto"><h3 className="text-sm font-semibold">Employee productivity</h3><p className="text-xs text-muted-foreground">Period completions and current workload</p></div><input aria-label="Search employees" value={employeeSearch} onChange={(event) => setEmployeeSearch(event.target.value)} placeholder="Search employees" className="h-9 w-full max-w-xs rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" /></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Employee', 'Assigned', 'Completed', 'Pending', 'Delayed', 'Collected (kg)', 'Attendance'].map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{filteredEmployees.map((employee) => { const row = performance.find((entry) => entry.employee._id === employee._id); return <tr key={employee._id} className="hover:bg-secondary/60"><td className="whitespace-nowrap"><Link href="/workforce" className="font-medium text-primary hover:underline">{employee.fullName}</Link></td><td className="num text-right">{employee.activeJobs}</td><td className="num text-right">{performanceReady ? row?.completed ?? 0 : unavailable}</td><td>{unavailable}</td><td>{unavailable}</td><td className="num text-right">{collectedPerformanceReady ? number(row?.kg ?? 0) : unavailable}</td><td>{unavailable}</td></tr>; })}</tbody></table>{!employees ? <p className="p-10 text-center text-sm text-muted-foreground">Employee data unavailable.</p> : !filteredEmployees.length && <p className="p-10 text-center text-sm text-muted-foreground">No employees match this search.</p>}</div><p className="border-t px-3 py-2 text-xs text-muted-foreground">Assigned is current active jobs. Pending, delayed and attendance need assignment-history, SLA and attendance reporting fields.</p></div>
        <div className="panel p-4"><h3 className="text-sm font-semibold">Completed pickups by employee</h3><p className="mt-1 text-xs text-muted-foreground">Attributed to the pickup&apos;s recorded assignee at completion.</p>{performanceReady ? <Bars rows={performance.filter((row) => row.completed > 0).sort((a, b) => b.completed - a.completed).map((row) => ({ key: row.employee._id, name: row.employee.fullName, value: row.completed }))} label={String} /> : <Missing>Completion attribution requires complete employee IDs, completion timestamps and line-item data.</Missing>}</div></div>
    </section>

    <section aria-labelledby="scrap-title"><h2 id="scrap-title" className="text-sm font-semibold">Scrap collection &amp; category analytics</h2><p className="mt-1 text-xs text-muted-foreground">Completed pickup line items only, grouped once by item and filtered by completion date.</p>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6"><Metric label="Total Scrap Collected (kg)" value={scrapReady ? `${number(totalKg)} kg` : unavailable} hint="Completion date in selected period · IST" /><Metric label="Total Scrap Purchase Value" value={scrapReady ? inr.format(totalRupees) : unavailable} hint="Recorded line-item purchase amount" /><Metric label="Completed Collections" value={completionReady ? String(completed.length) : unavailable} hint="Completion date in selected period · IST" /><Metric label="Average Weight per Collection" value={scrapReady ? `${number(completed.length ? totalKg / completed.length : 0)} kg` : unavailable} hint="Collected kg ÷ completed collections" /><Metric label="Scrap Categories Collected" value={scrapReady ? String(scrapRows.length) : unavailable} hint="Distinct recorded category IDs" /><Metric label="Average Purchase Value per kg" value={scrapReady ? inr.format(totalKg ? totalRupees / totalKg : 0) : unavailable} hint="Purchase value ÷ collected kg" /></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2"><div className="panel p-4"><h3 className="text-sm font-semibold">Collected weight by category</h3><p className="mt-1 text-xs text-muted-foreground">Kilograms from recorded pickup line items</p>{scrapReady ? <Bars rows={scrapRows.map((row) => ({ key: row.id, name: row.name, value: row.kg }))} label={(value) => `${number(value)} kg`} /> : <Missing>Complete completion timestamps and pickup line items are required.</Missing>}</div><div className="panel p-4"><h3 className="text-sm font-semibold">Purchase value by category</h3><p className="mt-1 text-xs text-muted-foreground">Recorded customer purchase value</p>{scrapReady ? <Bars rows={scrapRows.slice().sort((a, b) => b.rupees - a.rupees).map((row) => ({ key: row.id, name: row.name, value: row.rupees }))} label={inr.format} /> : <Missing>Complete recorded line-item amounts are required.</Missing>}</div></div>
      <div className="panel mt-4 overflow-hidden"><div className="border-b p-3"><h3 className="text-sm font-semibold">Scrap category analytics</h3><p className="text-xs text-muted-foreground">Completion date in selected period · IST</p></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Category', 'Collected (kg)', 'Purchase Value', 'Avg. Rate/kg', 'Collection Count'].map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{scrapRows.map((row) => <tr key={row.id} className="hover:bg-secondary/60"><td className="whitespace-nowrap font-medium">{row.name}</td><td className="num text-right">{number(row.kg)}</td><td className="num text-right">{inr.format(row.rupees)}</td><td className="num text-right">{row.kg ? inr.format(row.rupees / row.kg) : unavailable}</td><td className="num text-right">{row.collections}</td></tr>)}</tbody></table>{!scrapReady ? <p className="p-10 text-center text-sm text-muted-foreground">Category data unavailable: complete line-item and completion-event data is required.</p> : !scrapRows.length && <p className="p-10 text-center text-sm text-muted-foreground">No completed collections in this period.</p>}</div></div>
    </section>

    <section aria-labelledby="inventory-title"><h2 id="inventory-title" className="text-sm font-semibold">Yard inventory &amp; stock movement</h2><p className="mt-1 text-xs text-muted-foreground">Current recorded yard-stock snapshot; it is not a period activity total.</p>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6"><Metric label="Total Yard Stock" value={totalStock == null ? unavailable : `${number(totalStock)} kg`} hint="Current recorded stock rows" /><Metric label="Available Stock" value={unavailable} hint="Availability state not exposed" /><Metric label="Reserved Stock" value={unavailable} hint="Reservation state not exposed" /><Metric label="Pending Yard Intake" value={unavailable} hint="Pending intake aggregation required" /><Metric label="Dispatched Stock" value={unavailable} hint="Period movement ledger required" /><Metric label="Inventory Valuation" value={inventoryValue == null ? unavailable : inr.format(inventoryValue)} hint="Recorded kg × average inward cost/kg" /></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2"><div className="panel p-4"><h3 className="text-sm font-semibold">Stock received vs dispatched</h3><Missing>Timestamped stock movements with receipt and dispatch direction are required for the selected period.</Missing></div><div className="panel p-4"><h3 className="text-sm font-semibold">Inventory exceptions</h3><Missing>No supported discrepancy, low-stock threshold, unrecorded-movement or pending-intake exception feed is exposed.</Missing></div></div>
      <div className="panel mt-4 overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b p-3"><div className="mr-auto"><h3 className="text-sm font-semibold">Inventory by category</h3><p className="text-xs text-muted-foreground">Current snapshot; stages are reported exactly as received.</p></div><input aria-label="Search stock categories" value={stockSearch} onChange={(event) => setStockSearch(event.target.value)} placeholder="Search category" className="h-9 w-full max-w-xs rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" /></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Category', 'Available Stock', 'Reserved', 'Dispatched', 'Stock Value', 'Status'].map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{stockRows.map(([name, row]) => <tr key={name} className="hover:bg-secondary/60"><td className="whitespace-nowrap font-medium">{name}<span className="mt-0.5 block text-xs font-normal text-muted-foreground">Recorded: <span className="num">{number(row.kg)} kg</span></span></td><td>{unavailable}</td><td>{unavailable}</td><td>{unavailable}</td><td className="num text-right">{row.valueValid ? inr.format(row.value) : unavailable}</td><td className="whitespace-nowrap">{Array.from(row.stages).join(', ').replaceAll('_', ' ')}</td></tr>)}</tbody></table>{!stockValid ? <p className="p-10 text-center text-sm text-muted-foreground">Stock snapshot unavailable.</p> : !stockRows.length && <p className="p-10 text-center text-sm text-muted-foreground">No stock categories match this search.</p>}</div><p className="border-t px-3 py-2 text-xs text-muted-foreground">Available, reserved and dispatched quantities cannot be derived from processing stages; recorded snapshot weight is shown under each category.</p></div>
    </section>
  </div>;
}
