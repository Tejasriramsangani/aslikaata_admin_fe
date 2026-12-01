'use client';

/* eslint-disable @next/next/no-img-element -- catalogue images are runtime-managed Cloudinary URLs. */

import { useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { Button, DialogSurface } from '../ui';

export type PublishableMaterial = {
  id: string;
  name: string;
  imageUrl?: string | null;
  pricingModel: 'FIXED_PER_KG' | 'FIXED_PER_PIECE' | 'RANGE_PER_PIECE';
  activeRateId?: string;
  ratePerKgPaise?: number;
  indicativeMinPerKgPaise?: number | null;
  indicativeMaxPerKgPaise?: number | null;
  ratePerPiecePaise?: number;
  minimumPerPiecePaise?: number;
  maximumPerPiecePaise?: number;
};

const money = (paise?: number) => paise == null ? 'Unpriced' : `₹${(paise / 100).toFixed(2)}`;
const parsePaise = (value: string) => /^\d+(?:\.\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value) * 100) : NaN;
const rateChange = (previous: number | undefined, next: number) => {
  if (previous == null) return 'First published rate';
  const difference = next - previous;
  const sign = difference > 0 ? '+' : difference < 0 ? '?' : '';
  const percentage = previous > 0 ? ` (${sign}${Math.abs((difference / previous) * 100).toFixed(2)}%)` : '';
  return `${sign}${money(Math.abs(difference))}${percentage}`;
};

export function RatePublishDialog({ material, onClose, onPublished }: { material: PublishableMaterial; onClose: () => void; onPublished: () => void }) {
  const [rate, setRate] = useState('');
  const [maximum, setMaximum] = useState('');
  const [indicativeMinimum, setIndicativeMinimum] = useState(material.indicativeMinPerKgPaise == null ? '' : (material.indicativeMinPerKgPaise / 100).toFixed(2));
  const [indicativeMaximum, setIndicativeMaximum] = useState(material.indicativeMaxPerKgPaise == null ? '' : (material.indicativeMaxPerKgPaise / 100).toFixed(2));
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isRange = material.pricingModel === 'RANGE_PER_PIECE';
  const isKg = material.pricingModel === 'FIXED_PER_KG';
  const oldRate = isRange
    ? `${money(material.minimumPerPiecePaise)}–${money(material.maximumPerPiecePaise)}/pc`
    : `${money(isKg ? material.ratePerKgPaise : material.ratePerPiecePaise)}/${isKg ? 'kg' : 'pc'}`;
  const first = parsePaise(rate);
  const last = parsePaise(maximum);
  const indicativeMin = indicativeMinimum ? parsePaise(indicativeMinimum) : undefined;
  const indicativeMax = indicativeMaximum ? parsePaise(indicativeMaximum) : undefined;
  const valid = Number.isSafeInteger(first) && first > 0 && first <= 100_000_000 &&
    (!isRange || Number.isSafeInteger(last) && last >= first && last <= 100_000_000) &&
    (!isKg || (!indicativeMinimum && !indicativeMaximum) || (Number.isSafeInteger(indicativeMin) && Number.isSafeInteger(indicativeMax) && Number(indicativeMin) > 0 && Number(indicativeMax) >= Number(indicativeMin) && Number(indicativeMax) <= 100_000_000));
  const nextRate = isRange ? `${money(first)}–${money(last)}/pc` : `${money(first)}/${isKg ? 'kg' : 'pc'}`;
  const previousFixed = isKg ? material.ratePerKgPaise : material.ratePerPiecePaise;

  const publish = async () => {
    if (!valid) return;
    setBusy(true);
    setError('');
    const payload = {
      productId: material.id,
      expectedRateId: material.activeRateId,
      pricingModel: material.pricingModel,
      reason: reason.trim() || 'Rate update (no additional reason provided)',
      ...(isKg && indicativeMin != null && indicativeMax != null ? { indicativeMinPerKgPaise: indicativeMin, indicativeMaxPerKgPaise: indicativeMax } : {}),
      ...(isKg ? { ratePerKg: first } : isRange ? { minimumPerPiece: first, maximumPerPiece: last } : { ratePerPiece: first }),
    };
    const result = await adminApiClient.post('/admin/catalog/rates/publish', payload);
    setBusy(false);
    if (!result.success) {
      setError(result.error || 'Rate publishing failed. Refresh and try again.');
      setConfirm(false);
      return;
    }
    onPublished();
  };

  return <DialogSurface label="Publish scrap rate" onClose={onClose} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto bg-card p-4">
    <div className="flex items-center gap-3">
      {material.imageUrl ? <img src={material.imageUrl} alt={`${material.name} product`} className="size-14 rounded-md border object-cover" /> : <div className="flex size-14 items-center justify-center rounded-md border bg-muted text-xs text-muted-foreground">No image</div>}
      <div><h2 className="text-lg font-bold">Update Scrap Rate</h2><p className="text-sm text-muted-foreground">{material.name} · {material.pricingModel.replaceAll('_', ' ')}</p></div>
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    <section aria-label="Rate comparison" className="mt-4 grid gap-3 rounded-md border bg-muted/30 p-3 text-sm sm:grid-cols-2">
      <div><p className="text-xs text-muted-foreground">Current published rate</p><p className="font-semibold">{oldRate}</p></div>
      <div><p className="text-xs text-muted-foreground">New rate</p><p className="font-semibold">{rate ? nextRate : 'Enter a rate below'}</p></div>
      {isKg && <div className="sm:col-span-2"><p className="text-xs text-muted-foreground">Indicative range (optional)</p><div className="mt-1 grid grid-cols-2 gap-2"><label className="text-xs">Minimum ₹/kg<input type="number" min="0.01" step="0.01" value={indicativeMinimum} onChange={(event) => { setIndicativeMinimum(event.target.value); setConfirm(false); }} className="mt-1 w-full rounded-md border p-2 text-sm" /></label><label className="text-xs">Maximum ₹/kg<input type="number" min="0.01" step="0.01" value={indicativeMaximum} onChange={(event) => { setIndicativeMaximum(event.target.value); setConfirm(false); }} className="mt-1 w-full rounded-md border p-2 text-sm" /></label></div></div>}
      <div className="sm:col-span-2"><p className="text-xs text-muted-foreground">Rate difference</p><p>{isRange ? <>Minimum: {rate ? rateChange(material.minimumPerPiecePaise, first) : '—'} · Maximum: {maximum ? rateChange(material.maximumPerPiecePaise, last) : '—'}</> : rate ? rateChange(previousFixed, first) : '—'}</p></div>
    </section>
    <label className="mt-4 block text-xs">{isRange ? 'Minimum ₹/piece' : `New rate ₹/${isKg ? 'kg' : 'piece'}`}<input type="number" min="0.01" step="0.01" value={rate} onChange={(e) => { setRate(e.target.value); setConfirm(false); }} className="mt-1 w-full rounded-md border p-2 text-sm" /></label>
    {isRange && <label className="mt-3 block text-xs">Maximum ₹/piece<input type="number" min="0.01" step="0.01" value={maximum} onChange={(e) => { setMaximum(e.target.value); setConfirm(false); }} className="mt-1 w-full rounded-md border p-2 text-sm" /></label>}
    <label className="mt-3 block text-xs">Reason or note (optional)<textarea maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setConfirm(false); }} className="mt-1 w-full rounded-md border p-2 text-sm" /><span className="mt-1 block text-muted-foreground">If blank, rate history records that no additional reason was provided.</span></label>
    {confirm && <p role="status" className="mt-3 rounded-md bg-muted p-3 text-sm">Confirm publication: {oldRate} → {nextRate}. Existing completed pickups retain their saved amounts.</p>}
    <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button>{confirm ? <Button loading={busy} disabled={!valid || busy} onClick={() => void publish()}>Publish Rate</Button> : <Button disabled={!valid} onClick={() => setConfirm(true)}>Review change</Button>}</div>
  </DialogSurface>;
}
