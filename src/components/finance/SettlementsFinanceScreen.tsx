"use client";

import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  CreditCard,
  Banknote,
  Search,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Heart,
  ExternalLink,
} from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { Button, Card, StatusBadge } from '../ui';
import { PickupActivityTimelineModal } from '../pickups/PickupActivityTimelineModal';
import { useAdminNav } from '../../context/AdminNavContext';

interface SettlementItem {
  _id: string;
  pickupId: string;
  pickupCode: string;
  pickupStatus: string;
  customerName: string;
  customerPhone: string;
  city: string;
  employeeName: string;
  employeeCode: string;
  vehicleNumber: string;
  type: 'CASH' | 'UPI' | 'DONATE';
  amount: number;
  amountRupees: string;
  status: string;
  payoutStatus?: string;
  upiReference?: string | null;
  receiptNumber?: string | null;
  idempotencyKey: string;
  settledAt: string;
}

interface SummaryData {
  totalSettledPaise: number;
  totalSettledRupees: string;
  completedCount: number;
  pendingPayoutsPaise: number;
  pendingPayoutsRupees: string;
  pendingPayoutsCount: number;
  failedCount: number;
  byType: {
    CASH: { count: number; amountPaise: number; amountRupees: string };
    UPI: { count: number; amountPaise: number; amountRupees: string };
    DONATE: { count: number; amountPaise: number; amountRupees: string };
  };
}

const getPastDateStr = (days: number) => {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().split('T')[0];
};

const getTodayStr = () => new Date().toISOString().split('T')[0];

export const SettlementsFinanceScreen: React.FC = () => {
  const [items, setItems] = useState<SettlementItem[]>([]);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Filters
  const [datePreset, setDatePreset] = useState<'TODAY' | '7D' | '30D' | 'ALL'>('30D');
  const [dateFrom, setDateFrom] = useState(() => getPastDateStr(30));
  const [dateTo, setDateTo] = useState(() => getTodayStr());
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'CASH' | 'UPI' | 'DONATE'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CONFIRMED' | 'PENDING_CONFIRMATION' | 'FAILED' | 'REVERSED'>('ALL');
  const { selectedDivisionId } = useAdminNav();
  const [searchQuery, setSearchQuery] = useState('');

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modal inspection
  const [selectedPickupId, setSelectedPickupId] = useState<string | null>(null);

  // Helper to compute date range from presets
  const applyDatePreset = useCallback((preset: 'TODAY' | '7D' | '30D' | 'ALL') => {
    setDatePreset(preset);
    setPage(1);
    if (preset === 'TODAY') {
      const todayStr = getTodayStr();
      setDateFrom(todayStr);
      setDateTo(todayStr);
    } else if (preset === '7D') {
      setDateFrom(getPastDateStr(7));
      setDateTo(getTodayStr());
    } else if (preset === '30D') {
      setDateFrom(getPastDateStr(30));
      setDateTo(getTodayStr());
    } else {
      setDateFrom('');
      setDateTo('');
    }
  }, []);

  // Load Settlements and Summary
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const params = new URLSearchParams();
        if (dateFrom) params.append('dateFrom', dateFrom);
        if (dateTo) params.append('dateTo', dateTo);
        if (typeFilter !== 'ALL') params.append('type', typeFilter);
        if (statusFilter !== 'ALL') params.append('payoutStatus', statusFilter);
        if (selectedDivisionId !== 'all') params.append('divisionId', selectedDivisionId);
        if (searchQuery.trim()) params.append('search', searchQuery.trim());
        params.append('page', String(page));
        params.append('limit', '20');

        const [settlementsRes, summaryRes] = await Promise.all([
          adminApiClient.get<{ items: SettlementItem[]; total: number; page: number; limit: number; totalPages: number }>(
            `/admin/settlements?${params.toString()}`,
          ),
          adminApiClient.get<SummaryData>(
            `/admin/settlements/summary?${dateFrom ? `dateFrom=${dateFrom}&` : ''}${dateTo ? `dateTo=${dateTo}&` : ''}${selectedDivisionId !== 'all' ? `divisionId=${encodeURIComponent(selectedDivisionId)}` : ''}`,
          ),
        ]);

        if (active && settlementsRes.success && settlementsRes.data) {
          setItems(settlementsRes.data.items || []);
          setTotalPages(settlementsRes.data.totalPages || 1);
          setTotalCount(settlementsRes.data.total || 0);
        }

        if (active && summaryRes.success && summaryRes.data) {
          setSummary(summaryRes.data);
        }
      } catch (err) {
        console.warn('Failed to load settlements:', err);
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [dateFrom, dateTo, typeFilter, statusFilter, searchQuery, page, refreshTrigger, selectedDivisionId]);

  const handleRefresh = () => {
    setLoading(true);
    setRefreshTrigger((prev) => prev + 1);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-brand">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Settlements & Payout Ledger
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  Integer Paise Precision
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Authoritative customer scrap payouts, transaction audit trail, and cash reconciliation.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={loading}
            className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* 2. KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Settled Value */}
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
                  <span className="text-xs font-semibold">Confirmed Customer Payouts</span>
            <div className="p-1.5 rounded-lg bg-emerald-50 text-brand border border-emerald-100">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900">
            ₹{summary?.totalSettledRupees || '0.00'}
          </div>
          <div className="text-xs text-emerald-700 font-medium mt-1 flex items-center gap-1">
            <span>{summary?.completedCount || 0} customer orders settled</span>
          </div>
        </Card>

        {/* Card 2: Pending Customer Payouts */}
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Pending Customer Payouts</span>
            <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-amber-800">
            ₹{summary?.pendingPayoutsRupees || '0.00'}
          </div>
          <div className="text-xs text-amber-700 font-medium mt-1 flex items-center gap-1">
            <span>{summary?.pendingPayoutsCount || 0} pickups awaiting payment</span>
          </div>
        </Card>

        {/* Card 3: Payment Methods Split */}
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Payment Methods</span>
            <div className="p-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between items-center text-slate-700">
              <span className="flex items-center gap-1">
                <Banknote className="w-3.5 h-3.5 text-emerald-600" /> Cash:
              </span>
              <span className="font-semibold">₹{summary?.byType.CASH.amountRupees || '0.00'} ({summary?.byType.CASH.count || 0})</span>
            </div>
            <div className="flex justify-between items-center text-slate-700">
              <span className="flex items-center gap-1">
                <CreditCard className="w-3.5 h-3.5 text-blue-600" /> UPI:
              </span>
              <span className="font-semibold">₹{summary?.byType.UPI.amountRupees || '0.00'} ({summary?.byType.UPI.count || 0})</span>
            </div>
            <div className="flex justify-between items-center text-slate-700">
              <span className="flex items-center gap-1">
                <Heart className="w-3.5 h-3.5 text-rose-500" /> Donate:
              </span>
              <span className="font-semibold">₹{summary?.byType.DONATE.amountRupees || '0.00'} ({summary?.byType.DONATE.count || 0})</span>
            </div>
          </div>
        </Card>

        {/* Card 4: Failed / Disputed */}
        <Card className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold">Failed Payout Attempts</span>
            <div className="p-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {summary?.failedCount || 0}
          </div>
          <div className="text-xs text-slate-500 font-medium mt-1">
            {summary?.failedCount ? 'Requires supervisor intervention' : '0 unresolved disputes'}
          </div>
        </Card>
      </div>

      {/* 3. Filter Bar & Controls */}
      <Card className="p-4 bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Quick Date Presets */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => applyDatePreset('TODAY')}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                datePreset === 'TODAY' ? 'bg-white shadow-xs font-bold text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('7D')}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                datePreset === '7D' ? 'bg-white shadow-xs font-bold text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('30D')}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                datePreset === '30D' ? 'bg-white shadow-xs font-bold text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last 30 Days
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('ALL')}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                datePreset === 'ALL' ? 'bg-white shadow-xs font-bold text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Time
            </button>
          </div>

          {/* Filters: Method & Status */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {/* Payment Method Filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-medium mr-1">Method:</span>
              {(['ALL', 'CASH', 'UPI', 'DONATE'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium transition cursor-pointer ${
                    typeFilter === t
                      ? 'bg-brand text-white border-brand'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t === 'ALL' ? 'All Methods' : t}
                </button>
              ))}
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-medium mr-1">Status:</span>
              {(['ALL', 'CONFIRMED', 'PENDING_CONFIRMATION', 'FAILED', 'REVERSED'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setStatusFilter(s);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium transition cursor-pointer ${
                    statusFilter === s
                      ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {s === 'ALL' ? 'All' : s === 'PENDING_CONFIRMATION' ? 'Pending confirmation' : s}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search & Custom Date Filters */}
        <div className="flex flex-col sm:flex-row items-center gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by Pickup Code (AK-XXXX), UPI Reference, Phone, Employee..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-brand/20 focus:border-brand"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setDatePreset('ALL');
                setPage(1);
              }}
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 text-slate-700"
            />
            <span className="text-slate-400">To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setDatePreset('ALL');
                setPage(1);
              }}
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 text-slate-700"
            />
          </div>
        </div>
      </Card>

      {/* 4. Transactions Table */}
      <Card className="bg-white border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <span>Settlement Ledger</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
              {totalCount} total
            </span>
          </h2>
          <span className="text-xs text-slate-400">
            Page {page} of {totalPages}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-slate-500 font-semibold border-b border-slate-200/60">
              <tr>
                <th className="py-3 px-4">Pickup Code</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Executive / Fleet</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Payout Status</th>
                <th className="py-3 px-4">Transaction Ref</th>
                <th className="py-3 px-4 text-right">Settled Amount</th>
                <th className="py-3 px-4">Settled At</th>
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-brand" />
                    Loading settlement records...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    No settlement records found matching the active filters.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item._id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {item.pickupCode}
                      <div className="mt-0.5">
                        <StatusBadge status={item.pickupStatus} className="text-[10px]" />
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{item.customerName}</div>
                      <div className="text-[11px] text-slate-400">{item.customerPhone} • {item.city}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{item.employeeName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {item.employeeCode} {item.vehicleNumber ? `• ${item.vehicleNumber}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                          item.type === 'UPI'
                            ? 'bg-blue-100 text-blue-800 border border-blue-200'
                            : item.type === 'CASH'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {item.type === 'UPI' && <CreditCard className="w-3 h-3" />}
                        {item.type === 'CASH' && <Banknote className="w-3 h-3" />}
                        {item.type === 'DONATE' && <Heart className="w-3 h-3" />}
                        {item.type}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={item.payoutStatus || 'UNKNOWN'} className="text-[10px]" />
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      {item.upiReference ? (
                        <span className="font-semibold text-blue-700">{item.payoutStatus === 'CONFIRMED' ? item.upiReference : `Entered reference (unverified): ${item.upiReference}`}</span>
                      ) : item.receiptNumber ? (
                        <span className="text-slate-600">{item.receiptNumber}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="text-sm font-bold text-slate-900 font-mono">
                        ₹{item.amountRupees}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {item.amount} paise
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-500 text-[11px]">
                      {item.settledAt
                        ? new Date(item.settledAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedPickupId(item.pickupId)}
                        className="text-xs text-brand hover:text-[var(--brand-hover)] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        title="View Full Activity Timeline"
                      >
                        Timeline <ExternalLink className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <div>
              Showing page <span className="font-bold text-slate-900">{page}</span> of{' '}
              <span className="font-bold text-slate-900">{totalPages}</span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* 5. Pickup Activity Timeline Modal Integration */}
      {selectedPickupId && (
        <PickupActivityTimelineModal
          pickupId={selectedPickupId}
          onClose={() => setSelectedPickupId(null)}
        />
      )}
    </div>
  );
};
