"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';

type AccountingPolicy = {
  _id: string;
  providerId: string;
  providerEnvironment: 'SANDBOX' | 'PRODUCTION';
  method: 'UPI' | 'BANK_TRANSFER';
  fundingModel: 'DIRECT_BANK' | 'CONNECTED_BANKING' | 'PREFUNDED_PROVIDER' | 'CLEARING';
  principalCreditAccountCode: string;
  policyVersion: number;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'REVOKED';
  proposedBy?: string | null;
  approvedBy?: string | null;
  revokedBy?: string | null;
  revokeReason?: string | null;
  effectiveFrom?: string | null;
};

export function AccountingPoliciesScreen() {
  const { admin } = useAdminAuth();
  const [policies, setPolicies] = useState<AccountingPolicy[]>([]);
  const [providerId, setProviderId] = useState('');
  const [providerEnvironment, setProviderEnvironment] = useState<'SANDBOX' | 'PRODUCTION'>('SANDBOX');
  const [method, setMethod] = useState<'UPI' | 'BANK_TRANSFER'>('UPI');
  const [fundingModel, setFundingModel] = useState<'DIRECT_BANK' | 'CONNECTED_BANKING' | 'PREFUNDED_PROVIDER' | 'CLEARING'>('DIRECT_BANK');
  const [principalCreditAccountCode, setPrincipalCreditAccountCode] = useState<'BANK' | 'PROVIDER_HELD_FUNDS' | 'UPI_CLEARING' | 'PAYMENT_CLEARING'>('BANK');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await adminApiClient.get<AccountingPolicy[]>('/admin/payout-instructions/accounting/policies');
    if (res.success && Array.isArray(res.data)) setPolicies(res.data);
    else setError(res.error || 'Could not load accounting policies.');
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const propose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!providerId.trim()) {
      setError('Provider ID is required.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post('/admin/payout-instructions/accounting/policies/propose', {
      providerId: providerId.trim(),
      providerEnvironment,
      method,
      fundingModel,
      principalCreditAccountCode,
    });
    if (res.success) {
      setNotice('Accounting policy proposal created (PENDING_APPROVAL). Independent checker approval is required.');
      setProviderId('');
      await load();
    } else {
      setError(res.error || 'Could not propose accounting policy.');
    }
    setBusy(false);
  };

  const approve = async (policyId: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post(`/admin/payout-instructions/accounting/policies/${policyId}/approve`, {});
    if (res.success) {
      setNotice('Accounting policy proposal approved.');
      await load();
    } else {
      setError(res.error || 'Could not approve policy proposal.');
    }
    setBusy(false);
  };

  const reject = async (policyId: string) => {
    const reason = window.prompt('Reason for rejecting this policy proposal (min 10 chars):');
    if (!reason) return;
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post(`/admin/payout-instructions/accounting/policies/${policyId}/reject`, { reason });
    if (res.success) {
      setNotice('Accounting policy proposal rejected.');
      await load();
    } else {
      setError(res.error || 'Could not reject policy proposal.');
    }
    setBusy(false);
  };

  const revoke = async (policyId: string) => {
    const reason = window.prompt('Reason for revoking this approved policy (min 10 chars):');
    if (!reason) return;
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post(`/admin/payout-instructions/accounting/policies/${policyId}/revoke`, { reason });
    if (res.success) {
      setNotice('Accounting policy revoked.');
      await load();
    } else {
      setError(res.error || 'Could not revoke policy.');
    }
    setBusy(false);
  };

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1B5E3A]">Accounting Policies (Maker-Checker)</h2>
          <p className="text-sm text-slate-600">
            Persisted proposal and independent approval lifecycle. Makers cannot approve or reject their own policy proposals.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border px-3 py-2 text-sm">
          Refresh
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      <form onSubmit={propose} className="grid gap-3 rounded-lg border bg-slate-50 p-4 sm:grid-cols-5">
        <input
          aria-label="Provider ID"
          placeholder="Provider ID (e.g. BANK_A)"
          value={providerId}
          onChange={(e) => setProviderId(e.target.value)}
          className="rounded border bg-white px-2.5 py-1.5 text-sm"
        />
        <select aria-label="Environment" value={providerEnvironment} onChange={(e) => setProviderEnvironment(e.target.value as 'SANDBOX' | 'PRODUCTION')} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="SANDBOX">SANDBOX</option>
          <option value="PRODUCTION">PRODUCTION</option>
        </select>
        <select aria-label="Method" value={method} onChange={(e) => setMethod(e.target.value as 'UPI' | 'BANK_TRANSFER')} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="UPI">UPI</option>
          <option value="BANK_TRANSFER">BANK_TRANSFER</option>
        </select>
        <select
          aria-label="Funding Model"
          value={fundingModel}
          onChange={(e) => {
            const fm = e.target.value as typeof fundingModel;
            setFundingModel(fm);
            setPrincipalCreditAccountCode(fm === 'PREFUNDED_PROVIDER' ? 'PROVIDER_HELD_FUNDS' : fm === 'CLEARING' ? 'UPI_CLEARING' : 'BANK');
          }}
          className="rounded border bg-white px-2.5 py-1.5 text-sm"
        >
          <option value="DIRECT_BANK">DIRECT_BANK</option>
          <option value="CONNECTED_BANKING">CONNECTED_BANKING</option>
          <option value="PREFUNDED_PROVIDER">PREFUNDED_PROVIDER</option>
          <option value="CLEARING">CLEARING</option>
        </select>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#1B5E3A] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
          Propose Policy
        </button>
      </form>

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead>
            <tr className="border-b text-xs uppercase text-slate-500">
              <th className="p-2">Provider & Method</th>
              <th className="p-2">Version</th>
              <th className="p-2">Funding Model</th>
              <th className="p-2">Credit Account</th>
              <th className="p-2">Status</th>
              <th className="p-2">Maker / Checker</th>
              <th className="p-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((p) => {
              const isMaker = Boolean(p.proposedBy && p.proposedBy === admin?.userId);
              return (
                <tr key={p._id} className="border-b">
                  <td className="p-2 font-medium">{p.providerId} ({p.providerEnvironment}) · {p.method}</td>
                  <td className="p-2">v{p.policyVersion}</td>
                  <td className="p-2 text-xs">{p.fundingModel}</td>
                  <td className="p-2 font-mono text-xs">{p.principalCreditAccountCode}</td>
                  <td className="p-2 text-xs font-bold">{p.status}</td>
                  <td className="p-2 font-mono text-xs">
                    Maker: {p.proposedBy || '—'}
                    <span className="block text-slate-500">Checker: {p.approvedBy || p.revokedBy || 'Pending'}</span>
                  </td>
                  <td className="p-2 space-x-2">
                    {p.status === 'PENDING_APPROVAL' && (
                      <>
                        <button
                          type="button"
                          disabled={busy || isMaker}
                          title={isMaker ? 'Maker cannot approve own proposal' : 'Approve proposal'}
                          onClick={() => void approve(p._id)}
                          className="rounded bg-[#1B5E3A] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy || isMaker}
                          onClick={() => void reject(p._id)}
                          className="rounded border border-rose-600 px-2.5 py-1 text-xs font-semibold text-rose-700 disabled:opacity-40"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {p.status === 'APPROVED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void revoke(p._id)}
                        className="rounded border border-rose-600 px-2.5 py-1 text-xs font-semibold text-rose-700 disabled:opacity-40"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && policies.length === 0 && <p className="p-4 text-sm text-slate-500">No accounting policies recorded yet.</p>}
      </div>
    </section>
  );
}
