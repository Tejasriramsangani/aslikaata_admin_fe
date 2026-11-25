'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Warehouse, Boxes, ArrowRightLeft, Plus } from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminNav } from '../../context/AdminNavContext';
import { YardProcessingPanel } from './YardProcessingPanel';
import { YardSalesPanel } from './YardSalesPanel';
import { YardReconciliationPanel } from './YardReconciliationPanel';

type Yard = { _id: string; divisionId: string; code: string; name: string; capacityKg: number; currentKg: number; isActive: boolean };
type Bin = { _id: string; yardId: string; code: string; name: string; zoneName: string; stockArea: string; capacityKg: number; currentKg: number; isActive: boolean };
type Product = { id?: string; _id?: string; name: string; pricingModel?: string; activeRate?: { pricingModel?: string } };
type Category = { id?: string; _id?: string; name: string };
type YardStaff = { userId: string; name: string; role: string; serviceLocationId?: string | null; status?: string };
type Stock = { _id: string; productId?: string | null; productName: string; categoryName: string; stage: string; currentTonnageKg: number; averageInwardCostPerKgRupees: number; yardLocation: string };
type Movement = { _id: string; movementType: string; productNameSnapshot: string; quantity: number; quantityUnit: string; stage: string; reason?: string; createdAt: string; direction?: string | null; varianceKg?: number | null };
type Dashboard = { items: Stock[]; total: number; page: number; totalPages: number; summary: { availableKg: number; acquisitionValuePaise: number; productCount: number }; recentMovements: Movement[] };
type MovementPage = { items: Movement[]; total: number; page: number; limit: number; totalPages: number };
type ApiResult<T> = { success: boolean; data: T; error?: string | null };
const STAGES = ['RAW_UNSORTED', 'SEGREGATED', 'PROCESSED_GRADED', 'REJECTED_DAMAGED', 'REUSABLE_RESALE_READY', 'SORTING_IN_PROGRESS', 'BALED_READY_FOR_SALE'] as const;
const MOVEMENTS = ['BIN_ALLOCATION', 'BIN_TRANSFER', 'YARD_TRANSFER', 'CLASSIFICATION_CHANGE', 'ADJUSTMENT', 'COUNT_RECONCILIATION'] as const;
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

export function YardInventoryManagementScreen() {
  const { selectedDivisionId } = useAdminNav();
  const [yards, setYards] = useState<Yard[]>([]);
  const [bins, setBins] = useState<Bin[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [yardStaff, setYardStaff] = useState<YardStaff[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [movementPage, setMovementPage] = useState<MovementPage | null>(null);
  const [yardName, setYardName] = useState('');
  const [yardCode, setYardCode] = useState('');
  const [yardCapacity, setYardCapacity] = useState('');
  const [binYardId, setBinYardId] = useState('');
  const [binCode, setBinCode] = useState('');
  const [binName, setBinName] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [stockArea, setStockArea] = useState('');
  const [binCapacity, setBinCapacity] = useState('');
  const [yardStaffIds, setYardStaffIds] = useState<string[]>([]);
  const [binStaffIds, setBinStaffIds] = useState<string[]>([]);
  const [allowedCategoryIds, setAllowedCategoryIds] = useState<string[]>([]);
  const [allowedProductIds, setAllowedProductIds] = useState<string[]>([]);
  const [movementType, setMovementType] = useState<(typeof MOVEMENTS)[number]>('BIN_ALLOCATION');
  const [productId, setProductId] = useState('');
  const [fromBinId, setFromBinId] = useState('');
  const [toBinId, setToBinId] = useState('');
  const [stage, setStage] = useState<(typeof STAGES)[number]>('RAW_UNSORTED');
  const [toStage, setToStage] = useState<(typeof STAGES)[number]>('SEGREGATED');
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [filterYard, setFilterYard] = useState('');
  const [filterBin, setFilterBin] = useState('');
  const [filterProduct, setFilterProduct] = useState('');
  const [movementSearch, setMovementSearch] = useState('');
  const [movementTypeFilter, setMovementTypeFilter] = useState('');
  const [movementPageNumber, setMovementPageNumber] = useState(1);
  const movementRetryRef = useRef<{ fingerprint: string; requestId: string } | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), limit: '25' });
    if (search.trim()) params.set('q', search.trim());
    if (filterStage) params.set('stage', filterStage);
    if (filterYard) params.set('yardId', filterYard);
    if (filterBin) params.set('binId', filterBin);
    if (filterProduct) params.set('productId', filterProduct);
    const movementParams = new URLSearchParams({ page: String(movementPageNumber), limit: '25' });
    if (movementSearch.trim()) movementParams.set('q', movementSearch.trim());
    if (movementTypeFilter) movementParams.set('movementType', movementTypeFilter);
    const [yardResult, binResult, productResult, dashboardResult, movementResult, categoryResult, staffResult] = await Promise.all([
      adminApiClient.get<Yard[]>('/admin/operations/yards'),
      adminApiClient.get<Bin[]>('/admin/operations/yard-bins'),
      adminApiClient.get<{ items?: Product[] }>('/admin/catalog/materials?status=ACTIVE&limit=100'),
      adminApiClient.get<Dashboard>(`/admin/operations/inventory-dashboard?${params.toString()}`),
      adminApiClient.get<MovementPage>(`/admin/operations/yard-stock-movements/history?${movementParams.toString()}`),
      adminApiClient.get<Category[]>('/catalog/categories'),
      adminApiClient.get<YardStaff[]>('/admin/users'),
    ]);
    setYards(yardResult.success && Array.isArray(yardResult.data) ? yardResult.data : []);
    setBins(binResult.success && Array.isArray(binResult.data) ? binResult.data : []);
    setProducts(productResult.success && Array.isArray(productResult.data?.items) ? productResult.data.items.filter((product) => (product.pricingModel || product.activeRate?.pricingModel || 'FIXED_PER_KG') === 'FIXED_PER_KG') : []);
    setCategories(categoryResult.success && Array.isArray(categoryResult.data) ? categoryResult.data : []);
    setYardStaff(staffResult.success && Array.isArray(staffResult.data) ? staffResult.data.filter((staff) => staff.role === 'YARD_MANAGER' && staff.status !== 'DISABLED' && staff.status !== 'INACTIVE') : []);
    setDashboard(dashboardResult.success ? dashboardResult.data : null);
    setMovementPage(movementResult.success ? movementResult.data : null);
    const failed = [yardResult, binResult, productResult, dashboardResult, movementResult].find((result) => !result.success);
    if (failed) setError(failed.error || 'Some yard inventory data could not be loaded.');
    else setError('');
  }, [filterBin, filterProduct, filterStage, filterYard, movementPageNumber, movementSearch, movementTypeFilter, page, search]);

  useEffect(() => {
    const task = Promise.resolve().then(() => reload());
    void task;
  }, [reload, selectedDivisionId]);
  const movementBins = useMemo(() => bins.filter((bin) => bin.isActive), [bins]);
  const eligibleProducts = useMemo(() => {
    const byId = new Map<string, Product>();
    for (const product of products) { const id = String(product.id ?? product._id ?? ''); if (id) byId.set(id, product); }
    for (const row of dashboard?.items ?? []) if (row.productId && !byId.has(String(row.productId))) byId.set(String(row.productId), { id: String(row.productId), name: row.productName, pricingModel: 'FIXED_PER_KG' });
    return Array.from(byId.values());
  }, [dashboard?.items, products]);
  const locationYardStaff = yardStaff.filter((staff) => staff.serviceLocationId === selectedDivisionId);

  const perform = async (action: () => Promise<ApiResult<unknown>>, successMessage: string) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await action();
      if (!result.success) { setError(result.error || 'The operation was not saved.'); return false; }
      setNotice(successMessage);
      await reload();
      return true;
    } catch { setError('The operation failed. Check the connection and retry with the same request details.'); }
    finally { setBusy(false); }
  };

  const createYard = () => {
    if (selectedDivisionId === 'all') { setError('Select one Service Location before creating a yard.'); return; }
    void perform(() => adminApiClient.post('/admin/operations/yards', { divisionId: selectedDivisionId, code: yardCode, name: yardName, capacityKg: Number(yardCapacity), authorizedStaffUserIds: yardStaffIds }), 'Yard created.')
      .then(() => { setYardCode(''); setYardName(''); setYardCapacity(''); setYardStaffIds([]); });
  };

  const createBin = () => {
    if (selectedDivisionId === 'all') { setError('Select one Service Location before creating a storage bin.'); return; }
    void perform(() => adminApiClient.post('/admin/operations/yard-bins', { divisionId: selectedDivisionId, yardId: binYardId, code: binCode, name: binName, zoneName, stockArea, capacityKg: Number(binCapacity), authorizedStaffUserIds: binStaffIds, allowedCategoryIds, allowedProductIds }), 'Storage bin created.')
      .then(() => { setBinCode(''); setBinName(''); setZoneName(''); setStockArea(''); setBinCapacity(''); setBinStaffIds([]); setAllowedCategoryIds([]); setAllowedProductIds([]); });
  };

  const submitMovement = () => {
    if (!productId) { setError('Choose an active KG-priced product.'); return; }
    const payload: Record<string, unknown> = { movementType, divisionId: selectedDivisionId, productId, fromStage: stage, toStage: movementType === 'CLASSIFICATION_CHANGE' ? toStage : stage, reason };
    if (movementType === 'COUNT_RECONCILIATION') payload.countedQuantityKg = Number(quantity);
    else payload.quantityKg = Number(quantity);
    if (movementType === 'BIN_ALLOCATION') payload.toBinId = toBinId;
    if (movementType === 'BIN_TRANSFER' || movementType === 'YARD_TRANSFER' || movementType === 'CLASSIFICATION_CHANGE' || movementType === 'COUNT_RECONCILIATION') { payload.fromBinId = fromBinId; payload.toBinId = toBinId || fromBinId; }
    if (movementType === 'ADJUSTMENT') { payload.direction = direction; if (direction === 'IN') payload.toBinId = toBinId; else payload.fromBinId = fromBinId; }
    const fingerprint = JSON.stringify(payload);
    if (!movementRetryRef.current || movementRetryRef.current.fingerprint !== fingerprint) movementRetryRef.current = { fingerprint, requestId: crypto.randomUUID() };
    payload.requestId = movementRetryRef.current.requestId;
    void perform(() => adminApiClient.post('/admin/operations/yard-stock-movements', payload), 'Stock movement recorded.').then((saved) => {
      if (saved) { movementRetryRef.current = null; setQuantity(''); setReason(''); }
    });
  };

  const inputClass = 'min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800';
  const cardClass = 'rounded-lg border border-slate-200 bg-white p-4';

  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Yard &amp; Inventory</h2><p className="mt-1 text-sm text-slate-600">Configure storage and record traceable KG stock movements. Financial purchases and physical stock remain separate.</p></div><button type="button" onClick={() => void reload()} className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold"><RefreshCw size={15} /> Refresh</button></header>
    {selectedDivisionId === 'all' && <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Choose a Service Location in the top navigation to configure yards or record movements. Read-only inventory remains location scoped by your role.</div>}
    {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}{notice && <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <section className="grid gap-3 sm:grid-cols-3"><div className={cardClass}><p className="text-xs uppercase text-slate-500">Available stock</p><p className="mt-1 text-2xl font-bold">{dashboard ? `${Number(dashboard.summary.availableKg).toLocaleString('en-IN')} kg` : '—'}</p></div><div className={cardClass}><p className="text-xs uppercase text-slate-500">Acquisition value</p><p className="mt-1 text-2xl font-bold">{dashboard ? `₹${(dashboard.summary.acquisitionValuePaise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—'}</p></div><div className={cardClass}><p className="text-xs uppercase text-slate-500">Products in stock</p><p className="mt-1 text-2xl font-bold">{dashboard?.summary.productCount ?? '—'}</p></div></section>
    <section className="grid gap-4 xl:grid-cols-2"><div className={cardClass}><h3 className="mb-3 flex items-center gap-2 font-bold"><Warehouse size={17} /> Yards</h3><form className="grid gap-2 sm:grid-cols-4" onSubmit={(event) => { event.preventDefault(); createYard(); }}><input className={inputClass} aria-label="Yard code" placeholder="Code" value={yardCode} onChange={(event) => setYardCode(event.target.value)} required /><input className={inputClass} aria-label="Yard name" placeholder="Name" value={yardName} onChange={(event) => setYardName(event.target.value)} required /><input className={inputClass} aria-label="Yard capacity in kilograms" placeholder="Capacity kg" type="number" min="0.001" step="0.001" value={yardCapacity} onChange={(event) => setYardCapacity(event.target.value)} required /><button disabled={busy || selectedDivisionId === 'all'} className="inline-flex items-center justify-center gap-1 rounded-md bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><Plus size={15} /> Add</button><select multiple size={3} className={`${inputClass} sm:col-span-4`} aria-label="Restrict yard access to Yard Managers" value={yardStaffIds} onChange={(event) => setYardStaffIds(Array.from(event.currentTarget.selectedOptions, (option) => option.value))}><option disabled value="">Optional staff restriction (empty allows location Yard Managers)</option>{locationYardStaff.map((staff) => <option key={staff.userId} value={staff.userId}>{staff.name} · {staff.userId}</option>)}</select></form><div className="mt-3 divide-y">{yards.map((yard) => <div key={yard._id} className="flex justify-between gap-3 py-2 text-sm"><span className="font-medium">{yard.code} · {yard.name}</span><span className="flex items-center gap-2 text-slate-600">{yard.currentKg} / {yard.capacityKg} kg · {yard.isActive ? 'Active' : 'Inactive'}<button type="button" disabled={busy} className="text-xs font-semibold text-emerald-800 underline disabled:opacity-50" onClick={() => void perform(() => adminApiClient.patch(`/admin/operations/yards/${yard._id}`, { isActive: !yard.isActive }), yard.isActive ? 'Yard deactivated.' : 'Yard activated.')}>{yard.isActive ? 'Deactivate' : 'Activate'}</button></span></div>)}{!yards.length && <p className="py-3 text-sm text-slate-500">No yards configured for this location.</p>}</div></div>
      <div className={cardClass}><h3 className="mb-3 flex items-center gap-2 font-bold"><Boxes size={17} /> Zones, bins &amp; stock areas</h3><form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => { event.preventDefault(); createBin(); }}><select className={inputClass} aria-label="Parent yard" value={binYardId} onChange={(event) => setBinYardId(event.target.value)} required><option value="">Select yard</option>{yards.filter((yard) => yard.isActive).map((yard) => <option key={yard._id} value={yard._id}>{yard.code} · {yard.name}</option>)}</select><input className={inputClass} aria-label="Bin code" placeholder="Bin code" value={binCode} onChange={(event) => setBinCode(event.target.value)} required /><input className={inputClass} aria-label="Bin name" placeholder="Bin name" value={binName} onChange={(event) => setBinName(event.target.value)} required /><input className={inputClass} aria-label="Zone name" placeholder="Zone" value={zoneName} onChange={(event) => setZoneName(event.target.value)} required /><input className={inputClass} aria-label="Stock area" placeholder="Stock area" value={stockArea} onChange={(event) => setStockArea(event.target.value)} required /><div className="flex gap-2"><input className={`${inputClass} w-full`} aria-label="Bin capacity in kilograms" placeholder="Capacity kg" type="number" min="0.001" step="0.001" value={binCapacity} onChange={(event) => setBinCapacity(event.target.value)} required /><button disabled={busy || selectedDivisionId === 'all'} className="rounded-md bg-emerald-800 px-3 text-white disabled:opacity-50"><Plus size={16} /></button></div><select multiple size={3} className={`${inputClass} sm:col-span-3`} aria-label="Limit bin to categories" value={allowedCategoryIds} onChange={(event) => setAllowedCategoryIds(Array.from(event.currentTarget.selectedOptions, (option) => option.value))}><option disabled value="">Optional category restrictions</option>{categories.map((category) => { const id = String(category.id ?? category._id); return <option key={id} value={id}>{category.name}</option>; })}</select><select multiple size={3} className={`${inputClass} sm:col-span-3`} aria-label="Limit bin to products" value={allowedProductIds} onChange={(event) => setAllowedProductIds(Array.from(event.currentTarget.selectedOptions, (option) => option.value))}><option disabled value="">Optional product restrictions</option>{eligibleProducts.map((product) => { const id = String(product.id ?? product._id); return <option key={id} value={id}>{product.name}</option>; })}</select><select multiple size={3} className={`${inputClass} sm:col-span-3`} aria-label="Restrict bin access to Yard Managers" value={binStaffIds} onChange={(event) => setBinStaffIds(Array.from(event.currentTarget.selectedOptions, (option) => option.value))}><option disabled value="">Optional staff restriction (empty allows location Yard Managers)</option>{locationYardStaff.map((staff) => <option key={staff.userId} value={staff.userId}>{staff.name} · {staff.userId}</option>)}</select></form><div className="mt-3 divide-y">{bins.map((bin) => <div key={bin._id} className="flex justify-between gap-3 py-2 text-sm"><span className="font-medium">{bin.zoneName} / {bin.code} · {bin.name}<small className="block text-slate-500">{bin.stockArea}</small></span><span className="flex items-center gap-2 text-slate-600">{bin.currentKg} / {bin.capacityKg} kg<button type="button" disabled={busy} className="text-xs font-semibold text-emerald-800 underline disabled:opacity-50" onClick={() => void perform(() => adminApiClient.patch(`/admin/operations/yard-bins/${bin._id}`, { isActive: !bin.isActive }), bin.isActive ? 'Bin deactivated.' : 'Bin activated.')}>{bin.isActive ? 'Deactivate' : 'Activate'}</button></span></div>)}{!bins.length && <p className="py-3 text-sm text-slate-500">No bins configured.</p>}</div></div></section>
    <section className={cardClass}><h3 className="mb-3 flex items-center gap-2 font-bold"><ArrowRightLeft size={17} /> Record stock movement</h3><p className="mb-3 text-xs text-slate-600">All movements require a reason, are KG-only, idempotent and recorded with an audit event. Yard Managers can record changes; cross-location transfers require Super Admin.</p><div className="grid gap-2 md:grid-cols-4"><select className={inputClass} aria-label="Movement type" value={movementType} onChange={(event) => setMovementType(event.target.value as (typeof MOVEMENTS)[number])}>{MOVEMENTS.map((type) => <option key={type} value={type}>{label(type)}</option>)}</select><select className={inputClass} aria-label="Product" value={productId} onChange={(event) => setProductId(event.target.value)}><option value="">Select KG product</option>{eligibleProducts.map((product) => <option key={product.id || product._id} value={product.id || product._id}>{product.name}</option>)}</select><select className={inputClass} aria-label="Source classification" value={stage} onChange={(event) => setStage(event.target.value as (typeof STAGES)[number])}>{STAGES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select><input className={inputClass} aria-label={movementType === 'COUNT_RECONCILIATION' ? 'Physical count kilograms' : 'Quantity kilograms'} type="number" min={movementType === 'COUNT_RECONCILIATION' ? '0' : '0.001'} step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder={movementType === 'COUNT_RECONCILIATION' ? 'Physical count kg' : 'Quantity kg'} required />
        {(movementType === 'BIN_TRANSFER' || movementType === 'YARD_TRANSFER' || movementType === 'CLASSIFICATION_CHANGE' || movementType === 'COUNT_RECONCILIATION' || movementType === 'ADJUSTMENT' && direction === 'OUT') && <select className={inputClass} aria-label="Source bin" value={fromBinId} onChange={(event) => setFromBinId(event.target.value)}><option value="">Source bin</option>{movementBins.map((bin) => <option key={bin._id} value={bin._id}>{bin.code} · {bin.name}</option>)}</select>}
        {(movementType === 'BIN_ALLOCATION' || movementType === 'BIN_TRANSFER' || movementType === 'YARD_TRANSFER' || movementType === 'CLASSIFICATION_CHANGE' || movementType === 'COUNT_RECONCILIATION' || movementType === 'ADJUSTMENT' && direction === 'IN') && <select className={inputClass} aria-label="Destination bin" value={toBinId} onChange={(event) => setToBinId(event.target.value)}><option value="">Destination bin</option>{movementBins.map((bin) => <option key={bin._id} value={bin._id}>{bin.code} · {bin.name}</option>)}</select>}
        {movementType === 'CLASSIFICATION_CHANGE' && <select className={inputClass} aria-label="Destination classification" value={toStage} onChange={(event) => setToStage(event.target.value as (typeof STAGES)[number])}>{STAGES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select>}
        {movementType === 'ADJUSTMENT' && <select className={inputClass} aria-label="Adjustment direction" value={direction} onChange={(event) => setDirection(event.target.value as 'IN' | 'OUT')}><option value="IN">Adjustment in</option><option value="OUT">Adjustment out</option></select>}
        <input className={`${inputClass} md:col-span-2`} aria-label="Reason" placeholder="Required reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required /><button type="button" disabled={busy || selectedDivisionId === 'all'} onClick={submitMovement} className="rounded-md bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Record movement</button></div>
    </section>
    <YardProcessingPanel key={selectedDivisionId} divisionId={selectedDivisionId} products={eligibleProducts} bins={bins} onChanged={() => void reload()} />
    <YardSalesPanel key={`sales-${selectedDivisionId}`} divisionId={selectedDivisionId} onChanged={() => void reload()} />
    <YardReconciliationPanel key={`reconciliation-${selectedDivisionId}`} divisionId={selectedDivisionId} onChanged={() => void reload()} />
    <section className={cardClass}><div className="mb-3 flex flex-wrap gap-2"><input className={inputClass} aria-label="Search stock" placeholder="Search product, category or location" value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} /><select className={inputClass} aria-label="Filter by product" value={filterProduct} onChange={(event) => { setPage(1); setFilterProduct(event.target.value); }}><option value="">All products</option>{eligibleProducts.map((product) => <option key={product.id || product._id} value={product.id || product._id}>{product.name}</option>)}</select><select className={inputClass} aria-label="Filter by classification" value={filterStage} onChange={(event) => { setPage(1); setFilterStage(event.target.value); }}><option value="">All classifications</option>{STAGES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select><select className={inputClass} aria-label="Filter by yard" value={filterYard} onChange={(event) => { setPage(1); setFilterYard(event.target.value); }}><option value="">All yards</option>{yards.map((yard) => <option key={yard._id} value={yard._id}>{yard.name}</option>)}</select><select className={inputClass} aria-label="Filter by bin" value={filterBin} onChange={(event) => { setPage(1); setFilterBin(event.target.value); }}><option value="">All bins</option>{bins.map((bin) => <option key={bin._id} value={bin._id}>{bin.code} · {bin.name}</option>)}</select></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b text-xs uppercase text-slate-500"><tr><th className="p-2">Product</th><th className="p-2">Category</th><th className="p-2">Yard / bin</th><th className="p-2">Classification</th><th className="p-2">Available</th><th className="p-2">Avg acquisition</th></tr></thead><tbody>{dashboard?.items.map((stock) => <tr key={stock._id} className="border-b last:border-0"><td className="p-2 font-medium">{stock.productName}</td><td className="p-2">{stock.categoryName}</td><td className="p-2">{stock.yardLocation}</td><td className="p-2">{label(stock.stage)}</td><td className="p-2">{stock.currentTonnageKg.toLocaleString('en-IN')} kg</td><td className="p-2">₹{Number(stock.averageInwardCostPerKgRupees).toFixed(2)}/kg</td></tr>)}</tbody></table></div><div className="mt-3 flex items-center justify-between text-sm"><span>{dashboard ? `${dashboard.total} balance records · page ${dashboard.page} of ${dashboard.totalPages || 1}` : 'Inventory unavailable'}</span><div className="flex gap-2"><button className="rounded border px-3 py-1 disabled:opacity-40" disabled={!dashboard || page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><button className="rounded border px-3 py-1 disabled:opacity-40" disabled={!dashboard || page >= dashboard.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button></div></div></section>
    <section className={cardClass}><div className="mb-3 flex flex-wrap gap-2"><h3 className="mr-auto font-bold">Stock movement history</h3><input className={inputClass} aria-label="Search movement history" placeholder="Search movement history" value={movementSearch} onChange={(event) => { setMovementPageNumber(1); setMovementSearch(event.target.value); }} /><select className={inputClass} aria-label="Filter movement type" value={movementTypeFilter} onChange={(event) => { setMovementPageNumber(1); setMovementTypeFilter(event.target.value); }}><option value="">All movement types</option>{MOVEMENTS.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></div><div className="divide-y">{movementPage?.items.map((movement) => <article key={movement._id} className="grid gap-1 py-2 text-sm sm:grid-cols-[1fr_auto_auto]"><span><strong>{label(movement.movementType)}</strong> · {movement.productNameSnapshot} · {movement.reason || '—'}</span><span>{movement.quantity.toLocaleString('en-IN')} {movement.quantityUnit}{movement.varianceKg != null ? ` (variance ${movement.varianceKg} kg)` : ''}</span><time className="text-slate-500">{new Date(movement.createdAt).toLocaleString()}</time></article>)}{!movementPage?.items.length && <p className="py-3 text-sm text-slate-500">No stock movements recorded.</p>}</div><div className="mt-3 flex items-center justify-between text-sm"><span>{movementPage ? `${movementPage.total} movements · page ${movementPage.page} of ${movementPage.totalPages || 1}` : 'Movement history unavailable'}</span><div className="flex gap-2"><button className="rounded border px-3 py-1 disabled:opacity-40" disabled={!movementPage || movementPageNumber <= 1} onClick={() => setMovementPageNumber((current) => current - 1)}>Previous</button><button className="rounded border px-3 py-1 disabled:opacity-40" disabled={!movementPage || movementPageNumber >= movementPage.totalPages} onClick={() => setMovementPageNumber((current) => current + 1)}>Next</button></div></div></section>
  </div>;
}
