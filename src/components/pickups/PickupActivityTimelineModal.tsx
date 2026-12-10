/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  FileText,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Phone,
  RefreshCw,
  Scale,
  Shield,
  ShieldCheck,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { Button, DialogSurface, StatusBadge } from '../ui';
import { adminApiClient } from '../../lib/api-client';
import { useAdminAuth } from '../../context/AdminAuthContext';

export interface TimelineEventItem {
  _id: string;
  eventType: string;
  fromStatus?: string;
  toStatus?: string;
  occurredAt: string;
  actor: {
    role: string;
    name?: string | null;
    userId?: string | null;
  };
  payload?: Record<string, any>;
  displayTitle: string;
  displayDescription: string;
  stageCategory: string;
}

export interface ActivityPickupDetails {
  id: string;
  pickupCode: string;
  status: string;
  scheduledDate: string;
  preferredSlot: string;
  timeSlotId?: string;
  customerName: string;
  customerPhone: string;
  address: string;
  pincode?: string;
  assignment?: {
    employeeProfileId?: string;
    employeeName?: string;
    employeeCode?: string;
    vehicleType?: string;
    vehicleNumber?: string;
    assignedAt?: string;
    acceptedAt?: string | null;
  } | null;
  stopSequence?: number | null;
  closure?: {
    reason?: string | null;
    notes?: string | null;
    closedBy?: string | null;
  } | null;
  timestamps?: Record<string, string | null>;
  createdAt?: string;
  updatedAt?: string;
  minutesSinceLastActivity: number;
  exceptions: string[];
}

export interface WeighedItem {
  categoryId: string;
  productName: string;
  unit?: 'KG' | 'PIECE';
  pricingModel?: string;
  pieceCount?: number;
  grossWeightGrams: number;
  wastageGrams: number;
  netWeightGrams: number;
  ratePerKgSnapshot: number;
  appliedUnitRatePaise?: number;
  amount: number;
}

export interface ActivityReport {
  pickup: ActivityPickupDetails;
  events: TimelineEventItem[];
  durations?: Record<string, { milliseconds: number | null; state: 'COMPLETED' | 'ACTIVE' | 'INTERRUPTED' | 'UNAVAILABLE' }>;
  items: WeighedItem[];
  totals: {
    grossWeightGrams?: number;
    wastageGrams?: number;
    netWeightGrams?: number;
    totalPieceCount?: number;
    totalAmount?: number;
  };
  settlement?: {
    type: string;
    amount: number;
    status: string;
    payoutStatus?: string | null;
    settledAt?: string;
    receiptNumber?: string;
  } | null;
}

interface PickupActivityTimelineModalProps {
  pickupId: string;
  onClose: () => void;
  onAssignClick?: (pickupId: string) => void;
}

// Format date and time in Asia/Kolkata
function formatKolkataDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '—';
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
    return dateStr;
  }
}

// Relative time helper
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

// Currency formatter
function formatRupees(paise?: number): string {
  if (paise === undefined || paise === null) return '—';
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const PickupActivityTimelineModal: React.FC<PickupActivityTimelineModalProps> = ({
  pickupId,
  onClose,
  onAssignClick,
}) => {
  const { admin } = useAdminAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<ActivityReport | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [arrivalExceptionReason, setArrivalExceptionReason] = useState('');
  const [arrivalExceptionBusy, setArrivalExceptionBusy] = useState(false);
  const [arrivalExceptionError, setArrivalExceptionError] = useState('');

  const fetchTimeline = () => {
    setLoading(true);
    setError('');
    setRefreshIndex((p) => p + 1);
  };

  const approveArrivalException = async () => {
    setArrivalExceptionBusy(true);
    setArrivalExceptionError('');
    try {
      const result = await adminApiClient.post(`/admin/pickups/${encodeURIComponent(pickupId)}/arrival-exception`, { reason: arrivalExceptionReason.trim() });
      if (!result.success) {
        setArrivalExceptionError(result.error || 'Could not approve the GPS arrival exception.');
        return;
      }
      setArrivalExceptionReason('');
      fetchTimeline();
    } catch (error) {
      setArrivalExceptionError(error instanceof Error ? error.message : 'Could not approve the GPS arrival exception.');
    } finally {
      setArrivalExceptionBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await adminApiClient.get<ActivityReport>(
          `/admin/pickups/${encodeURIComponent(pickupId)}/activity`,
        );
        if (!active) return;
        if (res.success && res.data) {
          setData(res.data);
          setFetchedAt(Date.now());
        } else {
          setError(res.error || 'Failed to load activity timeline.');
        }
      } catch (err: any) {
        if (!active) return;
        setError(err?.message || 'Failed to load activity timeline.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [pickupId, refreshIndex]);

  // Stage progress steps
  const LIFECYCLE_STEPS = [
    { key: 'REQUESTED', label: 'Requested' },
    { key: 'SCHEDULED', label: 'Scheduled' },
    { key: 'ASSIGNED', label: 'Assigned' },
    { key: 'ON_THE_WAY', label: 'En Route' },
    { key: 'ARRIVED', label: 'Arrived' },
    { key: 'MEASURED', label: 'Weighed' },
    { key: 'CUSTOMER_CONFIRMED', label: 'Confirmed' },
    { key: 'SETTLED', label: 'Settled' },
    { key: 'COMPLETED', label: 'Completed' },
  ];

  const getStepStatus = (stepKey: string, currentStatus?: string) => {
    if (!currentStatus) return 'pending';
    if (currentStatus === 'CANCELLED' || currentStatus === 'FAILED') {
      return 'terminal';
    }
    const order = [
      'REQUESTED',
      'SCHEDULED',
      'ASSIGNED',
      'ON_THE_WAY',
      'ARRIVED',
      'VERIFIED',
      'IN_PROGRESS',
      'MEASURED',
      'SUMMARY_READY',
      'CUSTOMER_CONFIRMED',
      'PAYMENT_PENDING',
      'SETTLED',
      'OTP_VERIFIED',
      'INVOICED',
      'COMPLETED',
    ];
    const currentIndex = order.indexOf(currentStatus);
    const stepIndex = order.indexOf(stepKey);
    if (currentIndex >= stepIndex) return 'completed';
    return 'pending';
  };

  const getEventIcon = (eventType: string, stageCategory: string) => {
    if (eventType.includes('CANCEL')) return <XCircle className="w-4 h-4 text-rose-600" />;
    if (eventType.includes('FAIL')) return <AlertTriangle className="w-4 h-4 text-rose-600" />;
    if (eventType.includes('REORDER') || eventType.includes('SEQUENCE'))
      return <ArrowUpDown className="w-4 h-4 text-indigo-600" />;
    if (eventType.includes('ASSIGN')) return <Truck className="w-4 h-4 text-blue-600" />;
    if (eventType.includes('ON_THE_WAY') || eventType.includes('ARRIVED'))
      return <Navigation className="w-4 h-4 text-amber-600" />;
    if (eventType.includes('VERIFIED')) return <CheckCircle2 className="w-4 h-4 text-purple-600" />;
    if (eventType.includes('MEASURED') || eventType.includes('SUMMARY'))
      return <Scale className="w-4 h-4 text-teal-600" />;
    if (eventType.includes('CONFIRM')) return <ShieldCheck className="w-4 h-4 text-emerald-600" />;
    if (eventType.includes('SETTLED') || eventType.includes('PAYMENT'))
      return <Coins className="w-4 h-4 text-emerald-700" />;
    if (eventType.includes('COMPLETED')) return <Award className="w-4 h-4 text-emerald-600" />;

    switch (stageCategory) {
      case 'BOOKING':
      case 'SCHEDULING':
        return <Calendar className="w-4 h-4 text-blue-600" />;
      case 'DISPATCH':
        return <Truck className="w-4 h-4 text-blue-600" />;
      case 'FIELD_OPS':
        return <MapPin className="w-4 h-4 text-purple-600" />;
      case 'FINANCIAL':
        return <Coins className="w-4 h-4 text-emerald-600" />;
      case 'CLOSING':
        return <Award className="w-4 h-4 text-emerald-600" />;
      default:
        return <Clock className="w-4 h-4 text-slate-500" />;
    }
  };

  const getActorBadge = (actor: TimelineEventItem['actor']) => {
    const role = actor.role?.toUpperCase() || 'SYSTEM';
    if (role === 'ADMIN') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
          <Shield className="w-3 h-3" />
          <span>Admin {actor.name ? `· ${actor.name}` : ''}</span>
        </span>
      );
    }
    if (role === 'EMPLOYEE') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
          <Truck className="w-3 h-3" />
          <span>Employee {actor.name ? `· ${actor.name}` : ''}</span>
        </span>
      );
    }
    if (role === 'CUSTOMER') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <User className="w-3 h-3" />
          <span>Customer {actor.name ? `· ${actor.name}` : ''}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
        <Clock className="w-3 h-3" />
        <span>System</span>
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <DialogSurface
        onClose={onClose}
        label={`Pickup Activity Timeline - ${data?.pickup.pickupCode || pickupId}`}
        className="w-full max-w-4xl bg-white rounded-xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]"
      >
        {/* Header Strip */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-bold text-white tracking-wide">
                  {data?.pickup.pickupCode || pickupId}
                </span>
                {data?.pickup.status && (
                  <StatusBadge status={data.pickup.status} className="text-xs font-bold uppercase" />
                )}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-800/60">
                  <ShieldCheck className="w-3 h-3" />
                  Audit Traceability Verified
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Complete chronological activity log, actor attribution, operational exceptions & audit history
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchTimeline}
              disabled={loading}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
              title="Refresh Activity"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50/50">
          {loading && !data ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-700" />
              <p className="text-sm font-semibold">Loading verified audit history...</p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2">
              <p className="font-bold flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-rose-600" />
                Failed to load operational timeline
              </p>
              <p className="text-sm">{error}</p>
              <Button type="button" onClick={fetchTimeline} className="mt-2 text-xs font-bold">
                Retry
              </Button>
            </div>
          ) : data ? (
            <>
              {data.pickup.status === 'ON_THE_WAY'
                && (admin?.role === 'SUPER_ADMIN' || admin?.role === 'DISPATCHER')
                && !data.events.some((event) => event.eventType === 'ARRIVAL_EXCEPTION_APPROVED'
                  && event.payload?.assignedAt && data.pickup.assignment?.assignedAt
                  && new Date(String(event.payload.assignedAt)).getTime() === new Date(data.pickup.assignment.assignedAt).getTime()
                  && fetchedAt !== null && fetchedAt - new Date(event.occurredAt).getTime() >= 0
                  && fetchedAt !== null && fetchedAt - new Date(event.occurredAt).getTime() <= 30 * 60 * 1000) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                    <p className="text-sm font-semibold text-amber-900">GPS arrival exception</p>
                    <p className="text-xs text-amber-800">Use only when the pickup pin or employee GPS cannot verify arrival. Approval expires after 30 minutes and applies to this assignment only. The customer QR remains mandatory.</p>
                    <textarea aria-label="Arrival exception reason" maxLength={500} value={arrivalExceptionReason} onChange={(event) => setArrivalExceptionReason(event.target.value)} placeholder="Record the specific reason (at least 10 characters)" className="w-full rounded-md border border-amber-200 bg-white p-2 text-sm" />
                    {arrivalExceptionError && <p role="alert" className="text-xs text-rose-700">{arrivalExceptionError}</p>}
                    <Button type="button" disabled={arrivalExceptionBusy || arrivalExceptionReason.trim().length < 10} onClick={() => void approveArrivalException()}>{arrivalExceptionBusy ? 'Approving…' : 'Approve exception'}</Button>
                  </div>
                )}
              {/* Operational Snapshot Bar */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                {/* Customer Details */}
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Customer</span>
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-emerald-700" />
                    <span className="truncate">{data.pickup.customerName}</span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-400" />
                    <span>{data.pickup.customerPhone}</span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-start gap-1">
                    <MapPin className="w-3 h-3 text-slate-400 mt-0.5 shrink-0" />
                    <span className="line-clamp-2">{data.pickup.address}</span>
                  </div>
                </div>

                {/* Scheduled Slot & Date */}
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Schedule</span>
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <span>{data.pickup.scheduledDate}</span>
                  </div>
                  <div className="text-xs text-slate-600 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>{data.pickup.preferredSlot}</span>
                  </div>
                  {data.pickup.stopSequence && (
                    <div className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded w-fit">
                      Stop #{data.pickup.stopSequence}
                    </div>
                  )}
                </div>

                {/* Assignment & Vehicle */}
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assignment</span>
                  {data.pickup.assignment ? (
                    <>
                      <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-emerald-700" />
                        <span className="truncate">{data.pickup.assignment.employeeName}</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Code: {data.pickup.assignment.employeeCode || '—'}
                      </div>
                      <div className="text-xs font-mono text-slate-600">
                        {data.pickup.assignment.vehicleNumber} ({data.pickup.assignment.vehicleType})
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1">
                      <div className="text-sm font-bold text-amber-700 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                        <span>Unassigned</span>
                      </div>
                      <p className="text-xs text-slate-500">Awaiting employee dispatch</p>
                      {onAssignClick && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onAssignClick(data.pickup.id);
                          }}
                          className="text-xs font-bold text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                        >
                          Assign Now →
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Operational Timing & Exceptions */}
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Activity State</span>
                  <div className="text-sm font-bold text-slate-900">
                    {data.pickup.minutesSinceLastActivity < 2
                      ? 'Active now'
                      : `${data.pickup.minutesSinceLastActivity} mins ago`}
                  </div>
                  <div className="text-xs text-slate-500">
                    Last update: {formatKolkataDateTime(data.events[data.events.length - 1]?.occurredAt)}
                  </div>
                  {data.pickup.exceptions.length > 0 ? (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {data.pickup.exceptions.map((ex) => (
                        <span
                          key={ex}
                          className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200"
                        >
                          {ex}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" />
                      Normal Operations
                    </span>
                  )}
                </div>
              </div>

              {/* Lifecycle Progress Bar */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Lifecycle Stage Progress
                </span>
                <div className="relative flex items-center justify-between gap-1 overflow-x-auto py-2">
                  {LIFECYCLE_STEPS.map((step, idx) => {
                    const status = getStepStatus(step.key, data.pickup.status);
                    const isDone = status === 'completed';
                    const isTerminal = status === 'terminal';
                    return (
                      <React.Fragment key={step.key}>
                        <div className="flex flex-col items-center gap-1 min-w-[65px] text-center">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs transition-colors ${
                              isTerminal
                                ? 'bg-rose-100 text-rose-700 border border-rose-300'
                                : isDone
                                  ? 'bg-emerald-700 text-white shadow-xs'
                                  : 'bg-slate-100 text-slate-400 border border-slate-200'
                            }`}
                          >
                            {isDone ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <span>{idx + 1}</span>
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-bold ${
                              isDone ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                        {idx < LIFECYCLE_STEPS.length - 1 && (
                          <div
                            className={`flex-1 h-0.5 min-w-[20px] -mt-4 ${
                              isDone ? 'bg-emerald-600' : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {data.durations && <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-bold text-slate-900">Recorded activity durations</h3>
                <p className="mt-1 text-xs text-slate-500">Calculated from server timestamps. Unavailable stages have no verified start or end.</p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {Object.entries(data.durations).map(([name, duration]) => <div key={name} className="rounded-lg bg-slate-50 p-2 text-xs">
                    <span className="block text-slate-500">{name.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase())}</span>
                    <strong className="text-slate-900">{duration.milliseconds === null ? duration.state.toLowerCase() : `${Math.floor(duration.milliseconds / 60000)}m ${Math.floor((duration.milliseconds % 60000) / 1000)}s${duration.state === 'ACTIVE' ? ' · active' : ''}`}</strong>
                  </div>)}
                </div>
              </section>}

              {/* Chronological Activity Timeline */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-emerald-700" />
                    Chronological Event Log ({data.events.length} Events)
                  </h3>
                  <span className="text-[11px] font-bold text-slate-500">
                    Timezone: Asia/Kolkata (IST)
                  </span>
                </div>

                <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                  {data.events.map((ev, index) => {
                    return (
                      <div key={ev._id || index} className="relative group">
                        {/* Dot Icon */}
                        <div className="absolute -left-6 top-1 w-5 h-5 rounded-full bg-white border-2 border-slate-300 group-hover:border-emerald-600 flex items-center justify-center shadow-xs transition-colors">
                          <div className="w-2 h-2 rounded-full bg-slate-600 group-hover:bg-emerald-600" />
                        </div>

                        {/* Event Card */}
                        <div className="bg-slate-50 hover:bg-slate-100/80 transition-colors p-3.5 rounded-xl border border-slate-200/80 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                            <div className="flex items-center gap-2">
                              {getEventIcon(ev.eventType, ev.stageCategory)}
                              <span className="text-sm font-bold text-slate-900">
                                {ev.displayTitle}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                {ev.stageCategory}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              {getActorBadge(ev.actor)}
                              <span className="text-xs font-mono text-slate-500">
                                {formatKolkataDateTime(ev.occurredAt)}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                ({timeAgo(ev.occurredAt)})
                              </span>
                            </div>
                          </div>

                          <p className="text-xs text-slate-600">
                            {ev.displayDescription}
                          </p>

                          {/* Payload Details Highlights */}
                          {ev.payload && Object.keys(ev.payload).length > 0 && (
                            <div className="pt-2 border-t border-slate-200/60 flex flex-wrap gap-2 text-[11px]">
                              {ev.payload.reason && (
                                <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded font-medium">
                                  Reason: {ev.payload.reason}
                                </span>
                              )}
                              {ev.eventType === 'STATUS_ARRIVED' && ev.payload.arrivalEvidence && (
                                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                                  GPS: {ev.payload.arrivalEvidence.verificationResult === 'GPS_WITHIN_RADIUS' ? 'within configured area' : ev.payload.arrivalEvidence.verificationResult === 'ADMIN_APPROVED_EXCEPTION' ? 'Admin exception' : 'not verified'}
                                  {ev.payload.arrivalEvidence.exceptionReason ? ` · ${ev.payload.arrivalEvidence.exceptionReason}` : ''}
                                  {typeof ev.payload.arrivalEvidence.distanceMeters === 'number' ? ` · ${Math.round(ev.payload.arrivalEvidence.distanceMeters)} m from pickup pin` : ''}
                                  {typeof ev.payload.arrivalEvidence.accuracyMeters === 'number' ? ` · ±${Math.round(ev.payload.arrivalEvidence.accuracyMeters)} m accuracy` : ''}
                                </span>
                              )}
                              {ev.payload.notes && (
                                <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                                  Notes: {ev.payload.notes}
                                </span>
                              )}
                              {ev.payload.receiptNumber && (
                                <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-mono font-bold">
                                  Receipt: {ev.payload.receiptNumber}
                                </span>
                              )}
                              {ev.payload.netWeightGrams && (
                                <span className="bg-teal-50 text-teal-800 border border-teal-200 px-2 py-0.5 rounded font-bold">
                                  Net Weight: {ev.payload.netWeightGrams / 1000} kg
                                </span>
                              )}
                              {ev.payload.previousEmployeeName && (
                                <span className="bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded flex items-center gap-1 font-medium">
                                  <span>{ev.payload.previousEmployeeName}</span>
                                  <ArrowRight className="w-3 h-3" />
                                  <span>{ev.payload.employeeName}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Items Weighed Breakdown (if available) */}
              {data.items && data.items.length > 0 && (
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Scale className="w-4 h-4 text-emerald-700" />
                      Weighed Scrap Materials ({data.items.length} Items)
                    </h3>
                    <span className="text-xs font-bold text-slate-700">
                      Total Net:{' '}
                      {((data.totals?.netWeightGrams || 0) / 1000).toLocaleString('en-IN', {
                        maximumFractionDigits: 2,
                      })}{' '}
                      kg{data.totals?.totalPieceCount ? ` · ${data.totals.totalPieceCount} pcs` : ''}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="p-2.5 rounded-l-lg">Material</th>
                          <th className="p-2.5 text-right">Gross Wt</th>
                          <th className="p-2.5 text-right">Deduction</th>
                          <th className="p-2.5 text-right">Net Wt</th>
                          <th className="p-2.5 text-right">Unit Rate</th>
                          <th className="p-2.5 text-right rounded-r-lg">Total Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.items.map((item, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-2.5 font-bold text-slate-900 flex items-center gap-1.5">
                              <Package className="w-3.5 h-3.5 text-slate-400" />
                              <span>{item.productName}</span>
                            </td>
                            <td className="p-2.5 text-right font-mono text-slate-600">
                              {item.unit === 'PIECE' ? '—' : `${(item.grossWeightGrams / 1000).toFixed(2)} kg`}
                            </td>
                            <td className="p-2.5 text-right font-mono text-rose-600">
                              {item.unit === 'PIECE' ? '—' : `${(item.wastageGrams / 1000).toFixed(2)} kg`}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                              {item.unit === 'PIECE' ? `${item.pieceCount || 0} pcs` : `${(item.netWeightGrams / 1000).toFixed(2)} kg`}
                            </td>
                            <td className="p-2.5 text-right font-mono text-slate-700">
                              {formatRupees(item.appliedUnitRatePaise ?? item.ratePerKgSnapshot)}/{item.unit === 'PIECE' ? 'piece' : 'kg'}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-emerald-800">
                              {formatRupees(item.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t-2 border-slate-200 font-bold text-slate-900 bg-slate-50/50">
                        <tr>
                          <td className="p-2.5">Total Settlement</td>
                          <td className="p-2.5 text-right font-mono text-slate-600">
                            {((data.totals?.grossWeightGrams || 0) / 1000).toFixed(2)} kg
                          </td>
                          <td className="p-2.5 text-right font-mono text-rose-600">
                            {((data.totals?.wastageGrams || 0) / 1000).toFixed(2)} kg
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-800 font-bold">
                            {((data.totals?.netWeightGrams || 0) / 1000).toFixed(2)} kg{data.totals?.totalPieceCount ? ` · ${data.totals.totalPieceCount} pcs` : ''}
                          </td>
                          <td className="p-2.5 text-right">—</td>
                          <td className="p-2.5 text-right font-mono text-emerald-800 text-sm">
                            {formatRupees(data.totals?.totalAmount)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* Financial Settlement Snapshot */}
              {data.settlement && (
                <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-emerald-700" />
                      Settlement Record
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">
                      {data.settlement.payoutStatus === 'CONFIRMED' ? 'Payment confirmed' : data.settlement.payoutStatus === 'PENDING_CONFIRMATION' || (!data.settlement.payoutStatus && data.settlement.type === 'UPI') ? 'Payment pending' : 'Payment unconfirmed'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 text-[11px]">Payout Method</span>
                      <p className="font-bold text-slate-900">{data.settlement.type}</p>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px]">Amount</span>
                      <p className="font-mono font-bold text-emerald-800 text-sm">
                        {formatRupees(data.settlement.amount)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px]">Receipt Number</span>
                      <p className="font-mono text-slate-800">{data.settlement.receiptNumber || '—'}</p>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px]">Settled At</span>
                      <p className="text-slate-800">{formatKolkataDateTime(data.settlement.settledAt)}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Terminal Closure Reason (if cancelled or failed) */}
              {data.pickup.closure && (data.pickup.closure.reason || data.pickup.closure.notes) && (
                <div className="bg-rose-50 p-4 rounded-xl border border-rose-200 space-y-1 text-xs">
                  <span className="font-bold text-rose-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    Terminal Closure Reason
                  </span>
                  {data.pickup.closure.reason && (
                    <p className="font-semibold text-rose-800">
                      Reason: {data.pickup.closure.reason}
                    </p>
                  )}
                  {data.pickup.closure.notes && (
                    <p className="text-slate-600">Notes: {data.pickup.closure.notes}</p>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer Guarantee Bar */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Audit Guarantee: All events, price snapshots and timestamps are immutable and permanently recorded.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-bold"
            >
              Close
            </Button>
          </div>
        </div>
      </DialogSurface>
    </div>
  );
};
