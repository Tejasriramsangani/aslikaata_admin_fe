"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';

type ReadinessResponse = {
  payoutProvider?: { id: string; environment: string; configurationReady: boolean; capabilities?: Record<string, boolean> };
  verificationProvider?: { id: string; environment: string; configurationReady: boolean };
  fundingConnectivity?: { id: string; environment: string; configurationReady: boolean };
  statementReconciliation?: { id: string; environment: string; configurationReady: boolean };
  readinessSummary?: string;
};

type CommercialChecklist = {
  overallStatus?: string;
  productionExecutionEnabled?: boolean;
  items?: Array<{ key: string; label: string; status: string; notes?: string }>;
};

export function PaymentReadinessScreen() {
  const { admin } = useAdminAuth();
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [commercial, setCommercial] = useState<CommercialChecklist | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const [rRes, cRes] = await Promise.all([
      adminApiClient.get<ReadinessResponse>('/admin/payout-instructions/provider-readiness'),
      adminApiClient.get<CommercialChecklist>('/admin/payout-instructions/commercial-readiness'),
    ]);
    if (rRes.success && rRes.data) setReadiness(rRes.data);
    if (cRes.success && cRes.data) setCommercial(cRes.data);
    if (!rRes.success && !cRes.success) setError(rRes.error || cRes.error || 'Could not load payment readiness.');
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const toggleSuspension = async (suspend: boolean) => {
    const scopeKey = window.prompt('Scope key (e.g. GLOBAL or providerId):', 'GLOBAL');
    if (!scopeKey) return;
    const reason = window.prompt(`Reason to ${suspend ? 'suspend' : 'resume'} (min 10 chars):`);
    if (!reason || reason.trim().length < 10) {
      setError('A reason of at least 10 characters is required.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const path = suspend ? '/admin/payout-instructions/suspensions' : '/admin/payout-instructions/suspensions/resume';
    const res = await adminApiClient.post(path, { scopeType: scopeKey === 'GLOBAL' ? 'GLOBAL' : 'PROVIDER', scopeKey, reason });
    if (res.success) {
      setNotice(suspend ? 'Emergency payout suspension activated.' : 'Payout scope resumed.');
      await load();
    } else {
      setError(res.error || 'Suspension update failed.');
    }
    setBusy(false);
  };

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1B5E3A]">Payment Readiness & Emergency Controls</h2>
          <p className="text-sm text-slate-600">
            Implemented source infrastructure is separate from commercial banking configuration and external acceptance.
          </p>
        </div>
        <div className="flex gap-2">
          {admin?.role === 'SUPER_ADMIN' && (
            <>
              <button type="button" disabled={busy} onClick={() => void toggleSuspension(true)} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white">
                Emergency Suspend
              </button>
              <button type="button" disabled={busy} onClick={() => void toggleSuspension(false)} className="rounded-lg border border-[#1B5E3A] px-3 py-2 text-xs font-semibold text-[#1B5E3A]">
                Resume Scope
              </button>
            </>
          )}
          <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border px-3 py-2 text-sm">
            Refresh
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      {readiness && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {[
            { title: 'Payout Provider', data: readiness.payoutProvider },
            { title: 'Beneficiary Verification', data: readiness.verificationProvider },
            { title: 'Funding Connectivity', data: readiness.fundingConnectivity },
            { title: 'Statement Reconciliation', data: readiness.statementReconciliation },
          ].map((card) => (
            <div key={card.title} className="rounded-lg border bg-slate-50 p-3 space-y-1">
              <p className="font-bold text-slate-800">{card.title}</p>
              <p>Adapter: <strong>{card.data?.id || 'DISABLED'}</strong></p>
              <p>Environment: {card.data?.environment || 'DISABLED'}</p>
              <p>
                Status:{' '}
                <strong className={card.data?.configurationReady ? 'text-[#1B5E3A]' : 'text-amber-800'}>
                  {card.data?.configurationReady ? 'CONFIGURED' : 'NOT_CONFIGURED'}
                </strong>
              </p>
            </div>
          ))}
        </div>
      )}

      {commercial?.items && (
        <div className="rounded-lg border bg-white p-4">
          <p className="mb-2 text-sm font-bold text-slate-800">
            Commercial Acceptance Checklist ({commercial.overallStatus || 'PENDING'}) · Production Execution:{' '}
            <strong>{commercial.productionExecutionEnabled ? 'ENABLED' : 'DISABLED'}</strong>
          </p>
          <ul className="space-y-1.5 text-xs">
            {commercial.items.map((item) => (
              <li key={item.key} className="flex items-center justify-between border-b pb-1 last:border-b-0">
                <span>{item.label}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{item.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
