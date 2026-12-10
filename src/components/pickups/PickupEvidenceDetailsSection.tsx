"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileWarning,
  History,
  ImageOff,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { PickupEvidenceViewerModal, type ViewerPhotoItem } from './PickupEvidenceViewerModal';

interface EvidenceSummary {
  pickupId: string;
  pickupCode: string;
  status: string;
  scheduledDate: string;
  customerPhotoCount: number;
  activeVerifiedCustomerPhotoCount: number;
  customerUploadFailureCount: number;
  purchasedLineCount: number;
  verifiedEmployeeLineCount: number;
  missingEmployeeLineCount: number;
  pendingEmployeeLineCount: number;
  failedEmployeeLineCount: number;
  finalizedEmployeeEvidenceCount: number;
  coveragePercent: number | null;
  applicabilityStatus: string;
  finalizationStatus: string;
  evidenceStatus: string;
  lastEvidenceActivityAt: string | null;
  exceptions: Array<{ code: string; severity: string; message: string; lineItemId?: string; evidenceId?: string }>;
  reviews: Array<{ reviewId: string; exceptionCode: string; outcome: string; notes: string; reviewerRole: string; reviewedAtServer: string }>;
}

interface CustomerPhotoItem {
  photoId: string;
  mediaSource: 'CUSTOMER_UPLOAD';
  status: string;
  format?: string;
  bytes?: number;
  width?: number;
  height?: number;
  createdAt: string;
  verifiedAt?: string | null;
  removedAt?: string | null;
  supersededAt?: string | null;
  mediaPath: string | null;
}

interface EmployeeLineItem {
  lineItemId: string;
  productId?: string | null;
  isCustom?: boolean;
  categoryName?: string | null;
  productName: string;
  unit: string;
  netWeightGrams: number;
  pieceCount: number;
  pieceIds?: string[];
  pieceEvidence?: Array<{ pieceId: string; pieceNumber: number; evidenceId: string | null; status: string;
    capturingEmployeeId: string | null; verifiedAt: string | null; mediaPath: string | null }>;
  ratePerKgSnapshot: number;
  appliedUnitRatePaise: number;
  amount: number;
  finalized: boolean;
  evidenceState: string;
  activeEvidence: {
    evidenceId: string;
    status: string;
    capturingEmployeeId: string;
    format?: string;
    bytes?: number;
    width?: number;
    height?: number;
    uploadedAt?: string | null;
    verifiedAt?: string | null;
    finalizedAt?: string | null;
    failureCode?: string | null;
    mediaPath: string | null;
  } | null;
  history: Array<{
    evidenceId: string;
    status: string;
    capturingEmployeeId: string;
    createdAt: string;
    failureCode?: string | null;
  }>;
}

interface TimelineEventItem {
  id: string;
  category: string;
  eventType: string;
  actorType: string;
  actorId: string;
  occurredAt: string;
  description: string;
}

type SubTab = 'overview' | 'customer' | 'employee' | 'timeline' | 'exceptions';

export const PickupEvidenceDetailsSection: React.FC<{ pickupId: string }> = ({ pickupId }) => {
  const [tab, setTab] = useState<SubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<EvidenceSummary | null>(null);
  const [activeCustPhotos, setActiveCustPhotos] = useState<CustomerPhotoItem[]>([]);
  const [histCustPhotos, setHistCustPhotos] = useState<CustomerPhotoItem[]>([]);
  const [empLines, setEmpLines] = useState<EmployeeLineItem[]>([]);
  const [timeline, setTimeline] = useState<TimelineEventItem[]>([]);
  const [timelineFilter, setTimelineFilter] = useState<string>('ALL');
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [viewer, setViewer] = useState<{ items: ViewerPhotoItem[]; index: number } | null>(null);
  const [reviewOutcome, setReviewOutcome] = useState<'REVIEWED' | 'INVESTIGATING' | 'RESOLVED_NO_ACTION'>('REVIEWED');
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);

  const objectUrlsRef = useRef<string[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, custRes, empRes, timeRes] = await Promise.all([
        adminApiClient.get<EvidenceSummary>(`/admin/pickups/${encodeURIComponent(pickupId)}/evidence/summary`),
        adminApiClient.get<{ activePhotos: CustomerPhotoItem[]; historicalPhotos: CustomerPhotoItem[] }>(
          `/admin/pickups/${encodeURIComponent(pickupId)}/evidence/customer-photos`,
        ),
        adminApiClient.get<{ lines: EmployeeLineItem[] }>(
          `/admin/pickups/${encodeURIComponent(pickupId)}/evidence/employee-photos`,
        ),
        adminApiClient.get<{ events: TimelineEventItem[] }>(
          `/admin/pickups/${encodeURIComponent(pickupId)}/evidence/timeline`,
        ),
      ]);

      if (!sumRes.success || !sumRes.data) {
        setError(sumRes.error || 'Could not load pickup evidence.');
        setLoading(false);
        return;
      }

      setSummary(sumRes.data);
      const activeC = custRes.data?.activePhotos || [];
      setActiveCustPhotos(activeC);
      setHistCustPhotos(custRes.data?.historicalPhotos || []);
      const lines = empRes.data?.lines || [];
      setEmpLines(lines);
      setTimeline(timeRes.data?.events || []);

      const nextUrls: Record<string, string> = {};
      await Promise.all([
        ...activeC.map(async (p) => {
          if (!p.mediaPath) return;
          const blob = await adminApiClient.getBlob(p.mediaPath);
          if (blob) {
            const url = URL.createObjectURL(blob);
            objectUrlsRef.current.push(url);
            nextUrls[p.photoId] = url;
          }
        }),
        ...lines.map(async (l) => {
          if (!l.activeEvidence?.mediaPath) return;
          const blob = await adminApiClient.getBlob(l.activeEvidence.mediaPath);
          if (blob) {
            const url = URL.createObjectURL(blob);
            objectUrlsRef.current.push(url);
            nextUrls[l.activeEvidence.evidenceId] = url;
          }
        }),
        ...lines.flatMap((line) => (line.pieceEvidence || []).map(async (piece) => {
          if (!piece.mediaPath || !piece.evidenceId) return;
          const blob = await adminApiClient.getBlob(piece.mediaPath);
          if (blob) {
            const url = URL.createObjectURL(blob);
            objectUrlsRef.current.push(url);
            nextUrls[piece.evidenceId] = url;
          }
        })),
      ]);
      setMediaUrls(nextUrls);
    } catch {
      setError('Failed to load evidence details.');
    } finally {
      setLoading(false);
    }
  }, [pickupId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      for (const u of objectUrlsRef.current) {
        try { URL.revokeObjectURL(u); } catch { /* ignore */ }
      }
      objectUrlsRef.current = [];
    };
  }, [loadAll]);

  const openCustomerViewer = (startIndex: number) => {
    const items: ViewerPhotoItem[] = activeCustPhotos.map((p, idx) => ({
      id: p.photoId,
      sourceLabel: 'Customer Scrap Photo',
      title: `Customer Photo #${idx + 1}`,
      subtitle: summary?.pickupCode,
      objectUrl: mediaUrls[p.photoId] || null,
      status: p.status,
      metadata: [
        { label: 'Source', value: 'CUSTOMER_UPLOAD (Optional)' },
        { label: 'Pickup', value: summary?.pickupCode || pickupId },
        { label: 'Verification', value: p.status },
        { label: 'Uploaded', value: p.createdAt ? new Date(p.createdAt).toLocaleString('en-IN') : 'Not Available' },
        { label: 'Dimensions', value: p.width && p.height ? `${p.width}×${p.height}` : 'Not Available' },
      ],
    }));
    setViewer({ items, index: startIndex });
  };

  const openEmployeeViewer = (lineId: string, evidenceId?: string) => {
    const covered: Array<{ line: EmployeeLineItem; evidence: { evidenceId: string; status: string; capturingEmployeeId: string | null; verifiedAt: string | null }; title: string }> = empLines.flatMap((line) => line.pieceEvidence?.length
      ? line.pieceEvidence.filter((piece) => piece.evidenceId && mediaUrls[piece.evidenceId]).map((piece) => ({ line,
          evidence: { evidenceId: piece.evidenceId!, status: piece.status, capturingEmployeeId: piece.capturingEmployeeId, verifiedAt: piece.verifiedAt },
          title: `${line.productName} · Piece ${piece.pieceNumber}` }))
      : line.activeEvidence && mediaUrls[line.activeEvidence.evidenceId]
        ? [{ line, evidence: { evidenceId: line.activeEvidence.evidenceId, status: line.activeEvidence.status,
            capturingEmployeeId: line.activeEvidence.capturingEmployeeId, verifiedAt: line.activeEvidence.verifiedAt ?? null }, title: line.productName }] : []);
    const items: ViewerPhotoItem[] = covered.map(({ line: l, evidence, title }) => ({
      id: evidence.evidenceId!,
      sourceLabel: 'Employee Purchase Evidence',
      title,
      subtitle: `Line ${l.lineItemId.slice(0, 8)}`,
      objectUrl: mediaUrls[evidence.evidenceId!] || null,
      status: evidence.status,
      metadata: [
        { label: 'Source', value: 'EMPLOYEE_CAMERA (Mandatory)' },
        { label: 'Pickup', value: summary?.pickupCode || pickupId },
        { label: 'Weight / Qty', value: l.unit === 'KG' ? `${(l.netWeightGrams / 1000).toFixed(2)} kg` : `${l.pieceCount} pcs` },
        { label: 'Amount', value: `₹${(l.amount / 100).toFixed(2)}` },
        { label: 'Status', value: evidence.status },
        { label: 'Capturing Employee', value: evidence.capturingEmployeeId || 'Not Available' },
        { label: 'Verified At', value: evidence.verifiedAt ? new Date(evidence.verifiedAt).toLocaleString('en-IN') : 'Not Available' },
      ],
    }));
    const idx = Math.max(0, covered.findIndex(({ line, evidence }) => line.lineItemId === lineId && (!evidenceId || evidence.evidenceId === evidenceId)));
    if (items.length > 0) setViewer({ items, index: idx });
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewNotes.trim() || reviewSaving) return;
    setReviewSaving(true);
    try {
      const code = summary?.exceptions[0]?.code || 'MANUAL_AUDIT_NOTE';
      await adminApiClient.post(`/admin/pickups/${encodeURIComponent(pickupId)}/evidence/reviews`, {
        exceptionCode: code,
        outcome: reviewOutcome,
        notes: reviewNotes.trim(),
      });
      setReviewNotes('');
      await loadAll();
    } finally {
      setReviewSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 flex items-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#1B5E3A]" />
        <span>Loading Photos &amp; Evidence…</span>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-center justify-between">
        <span>{error || 'Evidence unavailable.'}</span>
        <button type="button" onClick={() => void loadAll()} className="underline font-bold cursor-pointer">
          Retry
        </button>
      </div>
    );
  }

  const filteredTimeline = timelineFilter === 'ALL' ? timeline : timeline.filter((t) => t.category === timelineFilter);

  return (
    <section aria-label="Photos and Evidence" className="rounded-2xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-5 space-y-4">
      {/* Section Header & Summary Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#1B5E3A]" />
            <span>Photos &amp; Evidence</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Customer scrap photos remain optional preparation references; employee purchase-line photos are mandatory per line.
          </p>
        </div>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-800">
          {summary.evidenceStatus.replaceAll('_', ' ')}
        </span>
      </div>

      {/* Compact Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <span className="text-[11px] text-slate-500 block">Customer Photos</span>
          <strong className="text-sm text-slate-900">{summary.customerPhotoCount}</strong>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <span className="text-[11px] text-slate-500 block">Purchased Lines</span>
          <strong className="text-sm text-slate-900">{summary.purchasedLineCount}</strong>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <span className="text-[11px] text-slate-500 block">Verified Employee</span>
          <strong className="text-sm text-[#1B5E3A]">
            {summary.verifiedEmployeeLineCount}/{summary.purchasedLineCount}
          </strong>
          {summary.finalizedEmployeeEvidenceCount > 0 && (
            <span className="text-[10px] text-slate-500 block">
              {summary.finalizedEmployeeEvidenceCount} finalized photo{summary.finalizedEmployeeEvidenceCount === 1 ? '' : 's'}
            </span>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <span className="text-[11px] text-slate-500 block">Coverage</span>
          <strong className="text-sm text-slate-900">
            {summary.coveragePercent == null ? summary.applicabilityStatus : `${summary.coveragePercent}%`}
          </strong>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <span className="text-[11px] text-slate-500 block">Missing Lines</span>
          <strong className={`text-sm ${summary.missingEmployeeLineCount > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {summary.missingEmployeeLineCount}
          </strong>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(
          [
            ['overview', 'Overview & Comparison'],
            ['customer', `Customer Photos (${activeCustPhotos.length})`],
            ['employee', `Employee Evidence (${empLines.length})`],
            ['timeline', `Evidence Activity (${timeline.length})`],
            ['exceptions', `Exceptions & Review (${summary.exceptions.length})`],
          ] as Array<[SubTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
              tab === id ? 'bg-[#1B5E3A] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab: Overview & Side-by-Side Comparison */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left: Customer Scrap Photos */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Customer Scrap Photos</h4>
              <p className="text-[11px] text-slate-500">
                Photos shared by the customer before pickup to help the collection team prepare.
              </p>
            </div>
            {activeCustPhotos.length === 0 ? (
              <div className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">
                <p className="font-semibold text-slate-700">No customer photos shared</p>
                <p className="text-[11px] mt-0.5">The customer did not add scrap photos for this pickup.</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {activeCustPhotos.map((p, i) => (
                  <button
                    key={p.photoId}
                    type="button"
                    onClick={() => openCustomerViewer(i)}
                    className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer"
                  >
                    {mediaUrls[p.photoId] ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={mediaUrls[p.photoId]} alt={`Customer scrap ${i + 1}`} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <ImageOff className="w-4 h-4" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Employee Purchase Evidence */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Employee Purchase Evidence</h4>
              <p className="text-[11px] text-slate-500">
                Mandatory per-line purchase photographs captured during weighing.
              </p>
            </div>
            {empLines.length === 0 ? (
              <div className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">
                <p className="font-semibold text-slate-700">No purchased scrap lines recorded</p>
              </div>
            ) : (
              <div className="space-y-2">
                {empLines.map((line) => (
                  <div
                    key={line.lineItemId}
                    className="rounded-lg border border-slate-200 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-bold text-slate-900 truncate">{line.productName}</p>
                        {(line.isCustom || line.productId === null || line.categoryName === 'Others') && (
                          <span className="rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[10px] font-semibold text-[#1B5E3A]">
                            {line.categoryName || 'Others'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {line.unit === 'KG' ? `${(line.netWeightGrams / 1000).toFixed(2)} kg` : `${line.pieceCount} pcs`} · ₹
                        {(line.amount / 100).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          line.evidenceState === 'FINALIZED' || line.evidenceState === 'VERIFIED'
                            ? 'bg-emerald-50 text-[#1B5E3A]'
                            : line.evidenceState === 'FAILED'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {line.evidenceState === 'FINALIZED'
                          ? 'Finalized'
                          : line.evidenceState === 'VERIFIED'
                            ? 'Verified Photo'
                            : line.evidenceState === 'MISSING'
                              ? 'Photo Missing'
                              : line.evidenceState}
                      </span>
                      {line.activeEvidence && mediaUrls[line.activeEvidence.evidenceId] && (
                        <button
                          type="button"
                          onClick={() => openEmployeeViewer(line.lineItemId)}
                          aria-label={`View photo for ${line.productName}`}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    </div>
                    {line.unit === 'PIECE' && !!line.pieceEvidence?.length && (
                      <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2">
                        {line.pieceEvidence.map((piece) => (
                          <button key={piece.pieceId} type="button" disabled={!piece.evidenceId || !mediaUrls[piece.evidenceId]}
                            onClick={() => openEmployeeViewer(line.lineItemId, piece.evidenceId || undefined)}
                            className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-left disabled:cursor-default">
                            {piece.evidenceId && mediaUrls[piece.evidenceId] ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src={mediaUrls[piece.evidenceId]} alt={`${line.productName} piece ${piece.pieceNumber}`} className="aspect-square w-full object-cover" />
                            ) : <div className="flex aspect-square items-center justify-center text-slate-400"><ImageOff size={18} /></div>}
                            <span className="block px-1.5 py-1 text-[10px] font-semibold">Piece {piece.pieceNumber} · {piece.status}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Customer Photos (Active + Historical) */}
      {tab === 'customer' && (
        <div className="space-y-4">
          {activeCustPhotos.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-6 text-center text-xs text-slate-500">
              <p className="font-bold text-slate-700">No customer photos shared</p>
              <p className="mt-1">The customer did not add scrap photos for this pickup.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {activeCustPhotos.map((p, i) => (
                <div key={p.photoId} className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={() => openCustomerViewer(i)}
                    className="w-full aspect-square bg-slate-100 block cursor-pointer"
                  >
                    {mediaUrls[p.photoId] ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={mediaUrls[p.photoId]} alt={`Customer photo ${i + 1}`} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <ImageOff className="w-5 h-5" />
                      </div>
                    )}
                  </button>
                  <div className="p-2 text-[11px] space-y-0.5">
                    <span className="font-bold text-[#1B5E3A]">{p.status}</span>
                    <p className="text-slate-500">{new Date(p.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {histCustPhotos.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <h5 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Historical Customer Photo Attempts ({histCustPhotos.length})</span>
              </h5>
              <div className="space-y-1 text-[11px] text-slate-600">
                {histCustPhotos.map((hp) => (
                  <div key={hp.photoId} className="flex items-center justify-between border-t border-slate-100 pt-1">
                    <span>{hp.photoId.slice(0, 12)} · {hp.status}</span>
                    <span>{new Date(hp.removedAt || hp.supersededAt || hp.createdAt).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Employee Purchase-Line Evidence */}
      {tab === 'employee' && (
        <div className="space-y-3">
          {empLines.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-6 text-center text-xs text-slate-500">
              No purchased scrap lines recorded for this pickup.
            </div>
          ) : (
            empLines.map((line) => (
              <div key={line.lineItemId} className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col sm:flex-row gap-3">
                <div className="w-24 h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
                  {line.activeEvidence && mediaUrls[line.activeEvidence.evidenceId] ? (
                    <button
                      type="button"
                      onClick={() => openEmployeeViewer(line.lineItemId)}
                      className="w-full h-full cursor-pointer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={mediaUrls[line.activeEvidence.evidenceId]} alt={line.productName} className="w-full h-full object-cover" />
                    </button>
                  ) : (
                    <ImageOff className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="font-bold text-slate-900">{line.productName}</h5>
                    <div className="flex items-center gap-1.5">
                      {line.evidenceState === 'VERIFIED' || line.evidenceState === 'FINALIZED' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#1B5E3A] text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Verified Photo
                        </span>
                      ) : line.evidenceState === 'FAILED' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold">
                          <FileWarning className="w-3 h-3" /> Verification Failed
                        </span>
                      ) : line.evidenceState === 'PENDING' || line.evidenceState === 'UPLOADED' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold">
                          <Clock className="w-3 h-3" /> Awaiting Verification
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold">
                          <AlertTriangle className="w-3 h-3" /> Photo Missing
                        </span>
                      )}
                      {line.finalized && line.evidenceState === 'FINALIZED' && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                          Finalized
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-slate-600">
                    Line: <span className="font-mono text-[11px]">{line.lineItemId}</span> · Weight:{' '}
                    <strong>{line.unit === 'KG' ? `${(line.netWeightGrams / 1000).toFixed(2)} kg` : `${line.pieceCount} pcs`}</strong> ·
                    Amount: <strong>₹{(line.amount / 100).toFixed(2)}</strong>
                  </p>
                  {line.activeEvidence && (
                    <p className="text-[11px] text-slate-500">
                      Captured by: {line.activeEvidence.capturingEmployeeId}
                      {line.activeEvidence.verifiedAt ? ` · Verified ${new Date(line.activeEvidence.verifiedAt).toLocaleString('en-IN')}` : ''}
                    </p>
                  )}
                  {line.history.length > 1 && (
                    <p className="text-[11px] text-slate-400">
                      {line.history.length} total capture attempts recorded for this line.
                    </p>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Evidence Activity Timeline */}
      {tab === 'timeline' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'CUSTOMER', 'EMPLOYEE', 'VERIFICATION', 'FINALIZATION', 'EXCEPTIONS'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTimelineFilter(cat)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                  timelineFilter === cat ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          {filteredTimeline.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No activity events for this filter.</p>
          ) : (
            <ol className="space-y-2 border-l-2 border-slate-200 pl-3 ml-1.5">
              {filteredTimeline.map((ev) => (
                <li key={ev.id} className="text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{ev.eventType}</span>
                    <span className="text-[11px] text-slate-400">{new Date(ev.occurredAt).toLocaleString('en-IN')}</span>
                  </div>
                  <p className="text-slate-600 mt-0.5">{ev.description}</p>
                  <p className="text-[11px] text-slate-400">Actor: {ev.actorType} ({ev.actorId})</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Tab: Exceptions & Administrative Review */}
      {tab === 'exceptions' && (
        <div className="space-y-4">
          {summary.exceptions.length === 0 ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-[#1B5E3A] font-semibold">
              No evidence integrity exceptions detected for this pickup.
            </div>
          ) : (
            <div className="space-y-2">
              {summary.exceptions.map((ex, i) => (
                <div key={`${ex.code}-${i}`} className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-rose-900">{ex.code} ({ex.severity})</p>
                    <p className="text-rose-700 mt-0.5">{ex.message}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void submitReview(e)} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
            <h5 className="text-xs font-bold text-slate-900">Record Administrative Review Note</h5>
            <p className="text-[11px] text-slate-500">
              Review notes are stored separately and never modify evidence verification, coverage, or financial records.
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                value={reviewOutcome}
                onChange={(e) => setReviewOutcome(e.target.value as typeof reviewOutcome)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="REVIEWED">Reviewed</option>
                <option value="INVESTIGATING">Investigating</option>
                <option value="RESOLVED_NO_ACTION">Resolved (No Action)</option>
              </select>
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Enter investigation note (min 5 chars)…"
                maxLength={500}
                className="flex-1 min-w-[200px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={reviewSaving || reviewNotes.trim().length < 5}
                className="px-3.5 py-1.5 rounded-lg bg-[#1B5E3A] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {reviewSaving ? 'Saving…' : 'Save Review'}
              </button>
            </div>
          </form>

          {summary.reviews.length > 0 && (
            <div className="space-y-1.5">
              {summary.reviews.map((r) => (
                <div key={r.reviewId} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>{r.outcome} · {r.exceptionCode}</span>
                    <span className="text-[11px] font-normal text-slate-500">
                      {new Date(r.reviewedAtServer).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1">{r.notes}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {viewer && (
        <PickupEvidenceViewerModal
          items={viewer.items}
          initialIndex={viewer.index}
          onClose={() => setViewer(null)}
        />
      )}
    </section>
  );
};
