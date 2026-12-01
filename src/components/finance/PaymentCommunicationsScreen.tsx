"use client";

import { useCallback, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminNav } from '../../context/AdminNavContext';

type DeliveryRow = {
  _id: string;
  purpose: string;
  channel: string;
  maskedDestination: string | null;
  pickupId: string | null;
  deliveryState: string;
  attemptCount: number;
  maxAttempts: number;
  failureCategory: string | null;
  providerMessageRef: string | null;
  lastAttemptAt: string | null;
  nextRetryAt: string | null;
};

type ReadinessData = {
  productionCommunicationWorkersEnabled: boolean;
  providers: Array<{
    providerId: string;
    environment: string;
    configurationReady: boolean;
    supportedChannels: string[];
    capabilities: Record<string, string>;
  }>;
};

export function PaymentCommunicationsScreen() {
  const { selectedDivisionId } = useAdminNav();
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [purposeFilter, setPurposeFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const qs = new URLSearchParams();
    if (selectedDivisionId !== 'all') qs.set('divisionId', selectedDivisionId);
    if (purposeFilter) qs.set('purpose', purposeFilter);
    if (stateFilter) qs.set('deliveryState', stateFilter);
    if (channelFilter) qs.set('channel', channelFilter);

    const [rRes, dRes] = await Promise.all([
      adminApiClient.get<ReadinessData>('/admin/payment-communications/readiness'),
      adminApiClient.get<DeliveryRow[]>(`/admin/payment-communications/deliveries?${qs.toString()}`),
    ]);
    if (rRes.success && rRes.data) setReadiness(rRes.data);
    if (dRes.success && Array.isArray(dRes.data)) setDeliveries(dRes.data);
    if (!rRes.success || !dRes.success) setError(dRes.error || rRes.error || 'Could not load communication records.');
    setLoading(false);
  }, [selectedDivisionId, purposeFilter, stateFilter, channelFilter]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const handleRetry = async (deliveryId: string) => {
    const reason = window.prompt('Reason for safe notification retry (min 10 chars):');
    if (!reason) return;
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post(`/admin/payment-communications/deliveries/${deliveryId}/retry`, { reason });
    if (res.success) {
      setNotice('Notification scheduled for safe delivery retry.');
      await load();
    } else {
      setError(res.error || 'Retry rejected.');
    }
    setBusy(false);
  };

  const handleSuppress = async (deliveryId: string) => {
    const reason = window.prompt('Reason for suppressing obsolete notification (min 10 chars):');
    if (!reason) return;
    setBusy(true);
    setError('');
    setNotice('');
    const res = await adminApiClient.post(`/admin/payment-communications/deliveries/${deliveryId}/suppress`, { reason });
    if (res.success) {
      setNotice('Notification suppressed.');
      await load();
    } else {
      setError(res.error || 'Suppression rejected.');
    }
    setBusy(false);
  };

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-[#FEFEFE] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1B5E3A]">Payment Communications & Delivery Reliability</h2>
          <p className="text-sm text-slate-600">
            Template readiness, masked delivery tracking, and controlled recovery. Raw OTPs are never stored or exposed.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border px-3 py-2 text-xs font-semibold">
          Refresh
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      {readiness?.providers?.[0] && (
        <div className="rounded-lg border bg-slate-50 p-3 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>
              Provider: {readiness.providers[0].providerId} ({readiness.providers[0].environment}) · Ready:{' '}
              {readiness.providers[0].configurationReady ? 'CONFIGURED' : 'NOT_CONFIGURED'}
            </strong>
            <span>
              Production Workers: <strong>{readiness.productionCommunicationWorkersEnabled ? 'ENABLED' : 'DISABLED'}</strong>
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {Object.entries(readiness.providers[0].capabilities).map(([k, v]) => (
              <div key={k} className="rounded border bg-white px-2.5 py-1.5">
                <span className="text-slate-500 block">{k}</span>
                <strong className={v === 'APPROVED' || v === 'CONFIGURED' ? 'text-[#1B5E3A]' : 'text-amber-800'}>{v}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-2 rounded-lg border bg-slate-50 p-3 sm:grid-cols-3">
        <select aria-label="Purpose filter" value={purposeFilter} onChange={(e) => setPurposeFilter(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="">All purposes</option>
          <option value="ONLINE_TRANSACTION_AUTHORIZATION_OTP">ONLINE_TRANSACTION_AUTHORIZATION_OTP</option>
          <option value="PAYMENT_PROCESSING">PAYMENT_PROCESSING</option>
          <option value="PAYMENT_SUCCESSFUL">PAYMENT_SUCCESSFUL</option>
          <option value="PAYMENT_UNSUCCESSFUL">PAYMENT_UNSUCCESSFUL</option>
          <option value="PAYMENT_PARTIAL_REVERSAL">PAYMENT_PARTIAL_REVERSAL</option>
          <option value="REPAYMENT_CONFIRMED">REPAYMENT_CONFIRMED</option>
        </select>
        <select aria-label="State filter" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="">All delivery states</option>
          <option value="READY_FOR_DELIVERY">READY_FOR_DELIVERY</option>
          <option value="PROVIDER_ACCEPTED">PROVIDER_ACCEPTED</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="RETRY_SCHEDULED">RETRY_SCHEDULED</option>
          <option value="BLOCKED_TEMPLATE_UNAVAILABLE">BLOCKED_TEMPLATE_UNAVAILABLE</option>
          <option value="DELIVERY_FAILED">DELIVERY_FAILED</option>
          <option value="SUPPRESSED">SUPPRESSED</option>
        </select>
        <select aria-label="Channel filter" value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} className="rounded border bg-white px-2.5 py-1.5 text-sm">
          <option value="">All channels</option>
          <option value="SMS">SMS</option>
          <option value="WHATSAPP">WHATSAPP</option>
          <option value="IN_APP">IN_APP</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-xs">
          <thead>
            <tr className="border-b uppercase text-slate-500">
              <th className="p-2">Purpose</th>
              <th className="p-2">Channel</th>
              <th className="p-2">Masked Recipient</th>
              <th className="p-2">State</th>
              <th className="p-2">Attempts</th>
              <th className="p-2">Failure</th>
              <th className="p-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {deliveries.map((d) => (
              <tr key={d._id} className="border-b hover:bg-slate-50">
                <td className="p-2 font-medium">{d.purpose}</td>
                <td className="p-2">{d.channel}</td>
                <td className="p-2">{d.maskedDestination || 'In-App'}</td>
                <td className="p-2 font-semibold">{d.deliveryState}</td>
                <td className="p-2">{d.attemptCount}/{d.maxAttempts}</td>
                <td className="p-2 text-rose-700">{d.failureCategory || '—'}</td>
                <td className="p-2 space-x-2">
                  {!['DELIVERED', 'SUPPRESSED'].includes(d.deliveryState) && !d.purpose.includes('OTP') && (
                    <button type="button" disabled={busy} onClick={() => void handleRetry(d._id)} className="text-[#1B5E3A] underline">
                      Retry
                    </button>
                  )}
                  {d.deliveryState !== 'SUPPRESSED' && (
                    <button type="button" disabled={busy} onClick={() => void handleSuppress(d._id)} className="text-slate-600 underline">
                      Suppress
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && deliveries.length === 0 && <p className="p-4 text-sm text-slate-500">No payment notification deliveries recorded.</p>}
      </div>
    </section>
  );
}
