export type CanonicalOnlinePaymentStatus =
  | 'METHOD_NOT_SELECTED'
  | 'BENEFICIARY_VERIFICATION_REQUIRED'
  | 'BENEFICIARY_VERIFICATION_PENDING'
  | 'BENEFICIARY_VERIFICATION_FAILED'
  | 'CUSTOMER_APPROVAL_REQUIRED'
  | 'TRANSACTION_AUTHORIZATION_REQUIRED'
  | 'PAYMENT_COMMITTED'
  | 'PAYMENT_QUEUED'
  | 'PAYMENT_PROCESSING'
  | 'PROVIDER_ACCEPTED'
  | 'PAYMENT_OUTCOME_UNKNOWN'
  | 'PAYMENT_SUCCESSFUL'
  | 'PAYMENT_UNSUCCESSFUL'
  | 'PAYMENT_UNDER_INVESTIGATION'
  | 'PAYMENT_PARTIALLY_REVERSED'
  | 'PAYMENT_FULLY_REVERSED'
  | 'REPAYMENT_UNDER_REVIEW'
  | 'REPAYMENT_PROCESSING'
  | 'REPAYMENT_SUCCESSFUL'
  | 'INTERNAL_FINANCIAL_POSTING_PENDING';

export function formatInrFromPaise(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) {
    return 'Unavailable';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function mapInstructionStateToCanonicalStatus(
  state: string,
  opts?: { pendingInternalFinalization?: boolean; confirmedReversalPaise?: number; amountPaise?: number },
): CanonicalOnlinePaymentStatus {
  if (opts?.pendingInternalFinalization) return 'INTERNAL_FINANCIAL_POSTING_PENDING';
  if (opts?.confirmedReversalPaise && opts.amountPaise && opts.confirmedReversalPaise > 0 && opts.confirmedReversalPaise < opts.amountPaise) {
    return 'PAYMENT_PARTIALLY_REVERSED';
  }
  switch (state) {
    case 'COMMITTED_NOT_DISPATCHABLE':
      return 'PAYMENT_COMMITTED';
    case 'DISPATCH_ELIGIBLE':
    case 'DISPATCH_CLAIMED':
      return 'PAYMENT_QUEUED';
    case 'SUBMISSION_IN_PROGRESS':
    case 'PROCESSING':
    case 'PENDING_CONFIRMATION':
      return 'PAYMENT_PROCESSING';
    case 'PROVIDER_ACCEPTED':
      return 'PROVIDER_ACCEPTED';
    case 'UNKNOWN_OUTCOME':
      return 'PAYMENT_OUTCOME_UNKNOWN';
    case 'SUCCESSFUL':
      return 'PAYMENT_SUCCESSFUL';
    case 'DEFINITIVELY_FAILED':
      return 'PAYMENT_UNSUCCESSFUL';
    case 'RECONCILIATION_REQUIRED':
      return 'PAYMENT_UNDER_INVESTIGATION';
    case 'REVERSED':
      return 'PAYMENT_FULLY_REVERSED';
    default:
      return 'PAYMENT_UNDER_INVESTIGATION';
  }
}

export function statusLabelAndTone(status: CanonicalOnlinePaymentStatus | string): { label: string; badgeClass: string } {
  switch (status) {
    case 'PAYMENT_SUCCESSFUL':
    case 'REPAYMENT_SUCCESSFUL':
    case 'SUCCESSFUL':
      return { label: 'Payment Successful', badgeClass: 'bg-[#1B5E3A] text-[#FEFEFE]' };
    case 'PROVIDER_ACCEPTED':
      return { label: 'Provider Accepted (Pending Confirmation)', badgeClass: 'bg-[#FFC615] text-slate-950' };
    case 'PAYMENT_PROCESSING':
    case 'PAYMENT_QUEUED':
    case 'PAYMENT_COMMITTED':
    case 'REPAYMENT_PROCESSING':
      return { label: 'Processing', badgeClass: 'bg-amber-100 text-amber-900' };
    case 'PAYMENT_OUTCOME_UNKNOWN':
    case 'PAYMENT_UNDER_INVESTIGATION':
    case 'REPAYMENT_UNDER_REVIEW':
    case 'INTERNAL_FINANCIAL_POSTING_PENDING':
      return { label: status.replaceAll('_', ' '), badgeClass: 'bg-orange-100 text-orange-900' };
    case 'PAYMENT_PARTIALLY_REVERSED':
      return { label: 'Partially Reversed', badgeClass: 'bg-rose-100 text-rose-900' };
    case 'PAYMENT_FULLY_REVERSED':
    case 'PAYMENT_UNSUCCESSFUL':
    case 'BENEFICIARY_VERIFICATION_FAILED':
      return { label: status.replaceAll('_', ' '), badgeClass: 'bg-rose-700 text-white' };
    default:
      return { label: String(status).replaceAll('_', ' '), badgeClass: 'bg-slate-200 text-slate-800' };
  }
}
