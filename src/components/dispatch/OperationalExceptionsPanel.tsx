/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  Shield,
  Truck,
} from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import { adminApiClient } from '../../lib/api-client';

export interface OperationalExceptionRow {
  id: string;
  pickupCode: string;
  status: string;
  customerName: string;
  customerPhone: string;
  address: string;
  city: string;
  scheduledDate: string;
  preferredSlot: string;
  timeSlotId?: string;
  assignedEmployee?: {
    id?: string;
    name?: string;
    code?: string;
    vehicleNumber?: string;
    vehicleType?: string;
  } | null;
  primaryException: string;
  exceptionTypes: string[];
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  reason: string;
  lastActivityAt: string;
  minutesSinceLastActivity: number;
  netWeightKg?: number;
  totalAmount?: number;
}

export interface ExceptionsResponse {
  counts: {
    totalExceptions: number;
    overdue: number;
    unassigned: number;
    missedSchedule: number;
    stalled: number;
    paymentPending: number;
    failed: number;
    cancelled: number;
  };
  items: OperationalExceptionRow[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AuditHistoryRow {
  id: string;
  pickupId: string;
  eventType: string;
  fromStatus?: string;
  toStatus: string;
  occurredAt: string;
  actor: {
    role: string;
    name?: string | null;
    userId?: string | null;
  };
  payload: Record<string, any>;
  displayTitle: string;
  displayDescription: string;
  stageCategory: string;
}

interface OperationalExceptionsPanelProps {
  selectedDate: string;
  onOpenTimeline: (pickupId: string) => void;
  onSelectOrderToAssign: (pickupId: string) => void;
}

function timeAgo(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    const diffMs = Date.now() - d.getTime();
    const diffMins = Math.max(0, Math.floor(diffMs / 60000));
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} hr${diffHours > 1 ? 's' : ''} ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
  } catch {
    return '';
  }
}

function formatKolkataDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return dateStr || '—';
  }
}

export const OperationalExceptionsPanel: React.FC<OperationalExceptionsPanelProps> = ({
  selectedDate,
  onOpenTimeline,
  onSelectOrderToAssign,
}) => {
  const [subView, setSubView] = useState<'exceptions' | 'audit_log'>('exceptions');

  // Exceptions state
  const [exceptionsData, setExceptionsData] = useState<ExceptionsResponse | null>(null);
  const [exceptionsLoading, setExceptionsLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDateMode, setFilterDateMode] = useState<'SELECTED' | 'ALL'>('SELECTED');
  const [page, setPage] = useState(1);

  // Audit history state
  const [historyItems, setHistoryItems] = useState<AuditHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (subView === 'exceptions') {
        try {
          const qParam = searchQuery.trim() ? `&q=${encodeURIComponent(searchQuery.trim())}` : '';
          const typeParam = typeFilter !== 'ALL' ? `&type=${encodeURIComponent(typeFilter)}` : '';
          const dateParam = filterDateMode === 'SELECTED' && selectedDate ? `&date=${encodeURIComponent(selectedDate)}` : '';
          const res = await adminApiClient.get<ExceptionsResponse>(
            `/admin/pickups/exceptions?page=${page}&limit=20${dateParam}${typeParam}${qParam}`,
          );
          if (active && res.success && res.data) {
            setExceptionsData(res.data);
          }
        } catch (err) {
          console.error('Failed to load exceptions:', err);
        } finally {
          if (active) setExceptionsLoading(false);
        }
      } else {
        try {
          const dateParam = filterDateMode === 'SELECTED' && selectedDate ? `&date=${encodeURIComponent(selectedDate)}` : '';
          const res = await adminApiClient.get<{
            items: AuditHistoryRow[];
            pagination: { total: number; page: number; limit: number };
          }>(`/admin/pickups/history?page=${historyPage}&limit=20${dateParam}`);
          if (active && res.success && res.data) {
            setHistoryItems(res.data.items || []);
            setHistoryTotal(res.data.pagination?.total || 0);
          }
        } catch (err) {
          console.error('Failed to load history:', err);
        } finally {
          if (active) setHistoryLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [subView, selectedDate, filterDateMode, typeFilter, searchQuery, page, historyPage, refreshTrigger]);

  const counts = exceptionsData?.counts;

  const TYPE_TABS = [
    { key: 'ALL', label: 'All Exceptions', count: counts?.totalExceptions },
    { key: 'OVERDUE', label: 'Overdue', count: counts?.overdue, color: 'text-rose-700 bg-rose-50' },
    { key: 'UNASSIGNED', label: 'Unassigned', count: counts?.unassigned, color: 'text-amber-700 bg-amber-50' },
    { key: 'MISSED_SCHEDULE', label: 'Missed Schedule', count: counts?.missedSchedule, color: 'text-rose-700 bg-rose-50' },
    { key: 'STALLED', label: 'Stalled In-Progress', count: counts?.stalled, color: 'text-amber-700 bg-amber-50' },
    { key: 'PAYMENT_PENDING', label: 'Payment Pending', count: counts?.paymentPending, color: 'text-teal-700 bg-teal-50' },
    { key: 'FAILED', label: 'Failed Collections', count: counts?.failed, color: 'text-rose-700 bg-rose-50' },
    { key: 'CANCELLED', label: 'Cancelled', count: counts?.cancelled, color: 'text-slate-700 bg-slate-100' },
  ];

  return (
    <div className="space-y-4">
      {/* Header Banner & Sub-View Switcher */}
      <section className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-rose-600" />
            Operational Tracking & Exception Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Identify delayed, stalled, unassigned, failed or payment-pending pickups requiring immediate operational oversight.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Sub-view toggle */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => setSubView('exceptions')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                subView === 'exceptions'
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Active Exceptions</span>
              {counts && counts.totalExceptions > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white font-mono">
                  {counts.totalExceptions}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSubView('audit_log')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                subView === 'audit_log'
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Audit Event Ledger</span>
            </button>
          </div>

          <Button
            type="button"
            onClick={() => {
              if (subView === 'exceptions') setExceptionsLoading(true);
              else setHistoryLoading(true);
              setRefreshTrigger((p) => p + 1);
            }}
            className="p-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${exceptionsLoading || historyLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </section>

      {subView === 'exceptions' ? (
        <>
          {/* KPI Exception Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total</span>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1">
                {counts?.totalExceptions ?? '—'}
              </div>
              <span className="text-[10px] text-slate-500">Exceptions</span>
            </div>
            <div className="bg-rose-50/60 p-3 rounded-xl border border-rose-200/80 shadow-xs">
              <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">Overdue</span>
              <div className="text-xl font-bold font-mono text-rose-700 mt-1">
                {counts?.overdue ?? 0}
              </div>
              <span className="text-[10px] text-rose-600">Past schedule</span>
            </div>
            <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200/80 shadow-xs">
              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">Unassigned</span>
              <div className="text-xl font-bold font-mono text-amber-700 mt-1">
                {counts?.unassigned ?? 0}
              </div>
              <span className="text-[10px] text-amber-600">No driver</span>
            </div>
            <div className="bg-rose-50/60 p-3 rounded-xl border border-rose-200/80 shadow-xs">
              <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">Missed Slot</span>
              <div className="text-xl font-bold font-mono text-rose-700 mt-1">
                {counts?.missedSchedule ?? 0}
              </div>
              <span className="text-[10px] text-rose-600">Slot elapsed</span>
            </div>
            <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200/80 shadow-xs">
              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">Stalled</span>
              <div className="text-xl font-bold font-mono text-amber-700 mt-1">
                {counts?.stalled ?? 0}
              </div>
              <span className="text-[10px] text-amber-600">&gt; 120m inactive</span>
            </div>
            <div className="bg-teal-50/60 p-3 rounded-xl border border-teal-200/80 shadow-xs">
              <span className="text-[10px] font-bold text-teal-800 uppercase tracking-wider">Pay Pending</span>
              <div className="text-xl font-bold font-mono text-teal-700 mt-1">
                {counts?.paymentPending ?? 0}
              </div>
              <span className="text-[10px] text-teal-600">Awaiting payout</span>
            </div>
            <div className="bg-rose-50/60 p-3 rounded-xl border border-rose-200/80 shadow-xs">
              <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">Failed</span>
              <div className="text-xl font-bold font-mono text-rose-700 mt-1">
                {counts?.failed ?? 0}
              </div>
              <span className="text-[10px] text-rose-600">Collection failed</span>
            </div>
            <div className="bg-slate-100 p-3 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Cancelled</span>
              <div className="text-xl font-bold font-mono text-slate-800 mt-1">
                {counts?.cancelled ?? 0}
              </div>
              <span className="text-[10px] text-slate-500">Order cancelled</span>
            </div>
          </div>

          {/* Filters Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            {/* Type filter tabs */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
              {TYPE_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setTypeFilter(tab.key);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                    typeFilter === tab.key
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 bg-slate-100'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                        typeFilter === tab.key ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Search and Date controls */}
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search code, customer, driver..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-brand w-56"
                />
              </div>

              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setFilterDateMode('SELECTED');
                    setPage(1);
                  }}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    filterDateMode === 'SELECTED' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {selectedDate}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterDateMode('ALL');
                    setPage(1);
                  }}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    filterDateMode === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  All Dates
                </button>
              </div>
            </div>
          </div>

          {/* Exceptions Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            {exceptionsLoading && !exceptionsData ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
                <Loader2 className="w-7 h-7 animate-spin text-emerald-700" />
                <span className="text-xs font-semibold">Scanning operational queues for exceptions...</span>
              </div>
            ) : exceptionsData?.items.length === 0 ? (
              <div className="py-16 text-center text-slate-500 space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <h3 className="text-sm font-bold text-slate-900">No Operational Exceptions Detected</h3>
                <p className="text-xs text-slate-400">
                  All active pickups for this filter are proceeding within regular operational parameters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="p-3">Pickup</th>
                      <th className="p-3">Customer & Address</th>
                      <th className="p-3">Schedule</th>
                      <th className="p-3">Exception & Reason</th>
                      <th className="p-3">Assigned Driver</th>
                      <th className="p-3">Last Activity</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {exceptionsData?.items.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="p-3">
                          <div className="font-mono font-bold text-slate-900 text-sm">{row.pickupCode}</div>
                          <div className="mt-1">
                            <StatusBadge status={row.status} className="text-[10px] font-bold uppercase" />
                          </div>
                        </td>

                        <td className="p-3 max-w-xs">
                          <div className="font-bold text-slate-900">{row.customerName}</div>
                          <div className="text-slate-500 text-[11px] flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{row.customerPhone}</span>
                          </div>
                          <div className="text-slate-500 text-[11px] line-clamp-1 mt-0.5">
                            {row.address}
                          </div>
                        </td>

                        <td className="p-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-blue-600 shrink-0" />
                            <span>{row.scheduledDate}</span>
                          </div>
                          <div className="text-slate-500 text-[11px] flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{row.preferredSlot}</span>
                          </div>
                        </td>

                        <td className="p-3 max-w-sm">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                row.severity === 'CRITICAL'
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : row.severity === 'WARNING'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {row.primaryException}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-snug">
                            {row.reason}
                          </p>
                        </td>

                        <td className="p-3 whitespace-nowrap">
                          {row.assignedEmployee ? (
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1">
                                <Truck className="w-3 h-3 text-emerald-700" />
                                <span>{row.assignedEmployee.name}</span>
                              </div>
                              {row.assignedEmployee.vehicleNumber && (
                                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                  {row.assignedEmployee.vehicleNumber}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded border border-amber-200 text-[11px]">
                              Unassigned
                            </span>
                          )}
                        </td>

                        <td className="p-3 whitespace-nowrap text-slate-500">
                          <div className="font-medium text-slate-800">
                            {row.minutesSinceLastActivity < 2
                              ? 'Active just now'
                              : `${row.minutesSinceLastActivity}m ago`}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {formatKolkataDateTime(row.lastActivityAt)}
                          </div>
                        </td>

                        <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenTimeline(row.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer shadow-xs"
                            title="View Complete Activity Timeline"
                          >
                            <Clock className="w-3 h-3 text-emerald-700" />
                            <span>Timeline ↗</span>
                          </button>

                          {['REQUESTED', 'SCHEDULED', 'ASSIGNED'].includes(row.status) && (
                            <button
                              type="button"
                              onClick={() => onSelectOrderToAssign(row.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand hover:bg-[var(--brand-hover)] text-white font-bold text-xs cursor-pointer shadow-xs"
                            >
                              <span>{row.assignedEmployee ? 'Reassign' : 'Assign'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Controls */}
            {exceptionsData && exceptionsData.pagination.totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 bg-slate-50/50">
                <span>
                  Showing page {exceptionsData.pagination.page} of {exceptionsData.pagination.totalPages} ({exceptionsData.pagination.total} total)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-slate-200 bg-white"
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    disabled={page >= exceptionsData.pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1 rounded-lg border border-slate-200 bg-white"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Global Audit History View */
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs space-y-4 p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-700" />
                Immutable Operational Audit Event Log
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Append-only ledger of status changes, technician assignments, weighing events, and route reorderings.
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
              {historyTotal} Total Events Recorded
            </span>
          </div>

          {historyLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-700" />
              <span className="text-xs font-semibold">Loading chronological audit ledger...</span>
            </div>
          ) : historyItems.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-xs">
              No audit events found for the selected date window.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3 rounded-l-lg">Timestamp (IST)</th>
                    <th className="p-3">Pickup</th>
                    <th className="p-3">Event & Category</th>
                    <th className="p-3">Transition</th>
                    <th className="p-3">Actor Attribution</th>
                    <th className="p-3">Context & Notes</th>
                    <th className="p-3 text-right rounded-r-lg">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="p-3 whitespace-nowrap font-mono text-slate-600">
                        <div>{formatKolkataDateTime(item.occurredAt)}</div>
                        <span className="text-[10px] text-slate-400">({timeAgo(item.occurredAt)})</span>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenTimeline(item.pickupId)}
                          className="font-mono font-bold text-emerald-800 hover:underline cursor-pointer"
                        >
                          AK-{item.pickupId.slice(-4).toUpperCase()}
                        </button>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{item.displayTitle}</div>
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                          {item.stageCategory}
                        </span>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        {item.fromStatus ? (
                          <div className="flex items-center gap-1 font-mono text-[11px]">
                            <span className="text-slate-500">{item.fromStatus}</span>
                            <ArrowRight className="w-3 h-3 text-slate-400" />
                            <span className="font-bold text-slate-900">{item.toStatus}</span>
                          </div>
                        ) : (
                          <span className="font-mono font-bold text-slate-900">{item.toStatus}</span>
                        )}
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                          <span>{item.actor.role}</span>
                          {item.actor.name && <span className="text-slate-500">· {item.actor.name}</span>}
                        </span>
                      </td>

                      <td className="p-3 max-w-sm text-slate-600 text-xs">
                        <p className="line-clamp-2">{item.displayDescription}</p>
                        {item.payload?.reason && (
                          <span className="text-[10px] text-amber-800 font-semibold mt-0.5 block">
                            Reason: {item.payload.reason}
                          </span>
                        )}
                      </td>

                      <td className="p-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenTimeline(item.pickupId)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer shadow-xs"
                        >
                          Timeline ↗
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* History Pagination */}
          {historyTotal > 20 && (
            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Showing page {historyPage} of {Math.ceil(historyTotal / 20)} ({historyTotal} events)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  disabled={historyPage <= 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-lg border border-slate-200 bg-white"
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  disabled={historyPage >= Math.ceil(historyTotal / 20)}
                  onClick={() => setHistoryPage((p) => p + 1)}
                  className="px-3 py-1 rounded-lg border border-slate-200 bg-white"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
