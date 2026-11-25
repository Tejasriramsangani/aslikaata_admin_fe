'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import { adminApiClient } from '../../lib/api-client';
import { Button, Skeleton, StatusBadge } from '../ui';

type Rate = {
  id: string;
  pricingModel: string;
  minimumPaise: number | null;
  maximumPaise: number | null;
  effectiveFrom: string;
  chartEffectiveFrom?: string;
  effectiveTo?: string | null;
  reason?: string | null;
  actorRole?: string | null;
  actorName?: string | null;
  oldMinimumPaise?: number | null;
  oldMaximumPaise?: number | null;
  changeAmountPaise?: number | null;
  changePercent?: number | null;
  maximumChangeAmountPaise?: number | null;
  maximumChangePercent?: number | null;
};
type Analytics = {
  product: { id: string; name: string; code: string; description: string; imageUrl: string | null; categoryName: string; status: string; pricingModel: string; unit: string };
  currentRate: Rate | null;
  previousRate: Rate | null;
  change: { amountPaise: number | null; percent: number | null; direction: string };
  chart: { range: string; windowStart: string | null; windowEnd: string; revisions: Rate[] };
};
type Breakdown = { completedPickups: number; totalWeightGrams: number; totalPieces: number; totalPaidPaise: number };
type Transactions = {
  summary: { completedPickups: number; uniqueCustomers: number; totalWeightGrams: number; totalPieces: number; totalPaidPaise: number; unvaluedLineCount?: number; averageRealizedRatePerKgPaise: number | null; averageRealizedRatePerPiecePaise: number | null };
  serviceLocationBreakdown: Array<Breakdown & { serviceLocationId: string | null; serviceLocationName?: string; uniqueCustomers?: number }>;
  employeeBreakdown?: Array<Breakdown & { employeeId: string | null; employeeName?: string }>;
  collectionTrend?: Array<{ date: string; completedPickups: number; totalWeightGrams: number; totalPieces: number; totalPaidPaise: number }>;
  paymentBreakdown?: Array<{ status: string; paymentType?: string; count: number; totalPaidPaise: number }>;
  items: Array<{ pickupId: string; pickupCode: string; customerName?: string; employeeName?: string; serviceLocationId?: string; serviceLocationName?: string; completedAt?: string; settlementStatus?: string; settlementReference?: string; invoiceNumber?: string; receiptId?: string; receiptReference?: string; unit: string; quantityGrams?: number; pieceCount?: number; pricingModel: string; appliedUnitRatePaise?: number; paidPaise?: number }>;
  total: number;
  page: number;
  limit: number;
};
const money = (paise?: number | null) => paise == null ? 'Unavailable' : `\u20B9${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value?: string | null) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Unavailable';
const shortDate = (value: string) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short' }).format(new Date(value));

export function ProductAnalyticsScreen() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [range, setRange] = useState('30D');
  const [analyticsRetry, setAnalyticsRetry] = useState(0);
  const [loadedAnalyticsQuery, setLoadedAnalyticsQuery] = useState('');
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [transactions, setTransactions] = useState<Transactions | null>(null);
  const [error, setError] = useState('');
  const [transactionError, setTransactionError] = useState('');
  const [loadedTransactionQuery, setLoadedTransactionQuery] = useState('');
  const [page, setPage] = useState(1);
  const [ratePage, setRatePage] = useState(1);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [locationId, setLocationId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [locations, setLocations] = useState<Array<{ id: string; name: string }>>([]);

  const transactionQueryKey = `${id}|${page}|${search}|${sort}|${locationId}|${from}|${to}`;
  const transactionLoading = loadedTransactionQuery !== transactionQueryKey;

  const analyticsQueryKey = `${id}|${range}|${analyticsRetry}`;
  const analyticsLoading = loadedAnalyticsQuery !== analyticsQueryKey;

  useEffect(() => {
    let live = true;
    void adminApiClient.get<Analytics>(`/admin/catalog/products/${encodeURIComponent(id)}/analytics?range=${range}`).then((result) => {
      if (!live) return;
      if (result.success) { setAnalytics(result.data); setError(''); }
      else setError(result.error || 'Product analytics could not be loaded.');
    }).catch(() => { if (live) setError('Product analytics could not be loaded. Check the connection and retry.'); })
      .finally(() => { if (live) setLoadedAnalyticsQuery(analyticsQueryKey); });
    return () => { live = false; };
  }, [id, range, analyticsRetry, analyticsQueryKey]);

  useEffect(() => {
    let live = true;
    const query = new URLSearchParams({ page: String(page), limit: '15', sort });
    if (search.trim()) query.set('q', search.trim());
    if (locationId) query.set('serviceLocationId', locationId);
    if (from) query.set('from', new Date(`${from}T00:00:00+05:30`).toISOString());
    if (to) query.set('to', new Date(`${to}T23:59:59.999+05:30`).toISOString());
    void adminApiClient.get<Transactions>(`/admin/catalog/products/${encodeURIComponent(id)}/completed-transactions?${query}`).then((result) => {
      if (!live) return;
      if (result.success) { setTransactions(result.data); setTransactionError(''); }
      else setTransactionError(result.error || 'Product transactions could not be loaded.');
    }).catch(() => { if (live) setTransactionError('Product transactions could not be loaded. Check the connection and retry.'); })
      .finally(() => { if (live) setLoadedTransactionQuery(transactionQueryKey); });
    return () => { live = false; };
  }, [id, page, search, sort, locationId, from, to, transactionQueryKey]);

  useEffect(() => {
    void adminApiClient.get<Array<{ id: string; name: string }>>('/admin/dashboard/locations').then((result) => {
      if (result.success) {
        type LocationResponse = { id?: string; _id?: string; name?: string };
        const response = result.data as unknown as { items?: LocationResponse[] } | LocationResponse[];
        const items = Array.isArray(response) ? response : Array.isArray(response.items) ? response.items : [];
        setLocations(items.flatMap((location) => {
          const id = location.id ?? location._id;
          return id && location.name ? [{ id, name: location.name }] : [];
        }));
      }
    }).catch(() => undefined);
  }, []);

  const revisions = useMemo(() => analytics?.chart.revisions ?? [], [analytics]);
  const chart = useMemo(() => {
    if (!revisions.length || (revisions.length < 2 && analytics?.chart.range === 'ALL')) return null;
    const dated = revisions.map((revision) => new Date(revision.chartEffectiveFrom || revision.effectiveFrom).getTime());
    const minTime = Math.min(...dated);
    const maxTime = Math.max(new Date(analytics?.chart.windowEnd || new Date(dated.at(-1) || 0).toISOString()).getTime(), ...dated);
    const values = revisions.flatMap((revision) => [revision.minimumPaise ?? 0, revision.maximumPaise ?? revision.minimumPaise ?? 0]);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const valueRange = maxValue - minValue || 1;
    const timeRange = maxTime - minTime || 1;
    const points = revisions.map((revision, index) => ({
      x: 46 + ((dated[index] - minTime) / timeRange) * 510,
      lowY: 166 - ((revision.minimumPaise! - minValue) / valueRange) * 132,
      highY: 166 - (((revision.maximumPaise ?? revision.minimumPaise!) - minValue) / valueRange) * 132,
    }));
    const stepPath = (key: 'lowY' | 'highY') => `${points.reduce((path, point, index) => {
      if (index === 0) return `M ${point.x} ${point[key]}`;
      return `${path} H ${point.x} V ${point[key]}`;
    }, '')} H 556`;
    return { points, minTime, maxTime, minValue, maxValue, lowPath: stepPath('lowY'), highPath: stepPath('highY') };
  }, [revisions, analytics?.chart.windowEnd, analytics?.chart.range]);
  const trendMax = Math.max(1, ...(transactions?.collectionTrend ?? []).map((item) => item.totalPaidPaise));

  if (!analytics || analyticsLoading) return <main className="space-y-4 p-4 sm:p-6">{error && !analyticsLoading ? <div role="alert" className="panel p-5"><p>{error}</p><Button className="mt-3" onClick={() => { setError(''); setAnalyticsRetry((value) => value + 1); }}>Retry</Button></div> : <Skeleton className="h-48" />}</main>;
  const stats = transactions?.summary;

  return <main className="space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-center gap-3">{analytics.product.imageUrl ? <Image src={analytics.product.imageUrl} alt={analytics.product.name} width={64} height={64} unoptimized className="size-16 rounded-md border object-cover" /> : <div className="size-16 rounded-md border bg-muted" />}
        <div><button className="text-sm text-primary underline" onClick={() => router.push('/pricing')}>Scrap rates</button><h1 className="text-2xl font-bold">{analytics.product.name}</h1><p className="text-sm text-muted-foreground">{analytics.product.code} · {analytics.product.categoryName}</p></div>
      </div>
      <div className="flex gap-2"><Button variant="outline" onClick={() => router.push('/pricing')}>Edit in catalog</Button><Button onClick={() => router.push('/pricing')}>Update rate in catalog</Button></div>
    </div>

    <section className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <div><span className="text-xs text-muted-foreground">Status</span><p><StatusBadge status={analytics.product.status}>{analytics.product.status}</StatusBadge></p></div>
      <div><span className="text-xs text-muted-foreground">Pricing model / unit</span><p className="font-semibold">{analytics.product.pricingModel.replaceAll('_', ' ')} · {analytics.product.unit}</p></div>
      <div><span className="text-xs text-muted-foreground">Current published rate</span><p className="font-semibold">{analytics.currentRate ? analytics.currentRate.pricingModel === 'RANGE_PER_PIECE' ? `${money(analytics.currentRate.minimumPaise)} – ${money(analytics.currentRate.maximumPaise)}/pc` : `${money(analytics.currentRate.minimumPaise)}/${analytics.product.unit === 'KG' ? 'kg' : 'pc'}` : 'No published rate'}</p></div>
      <div><span className="text-xs text-muted-foreground">Previous rate change</span><p className="font-semibold">{analytics.change.amountPaise == null ? 'No previous revision' : `${analytics.change.direction} ${money(Math.abs(analytics.change.amountPaise))} (${analytics.change.percent?.toFixed(2)}%)`}</p><p className="text-xs text-muted-foreground">Previous: {analytics.previousRate ? `${money(analytics.previousRate.minimumPaise)}${analytics.previousRate.maximumPaise == null ? '' : ` – ${money(analytics.previousRate.maximumPaise)}`}` : 'Unavailable'}</p></div>
      <div className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">{analytics.product.description || 'No description.'} · Updated {date(analytics.currentRate?.effectiveFrom)} · {analytics.currentRate?.actorName || 'Actor unavailable'} ({analytics.currentRate?.actorRole || 'role unavailable'})</div>
    </section>

    <section className="panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Published rate history</h2><p className="text-xs text-muted-foreground">Effective-date step chart; bounded ranges include the rate in force at the start date.</p></div><div className="flex flex-wrap gap-1">{['7D', '30D', '90D', '6M', '1Y', 'ALL'].map((item) => <Button key={item} size="sm" variant={range === item ? 'secondary' : 'ghost'} onClick={() => { setRatePage(1); setRange(item); }}>{item}</Button>)}</div></div>
      {chart ? <div className="mt-4">
        <svg role="img" aria-label="Published scrap rate history step chart" viewBox="0 0 600 210" className="h-56 w-full overflow-visible">
          <path d={chart.lowPath} fill="none" stroke="#1B5E3A" strokeWidth="3" />
          {revisions.some((revision) => revision.maximumPaise != null) && <path d={chart.highPath} fill="none" stroke="#FFC615" strokeWidth="3" />}
          {chart.points.map((point, index) => {
            const revision = revisions[index];
            const oldRange = revision.oldMinimumPaise == null ? 'no prior revision' : revision.oldMaximumPaise == null ? money(revision.oldMinimumPaise) : `${money(revision.oldMinimumPaise)} to ${money(revision.oldMaximumPaise)}`;
            const newRange = revision.maximumPaise == null ? money(revision.minimumPaise) : `${money(revision.minimumPaise)} to ${money(revision.maximumPaise)}`;
            const change = revision.changeAmountPaise == null ? 'unavailable' : `${money(revision.changeAmountPaise)} (${revision.changePercent?.toFixed(2) ?? '—'}%)`;
            const maxChange = revision.maximumChangeAmountPaise == null ? '' : ` Maximum change: ${money(revision.maximumChangeAmountPaise)} (${revision.maximumChangePercent?.toFixed(2) ?? '—'}%).`;
            const tooltip = `Effective ${date(revision.effectiveFrom)}. Old rate: ${oldRange}. New rate: ${newRange}. Minimum/fixed rate change: ${change}.${maxChange} Published by ${revision.actorName || 'unavailable'} (${revision.actorRole || 'role unavailable'}). Reason: ${revision.reason || 'not recorded'}.`;
            return <g key={revision.id} tabIndex={0} role="img" aria-label={tooltip}>
              <title>{tooltip}</title><circle cx={point.x} cy={point.lowY} r="5" fill="#1B5E3A" />
              {revision.maximumPaise != null && <circle cx={point.x} cy={point.highY} r="4" fill="#FFC615" />}
            </g>;
          })}
          <text x="46" y="195" fontSize="11" fill="currentColor">{shortDate(new Date(chart.minTime).toISOString())}</text><text x="512" y="195" fontSize="11" fill="currentColor">{shortDate(new Date(chart.maxTime).toISOString())}</text>
          <text x="48" y="17" fontSize="11" fill="#1B5E3A">Minimum / fixed rate</text>{revisions.some((revision) => revision.maximumPaise != null) && <text x="184" y="17" fontSize="11" fill="#9A7200">Maximum rate</text>}
        </svg>
        <p className="text-xs text-muted-foreground">Rate values are integer paise converted for display. Focus or hover a revision point for its complete audit details.</p>
      </div> : <p className="p-10 text-center text-sm text-muted-foreground">No previous revisions are available for this chart range.</p>}
      <div className="mt-3 max-h-72 overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs"><th>Effective date and time</th><th>Old rate</th><th>New rate</th><th>Change</th><th>Publisher</th><th>Reason</th></tr></thead><tbody>{[...revisions].reverse().slice((ratePage - 1) * 10, ratePage * 10).map((revision) => <tr key={revision.id} className="border-t"><td>{date(revision.effectiveFrom)}</td><td>{revision.oldMinimumPaise == null ? 'No previous rate' : revision.oldMaximumPaise == null ? money(revision.oldMinimumPaise) : `${money(revision.oldMinimumPaise)} – ${money(revision.oldMaximumPaise)}`}</td><td>{revision.maximumPaise == null ? money(revision.minimumPaise) : `${money(revision.minimumPaise)} – ${money(revision.maximumPaise)}`}/{revision.maximumPaise != null ? 'pc' : analytics.product.unit.toLowerCase()}</td><td>{revision.changeAmountPaise == null ? '—' : `${money(revision.changeAmountPaise)} (${revision.changePercent?.toFixed(2)}%)`}{revision.maximumChangeAmountPaise != null && <><br />Max: {money(revision.maximumChangeAmountPaise)} ({revision.maximumChangePercent?.toFixed(2)}%)</>}</td><td>{revision.actorName || 'Unavailable'} · {revision.actorRole || 'role unavailable'}</td><td>{revision.reason || 'Not recorded'}</td></tr>)}</tbody></table></div>
      {revisions.length > 10 && <footer className="flex items-center justify-end gap-2 pt-2 text-xs"><Button size="sm" variant="outline" disabled={ratePage <= 1} onClick={() => setRatePage(ratePage - 1)}>Previous rates</Button><span>Page {ratePage} / {Math.ceil(revisions.length / 10)}</span><Button size="sm" variant="outline" disabled={ratePage * 10 >= revisions.length} onClick={() => setRatePage(ratePage + 1)}>Next rates</Button></footer>}
    </section>

    {error && <p role="alert" className="rounded border border-red-200 p-3 text-sm text-red-700">{error}</p>}
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['Unique sellers', stats?.uniqueCustomers ?? '—'], ['Completed pickups', stats?.completedPickups ?? '—'], ['Collected quantity', `${((stats?.totalWeightGrams ?? 0) / 1000).toLocaleString()} kg · ${stats?.totalPieces ?? 0} pcs`], [stats?.unvaluedLineCount ? 'Known amount paid' : 'Actual amount paid', money(stats?.totalPaidPaise)]].map(([label, value]) => <div className="panel p-4" key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>)}</section>

    <section className="grid gap-3 lg:grid-cols-3">
      <div className="panel p-4"><h2 className="font-semibold">Average realized rate</h2><p className="mt-2 text-sm">KG: {money(stats?.averageRealizedRatePerKgPaise)}/kg</p><p className="text-sm">PCS: {money(stats?.averageRealizedRatePerPiecePaise)}/pc</p>{Boolean(stats?.unvaluedLineCount) && <p className="mt-2 text-xs text-amber-700">Unavailable: {stats?.unvaluedLineCount} legacy line(s) lack a reliable valuation.</p>}</div>
      <div className="panel p-4"><h2 className="font-semibold">Daily collection trend</h2>{transactions?.collectionTrend?.length ? <div className="mt-3 space-y-2">{transactions.collectionTrend.map((item) => <div key={item.date} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2 text-xs"><span>{item.date}</span><div className="h-3 rounded bg-muted"><div className="h-3 rounded bg-[#1B5E3A]" style={{ width: `${Math.max(2, item.totalPaidPaise / trendMax * 100)}%` }} /></div><span>{money(item.totalPaidPaise)}</span></div>)}</div> : <p className="py-4 text-sm text-muted-foreground">No completed collections.</p>}</div>
      <div className="panel p-4"><h2 className="font-semibold">Settlement / payment breakdown</h2>{transactions?.paymentBreakdown?.length ? transactions.paymentBreakdown.map((item) => <p key={`${item.status}-${item.paymentType || 'unknown'}`} className="border-t py-2 text-sm">{item.status} · {item.paymentType || 'Payment type unavailable'}: {item.count} · {money(item.totalPaidPaise)}</p>) : <p className="py-4 text-sm text-muted-foreground">No settlement breakdown available.</p>}</div>
    </section>

    <section className="grid gap-3 lg:grid-cols-2">
      <div className="panel p-4"><h2 className="font-semibold">By Service Location</h2>{transactions?.serviceLocationBreakdown?.length ? transactions.serviceLocationBreakdown.map((item) => <p key={item.serviceLocationId || 'unknown'} className="border-t py-2 text-sm">{item.serviceLocationName || 'Location unavailable'} · {item.uniqueCustomers ?? '—'} sellers · {item.completedPickups} pickups · {item.totalWeightGrams / 1000} kg · {item.totalPieces} pcs · {money(item.totalPaidPaise)}</p>) : <p className="py-4 text-sm text-muted-foreground">No location data.</p>}</div>
      <div className="panel p-4"><h2 className="font-semibold">By employee</h2>{transactions?.employeeBreakdown?.length ? transactions.employeeBreakdown.map((item) => <p key={item.employeeId || 'unknown'} className="border-t py-2 text-sm">{item.employeeName || 'Employee unavailable'} · {item.completedPickups} pickups · {item.totalWeightGrams / 1000} kg · {item.totalPieces} pcs · {money(item.totalPaidPaise)}</p>) : <p className="py-4 text-sm text-muted-foreground">No employee data.</p>}</div>
    </section>

    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-end gap-2 p-3"><h2 className="mr-auto font-semibold">Completed product transactions</h2>
        <label className="text-xs">From<input type="date" value={from} onChange={(event) => { setPage(1); setFrom(event.target.value); }} className="ml-1 h-9 rounded border px-2" /></label>
        <label className="text-xs">To<input type="date" value={to} onChange={(event) => { setPage(1); setTo(event.target.value); }} className="ml-1 h-9 rounded border px-2" /></label>
        <input className="h-9 rounded border px-2 text-sm" placeholder="Pickup ID or seller" value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} />
        <select className="h-9 rounded border px-2 text-sm" value={locationId} onChange={(event) => { setPage(1); setLocationId(event.target.value); }}><option value="">All locations</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
        <select className="h-9 rounded border px-2 text-sm" value={sort} onChange={(event) => { setPage(1); setSort(event.target.value); }}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="amountHigh">Highest amount</option><option value="amountLow">Lowest amount</option></select>
      </div>
      {transactionError && <p role="alert" className="m-3 rounded border border-red-200 p-3 text-sm text-red-700">{transactionError}</p>}
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs"><th>Pickup</th><th>Completed</th><th>Seller</th><th>Employee</th><th>Service Location</th><th>Quantity</th><th>Applied rate</th><th>Actual line amount</th><th>Invoice / settlement / receipt<br /><span className="font-normal text-muted-foreground">Reference only; detail routes unavailable</span></th></tr></thead><tbody>
        {transactionLoading ? <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Loading product transactions…</td></tr> : transactions?.items.length ? transactions.items.map((item) => <tr key={`${item.pickupId}-${item.pickupCode}`} className="border-t"><td><button className="text-primary underline" onClick={() => router.push(`/pickups?pickup=${encodeURIComponent(item.pickupCode || item.pickupId)}`)}>{item.pickupCode || item.pickupId}</button></td><td>{date(item.completedAt)}</td><td>{item.customerName || 'Unavailable'}</td><td>{item.employeeName || 'Unavailable'}</td><td>{item.serviceLocationName || 'Unavailable'}</td><td>{item.unit === 'KG' ? `${((item.quantityGrams ?? 0) / 1000).toLocaleString()} kg` : item.pieceCount == null ? 'Unavailable' : `${item.pieceCount} pcs`}</td><td>{item.appliedUnitRatePaise == null ? 'Unavailable' : `${money(item.appliedUnitRatePaise)}/${item.unit === 'KG' ? 'kg' : 'pc'}`}</td><td>{money(item.paidPaise)}</td><td>{item.invoiceNumber || 'Invoice unavailable'} · {item.settlementStatus || 'Settlement unavailable'} {item.settlementReference ? `(${item.settlementReference})` : ''} · {item.receiptReference || item.receiptId || 'Receipt unavailable'}</td></tr>) : <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">No completed product transactions match these filters.</td></tr>}
      </tbody></table></div>
      <footer className="flex items-center justify-between border-t p-3 text-xs"><span>{transactions?.total ?? 0} transactions</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={page <= 1 || transactionLoading} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page} / {Math.max(1, Math.ceil((transactions?.total ?? 0) / (transactions?.limit ?? 15)))}</span><Button size="sm" variant="outline" disabled={!transactions || page * transactions.limit >= transactions.total || transactionLoading} onClick={() => setPage(page + 1)}>Next</Button></div></footer>
    </section>
  </main>;
}
