"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useAdminNav } from '../../context/AdminNavContext';
import { formatInrFromPaise } from '../../lib/online-payment-contracts';

type ExceptionRow = {
  _id: string;
  exceptionKey: string;
  category: string;
  severity: string;
  status: string;
  divisionId: string;
  pickupId: string | null;
  instructionId: string | null;
  amountPaise: number;
  effectivePaidPaise: number;
  confirmedReversedPaise: number;
  fundsReturnedPaise: number;
  outstandingObligationPaise: number;
  assignedInvestigatorId: string | null;
  requestedRepaymentPaise: number | null;
  repaymentRequestedBy: string | null;
  approvedDestinationSnapshot: string | null;
  approvedBeneficiaryVersion: number | null;
  nonExecutionConfirmed: boolean;
  originalOperationLocked: boolean;
  createdAt: string;
  updatedAt: string;
};

type ExceptionDetail = {
  exception: ExceptionRow;
  history: Array<{ _id: string; action: string; actorRole: string; reason: string; occurredAt: string }>;
  obligationSummary: {
    originalAmountPaise: number;
    effectivePaidPaise: number;
    confirmedReversedPaise: number;
    fundsReturnedPaise: number;
    previouslyReplacedPaise: number;
    activeRepaymentCommitmentPaise: number;
    outstandingObligationPaise: number;
    maxRepaymentEligiblePaise: number;
  };
  allowedActions: {
    canInvestigate: boolean;
    canEscalate: boolean;
    canRecordFundsReturn: boolean;
    canProposeCompensation: boolean;
    canApproveCompensation: boolean;
    canRequestRepayment: boolean;
    canApproveRepayment: boolean;
    canRejectRepayment: boolean;
    canClose: boolean;
  };
};

export function PaymentExceptionsScreen({ initialExceptionId }: { initialExceptionId?: string | null }) {
  const { admin } = useAdminAuth();
  const { selectedDivisionId } = useAdminNav();
  const [items, setItems] = useState<ExceptionRow[]>([]);
  const [detail, setDetail] = useState<ExceptionDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [repayAmountPaise, setRepayAmountPaise] = useState('');
  const [repayEvidenceRef, setRepayEvidenceRef] = useState('');
  const [repayReason, setRepayReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    const qs = new URLSearchParams();
    if (selectedDivisionId !== 'all') qs.set('divisionId', selectedDivisionId);
    if (statusFilter) qs.set('status', statusFilter);
    if (categoryFilter) qs.set('category', categoryFilter);
    if (severityFilter) qs.set('severity', severityFilter);
    const res = await adminApiClient.get<ExceptionRow[]>(`/admin/payout-instructions/exceptions?${qs.toString()}`);
    if (res.success && Array.isArray(res.data)) setItems(res.data);
    else setError(res.error || 'Could not load financial exceptions.');
    setLoading(false);
  }, [selectedDivisionId, statusFilter, categoryFilter, severityFilter]);

  const loadDetail = useCallback(async (exceptionId: string) => {
    const qs = selectedDivisionId !== 'all' ? `?divisionId=${encodeURIComponent(selectedDivisionId)}` : '';
    const res = await adminApiClient.get<ExceptionDetail>(`/admin/payout-instructions/exceptions/${exceptionId}${qs}`);
    if (res.success && res.data) {
      setDetail(res.data);
      setRepayAmountPaise(String(res.data.obligationSummary.maxRepaymentEligiblePaise));
    } else {
      setError(res.error || 'Could not load exception details.');
    }
  }, [selectedDivisionId]);

  useEffect(() => {
    void Promise.resolve().then(loadList);
  }, [loadList]);

  useEffect(() => {
    if (initialExceptionId) void Promise.resolve().then(() => loadDetail(initialExceptionId));
  }, [initialExceptionId, loadDetail]);

  const runAction = async (path: string, body: Record<string, unknown>, successMsg: string) => {
    if (!detail) return;
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post(`/admin/payout-instructions/exceptions/${detail.exception._id}/${path}`, body);
    if (res.success) {
      setNotice(successMsg);
      await Promise.all([loadList(), loadDetail(detail.exception._id)]);
    } else {
      setError(res.error || 'Action failed.');
    }
    setBusy(false);
  };

  const handleInvestigate = async () => {
    const notes = window.prompt('Enter investigation findings (min 10 characters):');
    if (!notes) return;
    await runAction('investigate', { notes, divisionId: selectedDivisionId !== 'all' ? selectedDivisionId : undefined }, 'Investigation findings recorded.');
  };

  const handleClose = async () => {
    const notes = window.prompt('Enter closure notes (min 10 characters):');
    if (!notes) return;
    await runAction('close', { notes }, 'Financial exception closed.');
  };

  const handleRequestRepayment = async () => {
    if (!detail) return;
    const requested = Number(repayAmountPaise);
    if (!Number.isSafeInteger(requested) || requested <= 0) {
      setError('Enter a valid positive integer paise repayment amount.');
      return;
    }
    if (requested > detail.obligationSummary.maxRepaymentEligiblePaise) {
      setError(`Repayment cannot exceed backend maximum (${formatInrFromPaise(detail.obligationSummary.maxRepaymentEligiblePaise)}).`);
      return;
    }
    await runAction(
      'repayment/request',
      {
        requestedAmountPaise: requested,
        evidenceReference: repayEvidenceRef.trim(),
        beneficiaryVersion: detail.exception.approvedBeneficiaryVersion ?? 1,
        destinationSnapshot: detail.exception.approvedDestinationSnapshot || 'customer-approved-snapshot',
        reason: repayReason.trim(),
      },
      'Controlled repayment requested for independent Super Admin approval.',
    );
  };

  const handleApproveRepayment = async () => {
    const reason = window.prompt('Independent Super Admin approval reason (min 10 chars):');
    if (!reason) return;
    await runAction(
      'repayment/approve',
      { reason },
      'Controlled repayment approved. Eligible replacement dispatch remains governed by the automatic payout runtime.',
    );
  };

  const handleRejectRepayment = async () => {
    const reason = window.prompt('Independent rejection reason (min 10 chars):');
    if (!reason) return;
    await runAction('repayment/reject', { reason }, 'Controlled repayment request rejected.');
  };

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1B5E3A]">Payment Exceptions & Controlled Repayment</h2>
          <p className="text-sm text-slate-600">
            Maker-checker investigation, compensation and controlled repayment. Approval never executes an instant manual payout or marks an obligation paid.
          </p>
        </div>
        <button type="button" onClick={() => void loadList()} disabled={loading} className="rounded-lg border px-3 py-2 text-sm">
          Refresh
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      <div className="grid gap-2 rounded-lg border bg-slate-50 p-3 sm:grid-cols-3">
        <select aria-label="Status filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="">All statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="UNDER_INVESTIGATION">UNDER_INVESTIGATION</option>
          <option value="AWAITING_APPROVAL">AWAITING_APPROVAL</option>
          <option value="APPROVED_FOR_CONTROLLED_REPAYMENT">APPROVED_FOR_CONTROLLED_REPAYMENT</option>
          <option value="REPAYMENT_PENDING">REPAYMENT_PENDING</option>
          <option value="RESOLVED">RESOLVED</option>
        </select>
        <select aria-label="Category filter" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="">All categories</option>
          <option value="EXTERNAL_PAYMENT_DEFINITIVELY_FAILED">EXTERNAL_PAYMENT_DEFINITIVELY_FAILED</option>
          <option value="EXTERNAL_PAYMENT_OUTCOME_UNKNOWN">EXTERNAL_PAYMENT_OUTCOME_UNKNOWN</option>
          <option value="EXTERNAL_SUCCESS_INTERNAL_POSTING_PENDING">EXTERNAL_SUCCESS_INTERNAL_POSTING_PENDING</option>
          <option value="PARTIAL_REVERSAL">PARTIAL_REVERSAL</option>
          <option value="FULL_REVERSAL">FULL_REVERSAL</option>
          <option value="PROVIDER_FEE_DISCREPANCY">PROVIDER_FEE_DISCREPANCY</option>
        </select>
        <select aria-label="Severity filter" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="">All severities</option>
          <option value="REVIEW_REQUIRED">REVIEW_REQUIRED</option>
          <option value="HIGH_PRIORITY">HIGH_PRIORITY</option>
          <option value="CRITICAL_FINANCIAL_RISK">CRITICAL_FINANCIAL_RISK</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead>
            <tr className="border-b text-xs uppercase text-slate-500">
              <th className="p-2">Category</th>
              <th className="p-2">Severity</th>
              <th className="p-2">Lifecycle State</th>
              <th className="p-2">Outstanding Obligation</th>
              <th className="p-2">Investigator</th>
              <th className="p-2">Action</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row._id} className="border-b hover:bg-slate-50">
                <td className="p-2 font-medium text-xs">{row.category}</td>
                <td className="p-2 text-xs">{row.severity}</td>
                <td className="p-2 text-xs font-semibold">{row.status}</td>
                <td className="p-2 font-semibold">{formatInrFromPaise(row.outstandingObligationPaise)}</td>
                <td className="p-2 font-mono text-xs">{row.assignedInvestigatorId || 'Unassigned'}</td>
                <td className="p-2">
                  <button type="button" onClick={() => void loadDetail(row._id)} className="rounded border px-2.5 py-1 text-xs font-semibold">
                    Open
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && items.length === 0 && <p className="p-4 text-sm text-slate-500">No financial exceptions found.</p>}
      </div>

      {detail && (
        <div className="space-y-4 rounded-xl border border-[#1B5E3A]/30 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#1B5E3A]">{detail.exception.category}</h3>
              <p className="text-xs text-slate-600">State: {detail.exception.status} · Key: {detail.exception.exceptionKey}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !detail.allowedActions.canInvestigate}
                onClick={() => void handleInvestigate()}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                Record Findings
              </button>
              <button
                type="button"
                disabled={busy || !detail.allowedActions.canClose}
                title={detail.allowedActions.canClose ? 'Close exception' : 'Cannot close while obligation or reconciliation remains unresolved'}
                onClick={() => void handleClose()}
                className="rounded bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Close Exception
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded border bg-white p-2.5">
              <span className="text-slate-500">Original Amount</span>
              <p className="font-bold">{formatInrFromPaise(detail.obligationSummary.originalAmountPaise)}</p>
            </div>
            <div className="rounded border bg-white p-2.5">
              <span className="text-slate-500">Effective Paid</span>
              <p className="font-bold">{formatInrFromPaise(detail.obligationSummary.effectivePaidPaise)}</p>
            </div>
            <div className="rounded border bg-white p-2.5">
              <span className="text-slate-500">Confirmed Reversed / Returned</span>
              <p className="font-bold">
                {formatInrFromPaise(detail.obligationSummary.confirmedReversedPaise)} / {formatInrFromPaise(detail.obligationSummary.fundsReturnedPaise)}
              </p>
            </div>
            <div className="rounded border bg-white p-2.5">
              <span className="text-slate-500">Max Eligible Repayment</span>
              <p className="font-bold text-[#1B5E3A]">{formatInrFromPaise(detail.obligationSummary.maxRepaymentEligiblePaise)}</p>
            </div>
          </div>

          <div className="rounded-lg border bg-white p-3 space-y-3">
            <h4 className="text-sm font-bold text-slate-800">Controlled Repayment Workflow</h4>
            <p className="text-xs text-slate-600">
              Non-execution confirmed: <strong>{detail.exception.nonExecutionConfirmed ? 'Yes' : 'No'}</strong> · Original operation locked:{' '}
              <strong>{detail.exception.originalOperationLocked ? 'Yes' : 'No'}</strong> · Active Commitments:{' '}
              <strong>{formatInrFromPaise(detail.obligationSummary.activeRepaymentCommitmentPaise)}</strong>
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                aria-label="Repayment amount paise"
                type="number"
                value={repayAmountPaise}
                onChange={(e) => setRepayAmountPaise(e.target.value)}
                placeholder="Amount in paise"
                className="rounded border px-2.5 py-1.5 text-sm"
              />
              <input
                aria-label="Authoritative evidence reference"
                value={repayEvidenceRef}
                onChange={(e) => setRepayEvidenceRef(e.target.value)}
                placeholder="Authoritative evidence reference"
                className="rounded border px-2.5 py-1.5 text-sm"
              />
              <input
                aria-label="Repayment reason"
                value={repayReason}
                onChange={(e) => setRepayReason(e.target.value)}
                placeholder="Reason (min 10 chars)"
                className="rounded border px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !detail.allowedActions.canRequestRepayment}
                onClick={() => void handleRequestRepayment()}
                className="rounded bg-[#FFC615] px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-40"
              >
                Request Controlled Repayment
              </button>
              <button
                type="button"
                disabled={busy || !detail.allowedActions.canApproveRepayment || detail.exception.repaymentRequestedBy === admin?.userId}
                onClick={() => void handleApproveRepayment()}
                className="rounded bg-[#1B5E3A] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Approve Repayment (Independent Super Admin)
              </button>
              <button
                type="button"
                disabled={busy || !detail.allowedActions.canRejectRepayment || detail.exception.repaymentRequestedBy === admin?.userId}
                onClick={() => void handleRejectRepayment()}
                className="rounded border border-rose-600 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-40"
              >
                Reject Repayment
              </button>
            </div>
          </div>

          <div className="rounded-lg border bg-white p-3">
            <p className="mb-1.5 text-xs font-bold text-slate-700">Audit History</p>
            <ul className="max-h-48 overflow-y-auto space-y-1 text-xs">
              {detail.history.map((h) => (
                <li key={h._id} className="border-b pb-1 last:border-b-0">
                  {new Date(h.occurredAt).toLocaleString('en-IN')} · <strong>{h.action}</strong> ({h.actorRole}) · {h.reason}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
