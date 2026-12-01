'use client';

import { Button, DialogSurface, Skeleton } from '../ui';

type Model = 'FIXED_PER_KG' | 'FIXED_PER_PIECE' | 'RANGE_PER_PIECE';
type RateShape = { pricingModel: Model; ratePerKg?: number | null; ratePerPiece?: number | null; minimumPerPiece?: number | null; maximumPerPiece?: number | null };
type Revision = { id: string; pricingModel: Model; ratePerKgPaise?: number | null; ratePerPiecePaise?: number | null; minimumPerPiecePaise?: number | null; maximumPerPiecePaise?: number | null; previousRateSnapshot?: RateShape | null; changeReason?: string; effectiveFrom: string; effectiveTo?: string | null; publishedAt?: string; actor: { name: string; role: string } };
type History = { items: Revision[]; total: number; page: number; limit: number };
const money = (paise?: number | null) => paise == null ? 'Unavailable' : `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value?: string | null) => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Unavailable';
const rate = (model: Model, kg?: number | null, piece?: number | null, min?: number | null, max?: number | null) => model === 'RANGE_PER_PIECE' ? `${money(min)}–${money(max)}/pc` : model === 'FIXED_PER_PIECE' ? `${money(piece)}/pc` : `${money(kg)}/kg`;

export function RateHistoryDialog({ materialName, history, onPageChange, onClose }: { materialName: string; history: History | null; onPageChange: (page: number) => void; onClose: () => void }) {
  return <DialogSurface label="Rate history" onClose={onClose} className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto bg-card">
    <header className="border-b p-4"><h2 className="text-lg font-bold">{materialName} rate history</h2><p className="mt-1 text-xs text-muted-foreground">Published revisions, newest first.</p></header>
    {!history ? <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : history.items.length ?
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>{['Previous', 'Published rate', 'Effective from', 'Effective to', 'Published at', 'Actor', 'Reason'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5 font-semibold">{label}</th>)}</tr></thead><tbody>{history.items.map((item) => <tr key={item.id} className="border-t">
        <td className="whitespace-nowrap px-3 py-2.5">{item.previousRateSnapshot ? rate(item.previousRateSnapshot.pricingModel, item.previousRateSnapshot.ratePerKg, item.previousRateSnapshot.ratePerPiece, item.previousRateSnapshot.minimumPerPiece, item.previousRateSnapshot.maximumPerPiece) : 'Initial or legacy revision'}</td>
        <td className="whitespace-nowrap px-3 py-2.5 font-semibold">{rate(item.pricingModel, item.ratePerKgPaise, item.ratePerPiecePaise, item.minimumPerPiecePaise, item.maximumPerPiecePaise)}</td>
        <td className="whitespace-nowrap px-3 py-2.5 text-xs">{date(item.effectiveFrom)}</td><td className="whitespace-nowrap px-3 py-2.5 text-xs">{item.effectiveTo ? date(item.effectiveTo) : 'Current'}</td>
        <td className="whitespace-nowrap px-3 py-2.5 text-xs">{date(item.publishedAt)}</td><td className="px-3 py-2.5">{item.actor.name}<span className="block text-xs text-muted-foreground">{item.actor.role}</span></td>
        <td className="min-w-40 px-3 py-2.5">{item.changeReason || 'Legacy revision'}</td>
      </tr>)}</tbody></table></div> : <p className="p-10 text-center text-sm text-muted-foreground">No rate history exists for this material.</p>}
    {history && <footer className="flex items-center justify-between border-t p-3 text-xs text-muted-foreground"><span>{history.total ? `${(history.page - 1) * history.limit + 1}–${Math.min(history.page * history.limit, history.total)} of ${history.total} revisions` : 'No revisions'}</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={history.page <= 1} onClick={() => onPageChange(history.page - 1)}>Previous</Button><span>Page {history.page} / {Math.max(1, Math.ceil(history.total / history.limit))}</span><Button size="sm" variant="outline" disabled={history.page * history.limit >= history.total} onClick={() => onPageChange(history.page + 1)}>Next</Button><Button variant="outline" onClick={onClose}>Close</Button></div></footer>}
  </DialogSurface>;
}
