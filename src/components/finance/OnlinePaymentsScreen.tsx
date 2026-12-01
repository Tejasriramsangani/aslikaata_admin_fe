"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useAdminNav } from '../../context/AdminNavContext';
import { formatInrFromPaise, mapInstructionStateToCanonicalStatus, statusLabelAndTone } from '../../lib/online-payment-contracts';

type OverviewResponse = {
  scopeDivisionId: string;
  counts: {
    totalInstructions: number;
    confirmedCount: number;
    pendingCount: number;
    underInvestigationCount: number;
    unsuccessfulCount: number;
    reversedCount: number;
    internalPostingExceptionCount: number;
    repaymentsUnderReviewCount: number;
  };
  totalsPaise: {
    totalObligationsPaise: number;
    confirmedPaise: number;
    pendingPaise: number;
    underInvestigationPaise: number;
    unsuccessfulPaise: number;
    reversedPaise: number;
    outstandingCustomerObligationsPaise: number;
  };
  companyBankBalancePaise: number | null;
  companyBankBalanceAvailable: boolean;
};

type InstructionRow = {
  _id: string;
  pickupId: string;
  customerId: string;
  employeeProfileId: string;
  divisionId: string;
  amountPaise: number;
  currency: string;
  method: 'UPI' | 'BANK_TRANSFER';
  maskedDestination: string;
  state: string;
  providerId: string | null;
  payoutProviderEnvironment: string | null;
  providerPayoutReference: string | null;
  confirmedAt: string | null;
  createdAt: string;
  hasException: boolean;
  exceptionId: string | null;
  exceptionStatus: string | null;
};

type InstructionListResponse = {
  items: InstructionRow[];
  total: number;
  page: number;
  limit: number;
};

type InstructionDetailResponse = {
  pickupInfo: {
    pickupId: string;
    customerId: string;
    employeeProfileId: string;
    divisionId: string;
    amountPaise: number;
    currency: string;
  };
  paymentInfo: {
    instructionId: string;
    method: string;
    maskedDestination: string;
    state: string;
    providerId: string | null;
    providerEnvironment: string | null;
    providerOperationId: string | null;
    providerPayoutReference: string | null;
    confirmedAt: string | null;
  };
  financialInfo: null | {
    originalObligationPaise: number;
    postings: Array<{
      _id: string;
      postingCategory: string;
      amountPaise: number;
      journalId: string;
      status: string;
      evidenceReference: string;
    }>;
  };
  timeline: Array<{
    timestamp: string;
    source: string;
    providerStatus: string;
    outcome: string;
    authenticationResult: string;
    processingStatus: string;
    evidenceReference: string;
    lastErrorCode: string | null;
  }>;
};

export function OnlinePaymentsScreen({ onSelectException }: { onSelectException?: (exceptionId: string) => void }) {
  const { admin } = useAdminAuth();
  const { selectedDivisionId } = useAdminNav();
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [list, setList] = useState<InstructionListResponse | null>(null);
  const [detail, setDetail] = useState<InstructionDetailResponse | null>(null);
  const [method, setMethod] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [exceptionOnly, setExceptionOnly] = useState(false);
  const [pickupId, setPickupId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [enquiryBusy, setEnquiryBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const qs = new URLSearchParams();
    if (selectedDivisionId !== 'all') qs.set('divisionId', selectedDivisionId);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);

    const listQs = new URLSearchParams(qs);
    if (method) listQs.set('method', method);
    if (stateFilter) listQs.set('state', stateFilter);
    if (exceptionOnly) listQs.set('exceptionOnly', 'true');
    if (pickupId.trim()) listQs.set('pickupId', pickupId.trim());
    listQs.set('page', String(page));
    listQs.set('limit', '20');

    const [ovRes, listRes] = await Promise.all([
      adminApiClient.get<OverviewResponse>(`/admin/payout-instructions/overview?${qs.toString()}`),
      adminApiClient.get<InstructionListResponse>(`/admin/payout-instructions?${listQs.toString()}`),
    ]);
    if (ovRes.success && ovRes.data) setOverview(ovRes.data);
    if (listRes.success && listRes.data) setList(listRes.data);
    if (!ovRes.success || !listRes.success) {
      setError(listRes.error || ovRes.error || 'Could not load online payments.');
    }
    setLoading(false);
  }, [selectedDivisionId, from, to, method, stateFilter, exceptionOnly, pickupId, page]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const openDetails = async (instructionId: string) => {
    setDetailLoading(true);
    setNotice('');
    const qs = selectedDivisionId !== 'all' ? `?divisionId=${encodeURIComponent(selectedDivisionId)}` : '';
    const res = await adminApiClient.get<InstructionDetailResponse>(`/admin/payout-instructions/${instructionId}${qs}`);
    if (res.success && res.data) setDetail(res.data);
    else setError(res.error || 'Could not load payment details.');
    setDetailLoading(false);
  };

  const triggerStatusEnquiry = async (instructionId: string) => {
    setEnquiryBusy(true);
    setNotice('');
    setError('');
    const res = await adminApiClient.post(`/admin/payout-instructions/${instructionId}/status-enquiry`, {});
    if (res.success) {
      setNotice('Authenticated provider status enquiry completed.');
      await Promise.all([load(), openDetails(instructionId)]);
    } else {
      setError(res.error || 'Status enquiry failed or unsupported.');
    }
    setEnquiryBusy(false);
  };

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1B5E3A]">Online Payments Overview & Transactions</h2>
          <p className="text-sm text-slate-600">
            Authoritative company payout instructions. Provider acceptance is never treated as confirmed settlement.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-lg border border-[#1B5E3A] px-3 py-2 text-sm font-semibold text-[#1B5E3A] hover:bg-emerald-50 disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      {overview && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">Total Obligations ({overview.counts.totalInstructions} txns)</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{formatInrFromPaise(overview.totalsPaise.totalObligationsPaise)}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-xs font-medium text-[#1B5E3A]">Confirmed Payments ({overview.counts.confirmedCount} txns)</p>
            <p className="mt-1 text-lg font-bold text-[#1B5E3A]">{formatInrFromPaise(overview.totalsPaise.confirmedPaise)}</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-medium text-amber-900">Pending / Processing ({overview.counts.pendingCount} txns)</p>
            <p className="mt-1 text-lg font-bold text-amber-900">{formatInrFromPaise(overview.totalsPaise.pendingPaise)}</p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
            <p className="text-xs font-medium text-rose-900">Outstanding Obligations</p>
            <p className="mt-1 text-lg font-bold text-rose-900">{formatInrFromPaise(overview.totalsPaise.outstandingCustomerObligationsPaise)}</p>
            <p className="mt-1 text-xs text-rose-700">
              Investigation: {overview.counts.underInvestigationCount} · Unsuccessful: {overview.counts.unsuccessfulCount} · Reversed: {overview.counts.reversedCount}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Internal Posting Exceptions: <strong className="text-slate-900">{overview.counts.internalPostingExceptionCount}</strong> · Controlled Repayments Under Review:{' '}
              <strong className="text-slate-900">{overview.counts.repaymentsUnderReviewCount}</strong>
            </span>
            <span>
              Company Bank Balance:{' '}
              <strong className="text-slate-900">
                {overview.companyBankBalanceAvailable ? formatInrFromPaise(overview.companyBankBalancePaise) : 'Unavailable (no live balance evidence)'}
              </strong>
            </span>
          </div>
        </div>
      )}

      <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <input
          aria-label="Pickup reference"
          placeholder="Pickup ID"
          value={pickupId}
          onChange={(e) => { setPickupId(e.target.value); setPage(1); }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
        />
        <select
          aria-label="Payment method filter"
          value={method}
          onChange={(e) => { setMethod(e.target.value); setPage(1); }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
        >
          <option value="">All methods</option>
          <option value="UPI">UPI</option>
          <option value="BANK_TRANSFER">Bank Transfer</option>
        </select>
        <select
          aria-label="Payment state filter"
          value={stateFilter}
          onChange={(e) => { setStateFilter(e.target.value); setPage(1); }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
        >
          <option value="">All statuses</option>
          <option value="COMMITTED_NOT_DISPATCHABLE">Committed</option>
          <option value="DISPATCH_ELIGIBLE">Queued</option>
          <option value="PROVIDER_ACCEPTED">Provider Accepted</option>
          <option value="UNKNOWN_OUTCOME">Outcome Unknown</option>
          <option value="SUCCESSFUL">Successful</option>
          <option value="DEFINITIVELY_FAILED">Unsuccessful</option>
          <option value="RECONCILIATION_REQUIRED">Under Investigation</option>
          <option value="REVERSED">Reversed</option>
        </select>
        <input
          type="date"
          aria-label="From date"
          value={from}
          onChange={(e) => { setFrom(e.target.value); setPage(1); }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
        />
        <input
          type="date"
          aria-label="To date"
          value={to}
          onChange={(e) => { setTo(e.target.value); setPage(1); }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
        />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={exceptionOnly} onChange={(e) => { setExceptionOnly(e.target.checked); setPage(1); }} />
          Exceptions only
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead>
            <tr className="border-b text-xs uppercase text-slate-500">
              <th className="p-2">Pickup</th>
              <th className="p-2">Amount</th>
              <th className="p-2">Method & Destination</th>
              <th className="p-2">Status</th>
              <th className="p-2">Reference</th>
              <th className="p-2">Confirmed</th>
              <th className="p-2">Exception</th>
              <th className="p-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(list?.items ?? []).map((row) => {
              const canonical = mapInstructionStateToCanonicalStatus(row.state);
              const { label, badgeClass } = statusLabelAndTone(canonical);
              return (
                <tr key={row._id} className="border-b hover:bg-slate-50">
                  <td className="p-2 font-mono text-xs">
                    {row.pickupId}
                    <span className="block text-slate-500">{row.divisionId}</span>
                  </td>
                  <td className="p-2 font-semibold">{formatInrFromPaise(row.amountPaise)}</td>
                  <td className="p-2">
                    <span className="font-medium">{row.method}</span>
                    <span className="block text-xs text-slate-500">{row.maskedDestination}</span>
                  </td>
                  <td className="p-2">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>{label}</span>
                  </td>
                  <td className="p-2 font-mono text-xs">{row.providerPayoutReference || 'Pending'}</td>
                  <td className="p-2 text-xs text-slate-600">{row.confirmedAt ? new Date(row.confirmedAt).toLocaleString('en-IN') : '—'}</td>
                  <td className="p-2 text-xs">
                    {row.hasException && row.exceptionId ? (
                      <button
                        type="button"
                        onClick={() => onSelectException?.(row.exceptionId!)}
                        className="font-semibold text-rose-700 underline"
                      >
                        {row.exceptionStatus || 'Open Exception'}
                      </button>
                    ) : (
                      'None'
                    )}
                  </td>
                  <td className="p-2">
                    <button
                      type="button"
                      onClick={() => void openDetails(row._id)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && (list?.items?.length ?? 0) === 0 && (
          <p className="p-4 text-sm text-slate-500">No online payment instructions match the current filters.</p>
        )}
      </div>

      {list && list.total > list.limit && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {list.page} of {Math.max(1, Math.ceil(list.total / list.limit))} ({list.total} total)
          </span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40">
              Previous
            </button>
            <button
              type="button"
              disabled={page * list.limit >= list.total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border px-2.5 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {detailLoading && <p className="text-sm text-slate-500">Loading transaction details…</p>}
      {detail && (
        <div className="space-y-4 rounded-xl border border-[#1B5E3A]/30 bg-emerald-50/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#1B5E3A]">Transaction Details — {detail.paymentInfo.instructionId}</h3>
            <div className="flex gap-2">
              {admin?.role === 'SUPER_ADMIN' && (
                <button
                  type="button"
                  disabled={enquiryBusy}
                  onClick={() => void triggerStatusEnquiry(detail.paymentInfo.instructionId)}
                  className="rounded-lg bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {enquiryBusy ? 'Enquiring…' : 'Request Status Enquiry'}
                </button>
              )}
              <button type="button" onClick={() => setDetail(null)} className="rounded border px-2.5 py-1 text-xs">
                Close
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3 text-xs">
            <div className="rounded-lg border bg-white p-3 space-y-1">
              <p className="font-bold text-slate-700">Pickup Information</p>
              <p>Pickup: <span className="font-mono">{detail.pickupInfo.pickupId}</span></p>
              <p>Customer: <span className="font-mono">{detail.pickupInfo.customerId}</span></p>
              <p>Employee: <span className="font-mono">{detail.pickupInfo.employeeProfileId}</span></p>
              <p>Location: <span className="font-mono">{detail.pickupInfo.divisionId}</span></p>
              <p>Purchase Amount: <strong>{formatInrFromPaise(detail.pickupInfo.amountPaise)}</strong></p>
            </div>
            <div className="rounded-lg border bg-white p-3 space-y-1">
              <p className="font-bold text-slate-700">Payment Information</p>
              <p>Method: {detail.paymentInfo.method}</p>
              <p>Destination: {detail.paymentInfo.maskedDestination}</p>
              <p>Outcome State: <strong>{detail.paymentInfo.state}</strong></p>
              <p>Provider: {detail.paymentInfo.providerId || 'Unassigned'} ({detail.paymentInfo.providerEnvironment || '—'})</p>
              <p>Operation Ref: <span className="font-mono">{detail.paymentInfo.providerOperationId || '—'}</span></p>
              <p>Payout Ref: <span className="font-mono">{detail.paymentInfo.providerPayoutReference || 'Pending'}</span></p>
            </div>
            <div className="rounded-lg border bg-white p-3 space-y-1">
              <p className="font-bold text-slate-700">Financial Information</p>
              {detail.financialInfo ? (
                <>
                  <p>Original Obligation: <strong>{formatInrFromPaise(detail.financialInfo.originalObligationPaise)}</strong></p>
                  <p>Postings Recorded: {detail.financialInfo.postings.length}</p>
                  {detail.financialInfo.postings.map((p) => (
                    <p key={p._id} className="font-mono text-[11px] text-slate-600">
                      {p.postingCategory} · {formatInrFromPaise(p.amountPaise)} · Journal {p.journalId}
                    </p>
                  ))}
                </>
              ) : (
                <p className="text-slate-500">Restricted to authorized finance roles.</p>
              )}
            </div>
          </div>

          <div className="rounded-lg border bg-white p-3">
            <p className="mb-2 text-xs font-bold text-slate-700">Authoritative Payment Timeline</p>
            {detail.timeline.length === 0 ? (
              <p className="text-xs text-slate-500">No external provider evidence events recorded yet.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {detail.timeline.map((ev, idx) => (
                  <li key={`${ev.evidenceReference}-${idx}`} className="border-b pb-1 last:border-b-0">
                    <span className="font-semibold">{new Date(ev.timestamp).toLocaleString('en-IN')}</span> · {ev.source} · {ev.outcome} ({ev.providerStatus}) · Auth: {ev.authenticationResult} · Ref: <span className="font-mono">{ev.evidenceReference}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
