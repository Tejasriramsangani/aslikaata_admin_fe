"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Download, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { PickupEvidenceDetailsSection } from './PickupEvidenceDetailsSection';

interface EvidenceRow {
  pickupId: string;
  pickupCode: string;
  status: string;
  scheduledDate: string;
  customerName: string;
  assignedEmployeeName: string | null;
  customerPhotoCount: number;
  purchasedLineCount: number;
  verifiedEmployeeLineCount: number;
  coveragePercent: number | null;
  applicabilityStatus: string;
  evidenceStatus: string;
  lastEvidenceActivityAt: string | null;
}

interface EvidenceResponse {
  items: EvidenceRow[];
  total: number;
  page: number;
  limit: number;
  summary: {
    totalApplicablePickups: number;
    withCustomerPhotos: number;
    completeEmployeeEvidence: number;
    incompleteEmployeeEvidence: number;
    pendingVerification: number;
    evidenceExceptions: number;
  };
}

interface EmployeeEvidenceSummary {
  assigned: Array<{
    employeeProfileId: string; employeeName: string; applicablePickups: number;
    applicableLines: number; verifiedLines: number; missingLines: number;
    pendingLines: number; failedLines: number; finalizedLines: number;
  }>;
  captured: Array<{ employeeUserId: string; employeeName: string; verifiedLines: number; pendingLines: number; failedLines: number }>;
  assignedHasNext: boolean;
  capturedHasNext: boolean;
  page: number;
  limit: number;
}

export const PickupPhotoEvidenceMonitoringScreen: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<EvidenceResponse | null>(null);
  const [employeeSummary, setEmployeeSummary] = useState<EmployeeEvidenceSummary | null>(null);
  const [employeeProfileId, setEmployeeProfileId] = useState('');
  const [capturingEmployeeId, setCapturingEmployeeId] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDirection, setSortDirection] = useState('desc');
  const [q, setQ] = useState('');
  const [evidenceStatus, setEvidenceStatus] = useState('');
  const [customerPhotos, setCustomerPhotos] = useState<'' | 'has' | 'none'>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [employeePage, setEmployeePage] = useState(1);
  const [selectedPickupId, setSelectedPickupId] = useState<string | null>(null);
  const requestGenerationRef = useRef(0);

  const loadEvidence = useCallback(async () => {
    const generation = ++requestGenerationRef.current;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', '20');
    if (q.trim()) params.set('q', q.trim());
    if (evidenceStatus) params.set('evidenceStatus', evidenceStatus);
    if (customerPhotos) params.set('customerPhotos', customerPhotos);
    if (employeeProfileId) params.set('employeeProfileId', employeeProfileId);
    if (capturingEmployeeId) params.set('capturingEmployeeId', capturingEmployeeId);
    params.set('sortBy', sortBy);
    params.set('sortDirection', sortDirection);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    const employeeParams = new URLSearchParams();
    employeeParams.set('page', String(employeePage));
    employeeParams.set('limit', '25');
    if (dateFrom) employeeParams.set('dateFrom', dateFrom);
    if (dateTo) employeeParams.set('dateTo', dateTo);
    try {
      const [res, employees] = await Promise.all([
        adminApiClient.get<EvidenceResponse>(`/admin/pickups/evidence?${params.toString()}`),
        adminApiClient.get<EmployeeEvidenceSummary>(`/admin/pickups/evidence/employees?${employeeParams.toString()}`),
      ]);
      if (generation !== requestGenerationRef.current) return;
      setEmployeeSummary(employees.success ? employees.data || null : null);
      if (!res.success || !res.data) {
        setData(null);
        setError(res.error || 'Could not load pickup photo evidence.');
        setLoading(false);
        return;
      }
      setData(res.data);
      setLoading(false);
    } catch {
      if (generation !== requestGenerationRef.current) return;
      setData(null);
      setEmployeeSummary(null);
      setError('Could not load pickup photo evidence. Please retry.');
      setLoading(false);
    }
  }, [page, employeePage, q, evidenceStatus, customerPhotos, employeeProfileId, capturingEmployeeId, sortBy, sortDirection, dateFrom, dateTo]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadEvidence();
    }, 150);
    return () => { window.clearTimeout(timer); requestGenerationRef.current += 1; };
  }, [loadEvidence]);

  const handleExport = async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (evidenceStatus) params.set('evidenceStatus', evidenceStatus);
    if (customerPhotos) params.set('customerPhotos', customerPhotos);
    if (employeeProfileId) params.set('employeeProfileId', employeeProfileId);
    if (capturingEmployeeId) params.set('capturingEmployeeId', capturingEmployeeId);
    params.set('sortBy', sortBy);
    params.set('sortDirection', sortDirection);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    try {
      const blob = await adminApiClient.getBlob(`/admin/pickups/evidence/export?${params.toString()}`);
      if (!blob) {
        setError('The evidence report could not be exported. Check your access and retry.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'pickup-evidence-report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('The evidence report could not be exported. Please retry.');
    }
  };

  const resetFilters = () => {
    setQ('');
    setEvidenceStatus('');
    setCustomerPhotos('');
    setEmployeeProfileId('');
    setCapturingEmployeeId('');
    setSortBy('createdAt');
    setSortDirection('desc');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setEmployeePage(1);
  };

  const summary = data?.summary;
  const employeeHasNext = Boolean(employeeSummary?.assignedHasNext || employeeSummary?.capturedHasNext);

  return (
    <div className="p-4 sm:p-6 space-y-5 bg-[#FEFEFE] min-h-screen">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Camera className="w-5 h-5 text-[#1B5E3A]" />
            <span>Pickup Photo Evidence</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track customer scrap photos and employee purchase evidence across all pickups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadEvidence()}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="px-3.5 py-2 rounded-xl bg-[#1B5E3A] text-white text-xs font-bold hover:bg-[#154b2e] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#FFC615]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 6 Operational Summary Metric Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {[
            { label: 'Applicable Pickups', value: summary.totalApplicablePickups, onClick: () => setEvidenceStatus('') },
            { label: 'With Customer Photos', value: summary.withCustomerPhotos, onClick: () => setCustomerPhotos('has') },
            { label: 'Complete Employee Evidence', value: summary.completeEmployeeEvidence, onClick: () => setEvidenceStatus('COMPLETE') },
            { label: 'Incomplete Employee Evidence', value: summary.incompleteEmployeeEvidence, onClick: () => setEvidenceStatus('INCOMPLETE_GROUP') },
            { label: 'Pending Verification', value: summary.pendingVerification, onClick: () => setEvidenceStatus('PENDING_VERIFICATION') },
            { label: 'Evidence Exceptions', value: summary.evidenceExceptions, onClick: () => setEvidenceStatus('EXCEPTION_GROUP') },
          ].map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => {
                setPage(1);
                card.onClick();
              }}
              className="text-left rounded-2xl border border-slate-200 bg-white p-3.5 hover:border-[#1B5E3A] transition cursor-pointer"
            >
              <span className="text-[11px] font-semibold text-slate-500 block">{card.label}</span>
              <strong className="text-lg font-extrabold text-slate-900 mt-1 block">{card.value}</strong>
            </button>
          ))}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4" aria-label="Employee evidence coverage">
        <h2 className="text-sm font-bold text-slate-900">Employee evidence coverage</h2>
        <p className="mt-1 text-xs text-slate-500">Assigned pickup coverage and the employee who captured each verified line are tracked separately.</p>
        {employeeSummary ? (
          <>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div className="overflow-x-auto">
              <h3 className="mb-2 text-xs font-bold text-slate-700">Assigned employees</h3>
              <table className="w-full text-xs"><thead><tr className="border-b text-left text-slate-500"><th className="py-2">Employee</th><th>Pickups</th><th>Verified</th><th>Missing</th><th>Pending</th><th>Failed</th><th>Finalized</th></tr></thead>
                <tbody>{employeeSummary.assigned.map((row) => <tr key={row.employeeProfileId} className="border-b border-slate-100"><td className="py-2 pr-2 font-medium">{row.employeeName}</td><td>{row.applicablePickups}</td><td>{row.verifiedLines}/{row.applicableLines}</td><td>{row.missingLines}</td><td>{row.pendingLines}</td><td>{row.failedLines}</td><td>{row.finalizedLines}</td></tr>)}</tbody>
              </table>
              {!employeeSummary.assigned.length && <p className="py-3 text-xs text-slate-500">No assigned employees on this page.</p>}
            </div>
            <div className="overflow-x-auto">
              <h3 className="mb-2 text-xs font-bold text-slate-700">Historical photo capture</h3>
              <table className="w-full text-xs"><thead><tr className="border-b text-left text-slate-500"><th className="py-2">Capturing employee</th><th>Verified</th><th>Pending</th><th>Failed</th></tr></thead>
                <tbody>{employeeSummary.captured.map((row) => <tr key={row.employeeUserId} className="border-b border-slate-100"><td className="py-2 font-medium">{row.employeeName}</td><td>{row.verifiedLines}</td><td>{row.pendingLines}</td><td>{row.failedLines}</td></tr>)}</tbody>
              </table>
              {!employeeSummary.captured.length && <p className="py-3 text-xs text-slate-500">No capturing employees on this page.</p>}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span>Employee summary page {employeePage}{employeeHasNext ? ' · more results available' : ' · end of results'}</span>
            <div className="flex gap-2">
              <button type="button" disabled={employeePage <= 1 || loading} onClick={() => setEmployeePage((value) => Math.max(1, value - 1))} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Previous employees</button>
              <button type="button" disabled={!employeeHasNext || loading} onClick={() => setEmployeePage((value) => value + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Next employees</button>
            </div>
          </div>
          </>
        ) : <p className="mt-3 text-xs text-slate-500">Employee coverage is unavailable.</p>}
      </section>

      {/* Search & Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
            placeholder="Search pickup code, customer, or employee…"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
        </div>
        <select
          value={evidenceStatus}
          onChange={(e) => {
            setPage(1);
            setEvidenceStatus(e.target.value);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
        >
          <option value="">All Evidence Statuses</option>
          <option value="COMPLETE">Complete</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="PENDING_VERIFICATION">Pending Verification</option>
          <option value="INCOMPLETE">Incomplete</option>
          <option value="INCOMPLETE_GROUP">Incomplete or In Progress</option>
          <option value="VERIFICATION_FAILED">Verification Failed</option>
          <option value="EXCEPTION_DETECTED">Exception Detected</option>
          <option value="EXCEPTION_GROUP">All Evidence Exceptions</option>
          <option value="NOT_STARTED">Not Started</option>
          <option value="NOT_APPLICABLE">Not Applicable</option>
          <option value="LEGACY">Legacy</option>
        </select>
        <select
          value={customerPhotos}
          onChange={(e) => {
            setPage(1);
            setCustomerPhotos(e.target.value as '' | 'has' | 'none');
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
        >
          <option value="">All Customer Photos</option>
          <option value="has">Has Customer Photos</option>
          <option value="none">No Customer Photos</option>
        </select>
        <select value={employeeProfileId} onChange={(event) => { setPage(1); setEmployeeProfileId(event.target.value); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" aria-label="Assigned employee">
          <option value="">All assigned employees</option>
          {employeeProfileId && !employeeSummary?.assigned.some((employee) => employee.employeeProfileId === employeeProfileId) && <option value={employeeProfileId}>Selected employee</option>}
          {employeeSummary?.assigned.map((employee) => <option key={employee.employeeProfileId} value={employee.employeeProfileId}>{employee.employeeName}</option>)}
        </select>
        <select value={capturingEmployeeId} onChange={(event) => { setPage(1); setCapturingEmployeeId(event.target.value); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" aria-label="Capturing employee">
          <option value="">All capturing employees</option>
          {capturingEmployeeId && !employeeSummary?.captured.some((employee) => employee.employeeUserId === capturingEmployeeId) && <option value={capturingEmployeeId}>Selected employee</option>}
          {employeeSummary?.captured.map((employee) => <option key={employee.employeeUserId} value={employee.employeeUserId}>{employee.employeeName}</option>)}
        </select>
        <select value={`${sortBy}:${sortDirection}`} onChange={(event) => { const [field, direction] = event.target.value.split(':'); setPage(1); setSortBy(field); setSortDirection(direction); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" aria-label="Sort evidence">
          <option value="createdAt:desc">Newest pickups</option>
          <option value="pickupCode:asc">Pickup ID A–Z</option>
          <option value="pickupCode:desc">Pickup ID Z–A</option>
          <option value="scheduledDate:asc">Scheduled earliest</option>
          <option value="scheduledDate:desc">Scheduled latest</option>
          <option value="evidenceStatus:asc">Evidence status A–Z</option>
          <option value="coveragePercent:asc">Lowest coverage</option>
          <option value="coveragePercent:desc">Highest coverage</option>
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setPage(1);
            setEmployeePage(1);
            setDateFrom(e.target.value);
          }}
          aria-label="From date"
          className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setPage(1);
            setEmployeePage(1);
            setDateTo(e.target.value);
          }}
          aria-label="To date"
          className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
        />
        <button
          type="button"
          onClick={resetFilters}
          className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          Reset Filters
        </button>
      </div>

      {/* Monitoring Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading pickup photo evidence…</div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-600 flex items-center justify-center gap-2">
            <ShieldAlert className="w-4 h-4" />
            <span>{error}</span>
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No pickups match the current filters.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">Pickup ID</th>
                <th className="px-4 py-3 font-bold">Customer</th>
                <th className="px-4 py-3 font-bold">Assigned Employee</th>
                <th className="px-4 py-3 font-bold">Date / Status</th>
                <th className="px-4 py-3 font-bold">Customer Photos</th>
                <th className="px-4 py-3 font-bold">Employee Evidence</th>
                <th className="px-4 py-3 font-bold">Coverage</th>
                <th className="px-4 py-3 font-bold">Evidence Status</th>
                <th className="px-4 py-3 font-bold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((row) => (
                <tr key={row.pickupId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">{row.pickupCode}</td>
                  <td className="px-4 py-3 text-slate-700">{row.customerName}</td>
                  <td className="px-4 py-3 text-slate-600">{row.assignedEmployeeName || 'Unassigned'}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>{row.scheduledDate}</div>
                    <span className="text-[10px] text-slate-400">{row.status}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-slate-700 font-semibold">
                      {row.customerPhotoCount === 0
                        ? 'No Photos'
                        : `${row.customerPhotoCount} ${row.customerPhotoCount === 1 ? 'Photo' : 'Photos'}`}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-800">
                    {row.purchasedLineCount === 0
                      ? row.applicabilityStatus
                      : `${row.verifiedEmployeeLineCount}/${row.purchasedLineCount} Verified`}
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900">
                    {row.coveragePercent == null ? '—' : `${row.coveragePercent}%`}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        row.evidenceStatus === 'COMPLETE'
                          ? 'bg-emerald-50 text-[#1B5E3A]'
                          : row.evidenceStatus === 'EXCEPTION_DETECTED' || row.evidenceStatus === 'VERIFICATION_FAILED'
                            ? 'bg-rose-50 text-rose-700'
                            : row.evidenceStatus === 'INCOMPLETE' || row.evidenceStatus === 'PENDING_VERIFICATION'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {row.evidenceStatus.replaceAll('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedPickupId(row.pickupId)}
                      className="px-2.5 py-1 rounded-lg bg-[#1B5E3A]/10 hover:bg-[#1B5E3A] text-[#1B5E3A] hover:text-white font-bold text-[11px] cursor-pointer transition"
                    >
                      View Evidence
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {data && data.total > data.limit && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Showing {(data.page - 1) * data.limit + 1}–{Math.min(data.page * data.limit, data.total)} of {data.total}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page * data.limit >= data.total}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Individual Pickup Evidence Drawer / Modal */}
      {selectedPickupId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-4 sm:p-6 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500">Pickup Evidence Inspector</span>
              <button
                type="button"
                onClick={() => setSelectedPickupId(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <PickupEvidenceDetailsSection pickupId={selectedPickupId} />
          </div>
        </div>
      )}
    </div>
  );
};
