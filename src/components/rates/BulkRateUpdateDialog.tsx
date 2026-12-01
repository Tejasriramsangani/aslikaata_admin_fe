'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { Button, DialogSurface } from '../ui';

type PricingModel = 'FIXED_PER_KG' | 'FIXED_PER_PIECE' | 'RANGE_PER_PIECE';
type Product = { id: string; name: string; code: string; categoryId: string; categoryName: string; pricingModel: PricingModel; activeRateId?: string; ratePerKgPaise?: number; ratePerPiecePaise?: number; minimumPerPiecePaise?: number; maximumPerPiecePaise?: number };
type Category = { id: string; name: string };

const money = (paise?: number) => paise == null || !Number.isFinite(paise) ? '—' : `₹${(paise / 100).toFixed(2)}`;
const toPaise = (rupees: string): number => {
  const trimmed = rupees.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return NaN;
  const [whole, frac = ''] = trimmed.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
};
const fromPaise = (paise?: number) => paise == null ? '' : (paise / 100).toFixed(2);

export function BulkRateUpdateDialog({ onClose, onPublished }: { onClose: () => void; onPublished: () => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Record<string, Product>>({});
  const [newValues, setNewValues] = useState<Record<string, { first: string; second: string }>>({});
  const [adjustment, setAdjustment] = useState<'NONE' | 'FIXED' | 'PERCENT'>('NONE');
  const [direction, setDirection] = useState<'INCREASE' | 'DECREASE'>('INCREASE');
  const [adjustmentValue, setAdjustmentValue] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '50', status: 'ACTIVE', sort: 'name' });
    if (categoryId) params.set('categoryId', categoryId);
    if (query.trim()) params.set('q', query.trim());
    void adminApiClient.get<{ items: Product[]; total: number; categories: Category[] }>(`/admin/catalog/materials?${params}`).then((result) => {
      if (!active) return;
      if (result.success) { setProducts(result.data.items); setTotalProducts(result.data.total); setCategories(result.data.categories); setError(''); }
      else setError(result.error || 'Catalog products could not be loaded.');
    });
    return () => { active = false; };
  }, [categoryId, query, page]);
  const currentValue = (product: Product) => product.pricingModel === 'FIXED_PER_KG' ? product.ratePerKgPaise : product.pricingModel === 'FIXED_PER_PIECE' ? product.ratePerPiecePaise : product.minimumPerPiecePaise;
  const currentSecond = (product: Product) => product.pricingModel === 'RANGE_PER_PIECE' ? product.maximumPerPiecePaise : undefined;

  const changeSelected = (product: Product, checked: boolean) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (checked && Object.keys(next).length >= 100) { setError('A single atomic update can include at most 100 products.'); return prev; }
      if (checked) next[product.id] = product; else delete next[product.id];
      return next;
    });
    if (checked) setNewValues((prev) => ({ ...prev, [product.id]: { first: fromPaise(currentValue(product)), second: fromPaise(currentSecond(product)) } }));
  };

  const applyAdjustment = () => {
    const value = Number(adjustmentValue);
    if (!Number.isFinite(value) || value <= 0) { setError('Enter a positive adjustment amount.'); return; }
    setNewValues((previous) => {
      const next = { ...previous };
      for (const product of Object.values(selected)) {
        const pair = next[product.id] || { first: '', second: '' };
        const adjusted = (raw: string) => {
          const base = toPaise(raw);
          if (!Number.isSafeInteger(base) || base <= 0) return raw;
          const delta = adjustment === 'PERCENT' ? Math.round(base * value / 100) : Math.round(value * 100);
          return ((Math.max(1, base + (direction === 'INCREASE' ? delta : -delta))) / 100).toFixed(2);
        };
        next[product.id] = { first: adjusted(pair.first), second: product.pricingModel === 'RANGE_PER_PIECE' ? adjusted(pair.second) : '' };
      }
      return next;
    });
    setError('');
  };

  const updates = useMemo(() => Object.values(selected).map((product) => {
    const values = newValues[product.id] || { first: '', second: '' };
    const common = { productId: product.id, expectedRateId: product.activeRateId, pricingModel: product.pricingModel };
    if (product.pricingModel === 'FIXED_PER_KG') return { ...common, ratePerKg: toPaise(values.first) };
    if (product.pricingModel === 'FIXED_PER_PIECE') return { ...common, ratePerPiece: toPaise(values.first) };
    return { ...common, minimumPerPiece: toPaise(values.first), maximumPerPiece: toPaise(values.second) };
  }), [selected, newValues]);

  const publish = async () => {
    if (!updates.length) { setError('Please select at least one product.'); return; }
    if (!reason.trim()) { setError('Please provide a reason for updating the rates.'); return; }
    for (const product of Object.values(selected)) {
      const pair = newValues[product.id] || { first: '', second: '' };
      const validateInput = (raw: string) => {
        const trimmed = raw.trim();
        if (!trimmed) return 'Please enter a valid scrap rate.';
        if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return 'Please enter a valid scrap rate.';
        if (/^\d+\.\d{3,}$/.test(trimmed)) return 'Enter a maximum of two decimal places.';
        const paise = toPaise(trimmed);
        if (!Number.isSafeInteger(paise) || paise <= 0) return 'Enter a price greater than ₹0.';
        return null;
      };
      const firstErr = validateInput(pair.first);
      if (firstErr) { setError(`${product.name}: ${firstErr}`); return; }
      if (product.pricingModel === 'RANGE_PER_PIECE') {
        const secondErr = validateInput(pair.second);
        if (secondErr) { setError(`${product.name} (max): ${secondErr}`); return; }
        if (toPaise(pair.first) > toPaise(pair.second)) {
          setError(`${product.name}: Minimum rate cannot exceed maximum rate.`);
          return;
        }
      }
    }
    if (!window.confirm(`Publish ${updates.length} rate revisions atomically? All changes will share the reason “${reason.trim()}”.`)) return;
    setBusy(true); setError('');
    const result = await adminApiClient.post('/admin/catalog/rates/bulk-publish', { reason: reason.trim(), updates });
    setBusy(false);
    if (!result.success) { setError(result.error || 'No rates were published. Refresh and resolve the conflict.'); return; }
    onPublished();
  };

  return <DialogSurface label="Update Scrap Rates" onClose={onClose} className="max-h-[92dvh] w-full max-w-5xl overflow-y-auto bg-card p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold">Update Scrap Rates</h2><p className="mt-1 text-sm text-muted-foreground">Review every change before atomic publishing.</p></div><Button variant="ghost" onClick={onClose}>Close</Button></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      <label className="text-xs text-muted-foreground">Category<select value={categoryId} onChange={(e) => { setPage(1); setCategoryId(e.target.value); }} className={`${controlClass} mt-1 w-full`}><option value="">All categories</option>{categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-xs text-muted-foreground">Search products<span className="relative mt-1 block"><Search className="absolute left-2.5 top-2.5 size-4"/><input value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} className={`${controlClass} w-full pl-8`} placeholder="Name or product code" /></span></label>
    </div>
    <div className="mt-4 flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 p-3">
      <label className="text-xs">Adjustment<select className={`${controlClass} mt-1 block`} value={adjustment} onChange={(e) => setAdjustment(e.target.value as typeof adjustment)}><option value="NONE">Manual entry</option><option value="FIXED">Fixed rupee amount</option><option value="PERCENT">Percentage</option></select></label>
      {adjustment !== 'NONE' && <><label className="text-xs">Direction<select className={`${controlClass} mt-1 block`} value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}><option value="INCREASE">Increase</option><option value="DECREASE">Decrease</option></select></label><label className="text-xs">Amount<input type="number" min="0.01" step="0.01" value={adjustmentValue} onChange={(e) => setAdjustmentValue(e.target.value)} className={`${controlClass} mt-1 block w-36`} /></label><Button size="sm" variant="outline" onClick={applyAdjustment}>Apply to selected</Button></>}
      <span className="ml-auto text-xs text-muted-foreground">{Object.keys(selected).length} selected</span>
    </div>
    <div className="mt-3 rounded-md border"><table className="w-full text-sm"><thead className="sticky top-0 z-10 bg-[#F4F6F4] border-b border-border text-left text-xs shadow-2xs"><tr><th className="p-2">Pick</th><th className="p-2">Product</th><th className="p-2">Current rate</th><th className="p-2">New rate (₹)</th></tr></thead><tbody>{products.map((product) => {
      const oldFirst = currentValue(product); const oldSecond = currentSecond(product); const pair = newValues[product.id] || { first: fromPaise(oldFirst), second: fromPaise(oldSecond) };
      return <tr key={product.id} className="border-t"><td className="p-2"><input type="checkbox" checked={Boolean(selected[product.id])} onChange={(e) => changeSelected(product, e.target.checked)} aria-label={`Select ${product.name}`} /></td><td className="p-2"><span className="font-medium">{product.name}</span><span className="ml-2 text-xs text-muted-foreground">{product.categoryName} · {product.pricingModel.replaceAll('_', ' ')}</span></td><td className="p-2 whitespace-nowrap">{product.pricingModel === 'RANGE_PER_PIECE' ? `${money(oldFirst)}–${money(oldSecond)}/pc` : `${money(oldFirst)}/${product.pricingModel === 'FIXED_PER_KG' ? 'kg' : 'pc'}`}</td><td className="p-2"><div className="flex gap-1"><input type="number" min="0.01" step="0.01" disabled={!selected[product.id]} value={pair.first} onChange={(e) => setNewValues((prev) => ({ ...prev, [product.id]: { ...pair, first: e.target.value } }))} aria-label={`${product.name} new rate in rupees`} className={`${controlClass} w-28`} />{product.pricingModel === 'RANGE_PER_PIECE' && <input type="number" min="0.01" step="0.01" disabled={!selected[product.id]} value={pair.second} onChange={(e) => setNewValues((prev) => ({ ...prev, [product.id]: { ...pair, second: e.target.value } }))} aria-label={`${product.name} new maximum rate in rupees`} className={`${controlClass} w-28`} />}</div></td></tr>;
    })}{!products.length && <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">No active products match these filters.</td></tr>}</tbody></table><footer className="flex items-center justify-between border-t p-2 text-xs text-muted-foreground"><span>{totalProducts} products · page {page} of {Math.max(1, Math.ceil(totalProducts / 50))}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page * 50 >= totalProducts} onClick={() => setPage((current) => current + 1)}>Next</Button></div></footer></div>
    {Object.keys(selected).length > 0 && <section className="mt-3 rounded-md border bg-soft-green/40 p-3"><h3 className="text-sm font-semibold">Confirmation preview</h3><ul className="mt-2 space-y-1 text-xs">{Object.values(selected).map((product) => { const pair = newValues[product.id] || { first: '', second: '' }; return <li key={product.id}>{product.name}: {product.pricingModel === 'RANGE_PER_PIECE' ? `${money(currentValue(product))}–${money(currentSecond(product))} → ${money(toPaise(pair.first))}–${money(toPaise(pair.second))}/pc` : `${money(currentValue(product))} → ${money(toPaise(pair.first))}/${product.pricingModel === 'FIXED_PER_KG' ? 'kg' : 'pc'}`}</li>; })}</ul></section>}
    <label className="mt-3 block text-xs">Required reason<input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={`${controlClass} mt-1 w-full`} placeholder="e.g. Weekly supplier market review" /></label>
    {error && <p role="alert" className="mt-3 rounded-md border border-destructive/30 bg-danger-soft p-3 text-sm text-destructive">{error}</p>}
    <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={busy || !reason.trim() || updates.length === 0} onClick={() => void publish()}>Publish {updates.length} {updates.length === 1 ? 'rate' : 'rates'}</Button></div>
  </DialogSurface>;
}

const controlClass = 'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
