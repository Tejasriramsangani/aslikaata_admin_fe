/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Truck,
  X,
} from 'lucide-react';
import { Button, DialogSurface, StatusBadge } from '../ui';
import { adminApiClient } from '../../lib/api-client';

export interface RouteStopItem {
  stopNumber: number;
  pickupId: string;
  pickupCode: string;
  status: string;
  stageLabel: string;
  customerName: string;
  customerPhone: string;
  address: string;
  pincode: string;
  landmark: string | null;
  coordinates: { lat: number; lng: number } | null;
  hasCoordinates: boolean;
  timeSlot: string;
  timeSlotId: string;
  estimatedWeightKg: number;
  estimatedWeightLabel: string;
  categories: string[];
  directionsUrl: string;
  mapUrl: string;
}

export interface EmployeeRouteReport {
  date: string;
  employee: {
    id: string;
    name: string;
    code: string;
    phone: string;
    onDuty: boolean;
    status: string;
  };
  vehicle: {
    id: string;
    name: string;
    registrationNumber: string;
    vehicleType: string;
    capacityKg: number;
    maxStops: number;
  } | null;
  summary: {
    totalStops: number;
    completedStops: number;
    inProgressStops: number;
    pendingStops: number;
    totalEstimatedWeightKg: number;
    vehicleCapacityKg: number;
    capacityUtilizationPercent: number;
  };
  stops: RouteStopItem[];
  conflicts: string[];
}

interface EmployeeRoutePlanningModalProps {
  employeeId: string;
  employeeName: string;
  date: string;
  onClose: () => void;
  onSequenceSaved?: () => void;
}

export const EmployeeRoutePlanningModal: React.FC<EmployeeRoutePlanningModalProps> = ({
  employeeId,
  employeeName,
  date,
  onClose,
  onSequenceSaved,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [routeReport, setRouteReport] = useState<EmployeeRouteReport | null>(null);
  const [stops, setStops] = useState<RouteStopItem[]>([]);
  const [savingSequence, setSavingSequence] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [refreshIndex, setRefreshIndex] = useState(0);

  const fetchRoute = () => {
    setLoading(true);
    setRefreshIndex((p) => p + 1);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await adminApiClient.get<EmployeeRouteReport>(
          `/admin/dispatch/employee-route?employeeId=${encodeURIComponent(employeeId)}&date=${encodeURIComponent(date)}`,
        );
        if (!active) return;
        if (res.success && res.data) {
          setRouteReport(res.data);
          setStops(res.data.stops);
        } else {
          setError(res.error || 'Failed to load route plan.');
        }
      } catch (err: any) {
        if (!active) return;
        setError(err?.message || 'Failed to load route plan.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [employeeId, date, refreshIndex]);

  const moveStop = (index: number, direction: 'UP' | 'DOWN') => {
    if (direction === 'UP' && index === 0) return;
    if (direction === 'DOWN' && index === stops.length - 1) return;

    const newIndex = direction === 'UP' ? index - 1 : index + 1;
    const targetA = stops[index];
    const targetB = stops[newIndex];

    // Terminal stops should not be moved
    if (['COMPLETED', 'CANCELLED', 'FAILED'].includes(targetA.status) || ['COMPLETED', 'CANCELLED', 'FAILED'].includes(targetB.status)) {
      return;
    }

    const updated = [...stops];
    updated[index] = targetB;
    updated[newIndex] = targetA;

    // Renumber stopNumber
    const renumbered = updated.map((s, idx) => ({ ...s, stopNumber: idx + 1 }));
    setStops(renumbered);
  };

  const handleSaveSequence = async () => {
    setSavingSequence(true);
    setSaveSuccess('');
    setError('');
    try {
      const pickupIds = stops.map((s) => s.pickupId);
      const res = await adminApiClient.post('/admin/dispatch/employee-route/sequence', {
        employeeId,
        date,
        pickupIds,
        reason: 'Adjusted scheduled sequence by dispatcher',
      });
      if (res.success) {
        setSaveSuccess('Route sequence saved successfully.');
        setTimeout(() => setSaveSuccess(''), 3000);
        setRefreshIndex((prev) => prev + 1);
        if (onSequenceSaved) onSequenceSaved();
      } else {
        setError(res.error || 'Failed to save route sequence.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save route sequence.');
    } finally {
      setSavingSequence(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <DialogSurface
        onClose={onClose}
        label={`Route Plan - ${employeeName}`}
        className="w-full max-w-3xl bg-white rounded-xl shadow-xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]"
      >
        {/* Header Strip */}
        <div className="px-5 py-4 bg-brand text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-amber-400">
              <Navigation className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base">{employeeName} · Daily Route Plan</h3>
                {routeReport?.employee?.onDuty && (
                  <span className="text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                    On Duty
                  </span>
                )}
              </div>
              <p className="text-xs text-white/80 flex items-center gap-2 mt-0.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>Scheduled for {date}</span>
                {routeReport?.employee?.phone && (
                  <>
                    <span>·</span>
                    <Phone className="w-3.5 h-3.5" />
                    <span>{routeReport.employee.phone}</span>
                  </>
                )}
              </p>
            </div>
          </div>
          <Button
            aria-label="Close"
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {loading ? (
            <div className="py-20 text-center text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-emerald-700" />
              Loading verified route and vehicle telemetry…
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2">
              <p className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                Error loading route plan
              </p>
              <p>{error}</p>
              <Button
                type="button"
                onClick={fetchRoute}
                className="mt-2 px-3 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-900 font-bold"
              >
                Retry
              </Button>
            </div>
          ) : (
            <>
              {saveSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{saveSuccess}</span>
                </div>
              )}

              {/* Fleet & Vehicle Coordination Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <span>{routeReport?.vehicle?.registrationNumber || 'No vehicle assigned'}</span>
                      {routeReport?.vehicle?.name && (
                        <span className="text-[11px] text-slate-500 font-normal">
                          ({routeReport.vehicle.name})
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Type: <strong>{routeReport?.vehicle?.vehicleType || 'THREE_WHEELER'}</strong> · Max payload:{' '}
                      <strong>{routeReport?.vehicle?.capacityKg || 500} kg</strong>
                    </p>
                  </div>
                </div>

                {/* Capacity utilization gauge */}
                <div className="sm:text-right min-w-[160px]">
                  <div className="text-[11px] text-slate-500">Planned Payload Weight</div>
                  <div className="text-sm font-bold text-slate-900">
                    {routeReport?.summary.totalEstimatedWeightKg || 0} / {routeReport?.summary.vehicleCapacityKg || 500} kg
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full mt-1 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        (routeReport?.summary.capacityUtilizationPercent || 0) > 90
                          ? 'bg-rose-500'
                          : 'bg-emerald-600'
                      }`}
                      style={{ width: `${Math.min(100, routeReport?.summary.capacityUtilizationPercent || 0)}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {routeReport?.summary.capacityUtilizationPercent || 0}% capacity utilized
                  </div>
                </div>
              </div>

              {/* Route Summary Statistics Strip */}
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Total Stops</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {routeReport?.summary.totalStops || 0}
                  </div>
                </div>
                <div className="rounded-lg bg-blue-50 border border-blue-200 p-2 text-blue-900">
                  <div className="text-[10px] uppercase font-bold text-blue-600">Pending</div>
                  <div className="text-base font-bold mt-0.5">
                    {routeReport?.summary.pendingStops || 0}
                  </div>
                </div>
                <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-2 text-indigo-900">
                  <div className="text-[10px] uppercase font-bold text-indigo-600">In Progress</div>
                  <div className="text-base font-bold mt-0.5">
                    {routeReport?.summary.inProgressStops || 0}
                  </div>
                </div>
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-emerald-900">
                  <div className="text-[10px] uppercase font-bold text-emerald-600">Completed</div>
                  <div className="text-base font-bold mt-0.5">
                    {routeReport?.summary.completedStops || 0}
                  </div>
                </div>
              </div>

              {/* Time Slot Conflict Alert */}
              {routeReport?.conflicts && routeReport.conflicts.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-bold">Schedule Overlap Notice</strong>
                    <span>
                      {routeReport.conflicts.join(', ')}. Review stop sequence and verify employee has adequate travel time.
                    </span>
                  </div>
                </div>
              )}

              {/* Stops Sequence List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500 px-1">
                  <span>Planned Scheduled Sequence</span>
                  <span>Drag or use arrows to reorder stops</span>
                </div>

                {stops.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
                    No pickups assigned to this employee on this date.
                  </div>
                ) : (
                  stops.map((stop, index) => {
                    const isTerminal = ['COMPLETED', 'CANCELLED', 'FAILED'].includes(stop.status);
                    return (
                      <div
                        key={stop.pickupId}
                        className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                          stop.status === 'COMPLETED'
                            ? 'bg-emerald-50/40 border-emerald-200'
                            : stop.status === 'ON_THE_WAY'
                            ? 'bg-indigo-50/40 border-indigo-200 ring-1 ring-indigo-200'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {/* Sequence Badge */}
                          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0 font-mono">
                            #{stop.stopNumber}
                          </div>

                          {/* Pickup Info */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-slate-900">{stop.pickupCode}</span>
                              <span className="font-bold text-slate-700">{stop.customerName}</span>
                              <span className="text-[10px] font-mono text-slate-400">{stop.customerPhone}</span>
                              <StatusBadge status={stop.status} className="text-[10px] font-bold uppercase px-1.5 py-0.5" />
                            </div>

                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span>{stop.timeSlot}</span>
                              <span>·</span>
                              <span className="font-semibold text-slate-700">{stop.estimatedWeightLabel}</span>
                            </div>

                            <div className="text-[11px] text-slate-600 flex items-start gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                              <span className="line-clamp-1">{stop.address}</span>
                            </div>
                          </div>
                        </div>

                        {/* Actions Strip */}
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center border-t sm:border-t-0 pt-2 sm:pt-0">
                          {/* Google Maps External Directions */}
                          <a
                            href={stop.directionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-bold text-[11px] cursor-pointer"
                            title="Open directions in Google Maps"
                          >
                            <Navigation className="w-3 h-3 text-emerald-700" />
                            <span>Navigate</span>
                            <ExternalLink className="w-2.5 h-2.5 text-slate-400" />
                          </a>

                          {/* Reordering Controls */}
                          {!isTerminal && (
                            <div className="flex items-center gap-0.5 border border-slate-200 rounded-lg bg-white p-0.5">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveStop(index, 'UP')}
                                className="p-1 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Move stop up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === stops.length - 1}
                                onClick={() => moveStop(index, 'DOWN')}
                                className="p-1 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Move stop down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <p className="text-[11px] text-slate-500">
            Directions open in Google Maps using verified GPS pins with road routing.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-700 font-bold text-xs hover:bg-slate-200 cursor-pointer"
            >
              Close
            </Button>
            {stops.length > 1 && (
              <Button
                type="button"
                disabled={savingSequence || loading}
                onClick={handleSaveSequence}
                className="px-5 py-2 rounded-xl bg-brand text-white font-bold text-xs hover:bg-[var(--brand-hover)] disabled:bg-slate-200 cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
              >
                {savingSequence ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Save Sequence
              </Button>
            )}
          </div>
        </div>
      </DialogSurface>
    </div>
  );
};
