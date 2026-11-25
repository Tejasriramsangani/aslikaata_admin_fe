/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Filter,
  Layers,
  List,
  Loader2,
  MapPin,
  Navigation,
  Package,
  RefreshCw,
  Search,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react';
import { Button, DialogSurface, StatusBadge } from '../ui';
import { adminApiClient } from '../../lib/api-client';
import { useAdminNav } from '../../context/AdminNavContext';
import type { EmployeeAvailabilityReport } from '../workforce/EmployeeAvailabilityPanel';
import { directionsUrl, mapSearchUrl } from '../../lib/maps';
import { assignmentDisabledReason, availabilityMatchesPickup, type DispatchCapabilityState } from '../../lib/dispatch-assignment';
import { DispatchMapView } from './DispatchMapView';
import { EmployeeRoutePlanningModal } from './EmployeeRoutePlanningModal';
import { PickupActivityTimelineModal } from '../pickups/PickupActivityTimelineModal';
import { OperationalExceptionsPanel } from './OperationalExceptionsPanel';

interface PendingOrder {
  id: string;
  pickupCode: string;
  status: string;
  customerName: string;
  phone: string;
  address: string;
  pincode: string;
  scheduledDate: string;
  preferredSlot: string;
  timeSlotId: string;
  weightLabel: string;
  categories: string[];
  remarks: string;
  tools: string[];
  assignment?: {
    employeeProfileId?: string;
    employeeName?: string;
    employeeCode?: string;
    vehicleType?: string;
    vehicleNumber?: string;
    assignedAt?: string;
  } | null;
  latitude?: number;
  longitude?: number;
  directionsUrl?: string;
  mapUrl?: string;
  isOverdue?: boolean;
}

interface DriverCard {
  id: string;
  name: string;
  code: string;
  phone: string;
  loggedIn: boolean;
  onDuty: boolean;
  jobsByDate: Record<string, number>;
  dailyLimit: number;
  jobsThatDay: number;
  available: boolean;
}

interface VehicleOption {
  id: string;
  name: string;
  registrationNumber: string;
  vehicleType: string;
}

interface TimeSlotOption {
  id: string;
  label: string;
}

interface DailySummary {
  date: string;
  today: string;
  totalScheduled: number;
  unassigned: number;
  assigned: number;
  inProgress: number;
  completed: number;
  cancelled: number;
  overdue: number;
  availableEmployees: number;
  onDutyEmployees: number;
  dailyLimit: number;
}

interface EmployeeWorkloadItem {
  id: string;
  code: string;
  name: string;
  phone: string;
  loggedIn: boolean;
  onDuty: boolean;
  documentsValid: boolean;
  eligible: boolean;
  dailyLimit: number;
  assignedCount: number;
  remainingCapacity: number;
  utilizationPercent: number;
  slotDistribution: Record<string, number>;
  slotConflicts: string[];
  activePickupCodes: string[];
}

interface FleetVehicleItem {
  id: string;
  name: string;
  registrationNumber: string;
  vehicleType: string;
  capacityKg: number;
  maxStops: number;
  assignedStops: number;
  totalEstimatedKg: number;
  utilizationPercent: number;
  status: string;
  assignedEmployeeName: string | null;
}

type QueueTab = 'unassigned' | 'assigned' | 'in_progress' | 'completed' | 'cancelled' | 'all';
type ViewMode = 'list' | 'map' | 'fleet' | 'exceptions';

function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function tomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function shiftDate(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2] + days);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function mapOrder(u: any): PendingOrder {
  const weight = u.estimatedWeightSnapshot;
  const weightLabel =
    weight?.displayLabel ||
    weight?.name ||
    (weight?.minGrams != null
      ? `${(weight.minGrams || 0) / 1000}–${(weight.maxGrams || 0) / 1000} kg`
      : '—');
  const today = todayIso();
  const isOverdue =
    u.isOverdue ??
    (Boolean(u.scheduledDate && u.scheduledDate < today) &&
      !['COMPLETED', 'CANCELLED', 'FAILED'].includes(u.status));

  const coords =
    u.addressSnapshot?.location?.coordinates ||
    (u.coordinates ? [u.coordinates.lng, u.coordinates.lat] : undefined);
  const longitude =
    Array.isArray(coords) && typeof coords[0] === 'number' && Number.isFinite(coords[0])
      ? coords[0]
      : undefined;
  const latitude =
    Array.isArray(coords) && typeof coords[1] === 'number' && Number.isFinite(coords[1])
      ? coords[1]
      : undefined;

  const addressText =
    [u.addressSnapshot?.houseNumber, u.addressSnapshot?.line1, u.addressSnapshot?.line2, u.addressSnapshot?.city]
      .filter(Boolean)
      .join(', ') + (u.addressSnapshot?.landmark ? ` (near ${u.addressSnapshot.landmark})` : '') || '—';

  return {
    id: String(u._id || u.id),
    pickupCode: u.pickupCode || '—',
    status: u.status || 'REQUESTED',
    customerName: u.customerName || u.addressSnapshot?.name || 'Customer',
    phone: u.customerPhone || u.mobile || '—',
    address: addressText,
    pincode: u.addressSnapshot?.pincode || '—',
    scheduledDate: u.scheduledDate || '—',
    preferredSlot: u.timeSlotSnapshot?.displayLabel || '—',
    timeSlotId: String(u.timeSlotId || ''),
    weightLabel,
    categories: Array.isArray(u.categories)
      ? u.categories.map((c: any) => (typeof c === 'string' ? c : c?.name || '—'))
      : [],
    remarks: u.preparation?.remarks || '',
    tools: u.preparation?.tools || [],
    assignment: u.assignment
      ? {
          employeeProfileId: u.assignment.employeeProfileId ? String(u.assignment.employeeProfileId) : undefined,
          employeeName: u.assignment.employeeName || undefined,
          employeeCode: u.assignment.employeeCode || undefined,
          vehicleType: u.assignment.vehicleType || undefined,
          vehicleNumber: u.assignment.vehicleNumber || undefined,
          assignedAt: u.assignment.assignedAt ? String(u.assignment.assignedAt) : undefined,
        }
      : null,
    latitude,
    longitude,
    directionsUrl: u.directionsUrl || directionsUrl({ latitude, longitude, address: addressText }),
    mapUrl: u.mapUrl || mapSearchUrl({ latitude, longitude, address: addressText }),
    isOverdue,
  };
}

export const DispatchPickupScreen: React.FC<{ embedded?: boolean; onMutation?: () => void }> = ({ embedded = false, onMutation }) => {
  const { setUnassignedBulkCount } = useAdminNav();

  // Primary Filters & Dates
  const [selectedDate, setSelectedDate] = useState<string>(todayIso());
  useEffect(() => { let active = true; const date = new URLSearchParams(window.location.search).get('date'); if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) void Promise.resolve().then(() => { if (active) setSelectedDate(date); }); return () => { active = false; }; }, []);
  const [viewMode, setViewMode] = useState<ViewMode>(embedded ? 'map' : 'list');
  const [activeTab, setActiveTab] = useState<QueueTab>('unassigned');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEmployeeId, setFilterEmployeeId] = useState<string | null>(null);
  const [groupBySlot, setGroupBySlot] = useState(false);
  const [workloadExpanded, setWorkloadExpanded] = useState(true);

  // Data Stores
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [workload, setWorkload] = useState<EmployeeWorkloadItem[]>([]);
  const [fleetVehicles, setFleetVehicles] = useState<FleetVehicleItem[]>([]);
  const [allDailyOrders, setAllDailyOrders] = useState<PendingOrder[]>([]);
  const [orders, setOrders] = useState<PendingOrder[]>([]); // Unassigned queue
  const [assignedOrders, setAssignedOrders] = useState<PendingOrder[]>([]); // Assigned queue
  const [rawDrivers, setDrivers] = useState<DriverCard[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [slots, setSlots] = useState<TimeSlotOption[]>([]);

  // Route Planning Modal Target
  const [routeModalEmployee, setRouteModalEmployee] = useState<{ id: string; name: string } | null>(null);

  // Activity Timeline Modal & Exceptions Count
  const [timelinePickupId, setTimelinePickupId] = useState<string | null>(null);
  const [exceptionsCount, setExceptionsCount] = useState<number | null>(null);

  // UI / State Controls
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [assignmentCapability, setAssignmentCapability] = useState<DispatchCapabilityState>('loading');
  const [capabilityError, setCapabilityError] = useState('');
  const [assignmentError, setAssignmentError] = useState('');
  const assignmentInFlight = useRef(false);
  const [reassignmentEnabled, setReassignmentEnabled] = useState(false);
  const [reassignReason, setReassignReason] = useState('');
  const [driverAvailability, setDriverAvailability] = useState<EmployeeAvailabilityReport | null>(null);
  const [driverAvailabilityError, setDriverAvailabilityError] = useState('');
  const availabilityRequest = useRef(0);

  // Selection
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');

  // Reschedule Modal
  const [rescheduleOrder, setRescheduleOrder] = useState<PendingOrder | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(tomorrowIso());
  const [rescheduleSlotId, setRescheduleSlotId] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('No pickup employee available for this slot');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setAssignmentCapability('loading');
    setCapabilityError('');
    setDriverAvailability(null);
    setDriverAvailabilityError('');
    setAssignmentError('');
    try {
      const dateParam = encodeURIComponent(selectedDate);
      const [
        summaryRes,
        workloadRes,
        dailyPickupsRes,
        fleetRes,
        empRes,
        vehRes,
        slotRes,
        capabilities,
      ] = await Promise.all([
        adminApiClient.get<DailySummary>(`/admin/dispatch/daily-summary?date=${dateParam}`),
        adminApiClient.get<{ date: string; dailyLimit: number; items: EmployeeWorkloadItem[] }>(
          `/admin/dispatch/workload?date=${dateParam}`,
        ),
        adminApiClient.get<any[]>(`/admin/dispatch/daily-pickups?date=${dateParam}&includeOverdue=true`),
        adminApiClient.get<{ date: string; vehicles: FleetVehicleItem[] }>(
          `/admin/dispatch/fleet?date=${dateParam}`,
        ),
        adminApiClient.get('/admin/employees?status=APPROVED'),
        adminApiClient.get('/admin/vehicles'),
        adminApiClient.get('/catalog/slots'),
        adminApiClient.get<{ assignment: boolean; reassignment: boolean; unassignment: boolean }>(
          '/admin/dispatch/capabilities',
        ),
      ]);

      if (summaryRes.success && summaryRes.data) {
        setSummary(summaryRes.data);
      }
      if (workloadRes.success && workloadRes.data?.items) {
        setWorkload(workloadRes.data.items);
      }
      if (fleetRes.success && fleetRes.data?.vehicles) {
        setFleetVehicles(fleetRes.data.vehicles);
      }
      void adminApiClient
        .get<{ counts?: { totalExceptions?: number } }>(`/admin/pickups/exceptions?date=${dateParam}&limit=1`)
        .then((res) => {
          if (res.success && res.data?.counts?.totalExceptions !== undefined) {
            setExceptionsCount(res.data.counts.totalExceptions);
          }
        });
      if (capabilities.success && typeof capabilities.data?.assignment === 'boolean') {
        setAssignmentCapability(capabilities.data.assignment ? 'allowed' : 'restricted');
      } else {
        setAssignmentCapability('error');
        setCapabilityError(typeof capabilities.error === 'string' ? capabilities.error : 'Refresh dispatch and try again.');
      }
      setReassignmentEnabled(Boolean(capabilities.success && capabilities.data?.reassignment));

      const mappedDaily =
        dailyPickupsRes.success && Array.isArray(dailyPickupsRes.data)
          ? dailyPickupsRes.data.map(mapOrder)
          : [];
      setAllDailyOrders(mappedDaily);

      // Separate into unassigned and assigned queues
      const unassignedList = mappedDaily.filter(
        (o) => ['REQUESTED', 'SCHEDULED'].includes(o.status) && !o.assignment?.employeeProfileId,
      );
      setOrders(unassignedList);
      setUnassignedBulkCount(unassignedList.length);

      const assignedList = mappedDaily.filter(
        (o) => o.status === 'ASSIGNED' && Boolean(o.assignment?.employeeProfileId),
      );
      setAssignedOrders(assignedList);

      if (empRes.success && Array.isArray(empRes.data)) {
        setDrivers(
          empRes.data.map((e: any) => {
            const loggedIn = Boolean(e.isLoggedIn);
            return {
              id: String(e._id || e.id),
              name: e.fullName || e.name || '—',
              code: e.employeeCode || '—',
              phone: e.mobile || '',
              loggedIn,
              onDuty: Boolean(e.onDuty),
              jobsByDate: (e.jobsByDate && typeof e.jobsByDate === 'object' ? e.jobsByDate : {}) as Record<string, number>,
              dailyLimit: Number(e.dailyLimit) > 0 ? Number(e.dailyLimit) : 3,
              jobsThatDay: 0,
              available: loggedIn,
            };
          }),
        );
      } else {
        setDrivers([]);
      }

      if (vehRes.success && Array.isArray(vehRes.data)) {
        const list = vehRes.data.map((v: any) => ({
          id: String(v._id || v.id),
          name: v.name || v.vehicleType || 'Vehicle',
          registrationNumber: v.registrationNumber || '—',
          vehicleType: v.vehicleType || 'THREE_WHEELER',
        }));
        setVehicles(list);
        setSelectedVehicleId((prev) => prev || list[0]?.id || '');
      }

      if (slotRes.success && Array.isArray(slotRes.data)) {
        const list = slotRes.data.map((s: any) => ({
          id: String(s._id || s.id),
          label: s.displayLabel || `${s.startTime} – ${s.endTime}`,
        }));
        setSlots(list);
        setRescheduleSlotId((prev) => prev || list[0]?.id || '');
      }
    } catch {
      setAssignmentCapability('error');
      setCapabilityError('Dispatch data could not be loaded. Refresh dispatch and try again.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, setUnassignedBulkCount]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Deep-link query parameters
  const initialParamsHandled = useRef(false);
  useEffect(() => {
    if (initialParamsHandled.current || loading) return;
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const pickupParam = params.get('pickup');

      if (tabParam === 'assigned') {
        setActiveTab('assigned');
      }

      if (pickupParam) {
        const match = allDailyOrders.find((o) => o.pickupCode === pickupParam || o.id === pickupParam);
        if (match) {
          if (match.status === 'ASSIGNED') {
            setActiveTab('assigned');
          } else if (['REQUESTED', 'SCHEDULED'].includes(match.status)) {
            setActiveTab('unassigned');
          } else {
            setActiveTab('all');
          }
          setSelectedOrderId(match.id);
          initialParamsHandled.current = true;
          return;
        }
      }
      if (tabParam) {
        initialParamsHandled.current = true;
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loading, allDailyOrders]);

  const handleTabChange = (tab: QueueTab) => {
    setActiveTab(tab);
    setSelectedOrderId(null);
    setSelectedDriverId(null);
    setDriverAvailability(null);
    setDriverAvailabilityError('');
    setReassignReason('');
  };

  // Filter orders by active queue tab
  const queueOrders = useMemo(() => {
    switch (activeTab) {
      case 'unassigned':
        return orders;
      case 'assigned':
        return assignedOrders;
      case 'in_progress':
        return allDailyOrders.filter((o) =>
          [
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
          ].includes(o.status),
        );
      case 'completed':
        return allDailyOrders.filter((o) => o.status === 'COMPLETED');
      case 'cancelled':
        return allDailyOrders.filter((o) => ['CANCELLED', 'FAILED'].includes(o.status));
      case 'all':
      default:
        return allDailyOrders;
    }
  }, [activeTab, orders, assignedOrders, allDailyOrders]);

  // Apply search query and employee filter
  const displayedOrders = useMemo(() => {
    let result = queueOrders;
    if (filterEmployeeId) {
      result = result.filter((o) => o.assignment?.employeeProfileId === filterEmployeeId);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter(
        (o) =>
          o.pickupCode.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q) ||
          o.address.toLowerCase().includes(q) ||
          (o.assignment?.employeeName && o.assignment.employeeName.toLowerCase().includes(q)) ||
          (o.assignment?.employeeCode && o.assignment.employeeCode.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [queueOrders, filterEmployeeId, searchQuery]);

  // Time-slot grouping structure
  const slotGroups = useMemo(() => {
    if (!groupBySlot) return [];
    const groupsMap = new Map<string, { id: string; label: string; orders: PendingOrder[] }>();

    for (const s of slots) {
      groupsMap.set(s.id, { id: s.id, label: s.label, orders: [] });
    }
    const otherKey = '__other__';
    groupsMap.set(otherKey, { id: otherKey, label: 'Flexible / Unspecified Time Slots', orders: [] });

    for (const o of displayedOrders) {
      if (o.timeSlotId && groupsMap.has(o.timeSlotId)) {
        groupsMap.get(o.timeSlotId)!.orders.push(o);
      } else {
        const matchSlot = slots.find((s) => s.label === o.preferredSlot);
        if (matchSlot && groupsMap.has(matchSlot.id)) {
          groupsMap.get(matchSlot.id)!.orders.push(o);
        } else {
          groupsMap.get(otherKey)!.orders.push(o);
        }
      }
    }

    return Array.from(groupsMap.values()).filter((g) => g.orders.length > 0);
  }, [groupBySlot, slots, displayedOrders]);

  const selectedOrder = useMemo(
    () => allDailyOrders.find((o) => o.id === selectedOrderId) || null,
    [allDailyOrders, selectedOrderId],
  );

  const selectOrder = (order: PendingOrder) => {
    setAssignmentError('');
    setSelectedOrderId(order.id);
    setSelectedDriverId(null);
    setDriverAvailability(null);
    setDriverAvailabilityError('');
    if (order.assignment?.vehicleNumber && vehicles.length > 0) {
      const match = vehicles.find((v) => v.registrationNumber === order.assignment?.vehicleNumber);
      if (match) setSelectedVehicleId(match.id);
    }
  };

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) || null,
    [vehicles, selectedVehicleId],
  );

  // If viewing an assigned pickup, exclude currently assigned employee from candidate replacement list
  const filteredRawDrivers = useMemo(() => {
    if (selectedOrder?.assignment?.employeeProfileId) {
      return rawDrivers.filter((d) => d.id !== selectedOrder.assignment?.employeeProfileId);
    }
    return rawDrivers;
  }, [rawDrivers, selectedOrder]);

  const viewDate = selectedOrder?.scheduledDate || selectedDate;
  const drivers = useMemo(
    () =>
      filteredRawDrivers.map((d) => {
        const jobsThatDay = viewDate ? Number(d.jobsByDate[viewDate] || 0) : 0;
        return { ...d, jobsThatDay, available: d.loggedIn && d.onDuty && jobsThatDay < d.dailyLimit };
      }),
    [filteredRawDrivers, viewDate],
  );
  const availableDrivers = drivers.filter((d) => d.available);
  const busyDrivers = drivers.filter((d) => d.loggedIn && d.onDuty && !d.available);
  const offDutyDrivers = drivers.filter((d) => d.loggedIn && !d.onDuty);
  const offlineDrivers = drivers.filter((d) => !d.loggedIn);

  const selectedDriver = useMemo(
    () => drivers.find((d) => d.id === selectedDriverId && d.available) || null,
    [drivers, selectedDriverId],
  );

  useEffect(() => {
    if (!selectedDriverId || !viewDate || loading) return;
    const request = ++availabilityRequest.current;
    let active = true;
    const excludeParam = selectedOrder?.id ? `&excludePickupId=${encodeURIComponent(selectedOrder.id)}` : '';
    void adminApiClient
      .get<EmployeeAvailabilityReport>(
        `/admin/employees/${encodeURIComponent(selectedDriverId)}/availability?date=${encodeURIComponent(viewDate)}${excludeParam}`,
      )
      .then((result) => {
        if (!active || request !== availabilityRequest.current) return;
        if (result.success && result.data) {
          setDriverAvailability(result.data);
          setDriverAvailabilityError('');
        } else {
          setDriverAvailability(null);
          setDriverAvailabilityError(result.error || 'Verified employee availability is unavailable.');
        }
      }).catch(() => {
        if (active && request === availabilityRequest.current) {
          setDriverAvailability(null);
          setDriverAvailabilityError('Availability request failed. Refresh dispatch and try again.');
        }
      });
    return () => {
      active = false;
    };
  }, [selectedDriverId, viewDate, selectedOrder?.id, loading]);

  const availabilityMatchesSelection =
    availabilityMatchesPickup(driverAvailability, selectedDriverId, viewDate, selectedOrder?.id);
  const selectedSlotAvailability =
    availabilityMatchesSelection && selectedOrder && driverAvailability
      ? driverAvailability.slots.find((slot) => slot.id === selectedOrder.timeSlotId)
      : undefined;

  const assignmentReason = assignmentDisabledReason({
    capability: assignmentCapability, capabilityError, busy,
    pickup: selectedOrder, employeeId: selectedDriverId, employeeEligible: Boolean(selectedDriver),
    vehicleSelected: Boolean(selectedVehicle), availabilityMatches: availabilityMatchesSelection,
    availabilityError: driverAvailabilityError, slot: selectedSlotAvailability,
  });

  const handleAssign = async () => {
    if (assignmentInFlight.current) return;
    if (assignmentReason || !selectedOrder || !selectedDriver || !selectedVehicle) {
      showToast(assignmentReason || 'Complete the assignment selections.');
      return;
    }
    assignmentInFlight.current = true;
    setAssignmentError('');
    setBusy(true);
    try {
      const res = await adminApiClient.post(`/admin/pickups/${selectedOrder.id}/assign`, {
        employeeProfileId: selectedDriver.id,
        vehicleType: selectedVehicle.vehicleType,
        vehicleNumber: selectedVehicle.registrationNumber,
      });
      if (res.success) {
        showToast(`Assigned ${selectedOrder.pickupCode} → ${selectedDriver.name}.`);
        setSelectedOrderId(null);
        setSelectedDriverId(null);
        await load();
        onMutation?.();
      } else {
        const message = typeof res.error === 'string' ? res.error : 'Assignment failed. Please retry or refresh dispatch.';
        setAssignmentError(message);
        showToast(message);
      }
    } catch (e: any) {
      const message = e?.message || 'Assignment failed. Please retry or refresh dispatch.';
      setAssignmentError(message);
      showToast(message);
    } finally {
      assignmentInFlight.current = false;
      setBusy(false);
    }
  };

  const handleReassign = async () => {
    if (!reassignmentEnabled) {
      showToast('Reassignment is unavailable pending capability verification.');
      return;
    }
    if (!selectedOrder) {
      showToast('Select an assigned pickup on the left.');
      return;
    }
    if (!selectedDriver) {
      showToast('Select an eligible replacement employee on the right.');
      return;
    }
    if (!selectedVehicle) {
      showToast('Pick a vehicle below, then confirm reassignment.');
      return;
    }
    const reasonText = reassignReason.trim();
    if (!reasonText) {
      showToast('Reassignment reason is required.');
      return;
    }
    if (reasonText.length > 300) {
      showToast('Reassignment reason cannot exceed 300 characters.');
      return;
    }
    if (!selectedSlotAvailability?.isAvailable) {
      showToast(driverAvailabilityError || 'The replacement employee is not available for this pickup slot.');
      return;
    }

    setBusy(true);
    try {
      const res = await adminApiClient.post(`/admin/pickups/${selectedOrder.id}/reassign`, {
        employeeProfileId: selectedDriver.id,
        vehicleType: selectedVehicle.vehicleType,
        vehicleNumber: selectedVehicle.registrationNumber,
        reason: reasonText,
      });
      if (res.success) {
        showToast(
          `Reassigned ${selectedOrder.pickupCode} from ${selectedOrder.assignment?.employeeName || 'previous employee'} → ${selectedDriver.name}.`,
        );
        setSelectedOrderId(null);
        setSelectedDriverId(null);
        setReassignReason('');
        await load();
        onMutation?.();
      } else {
        showToast(typeof res.error === 'string' ? res.error : 'Reassignment failed.');
      }
    } catch (e: any) {
      showToast(e?.message || 'Reassignment failed.');
    } finally {
      setBusy(false);
    }
  };

  const openReschedule = (order: PendingOrder) => {
    setRescheduleOrder(order);
    setRescheduleDate(order.scheduledDate !== '—' ? order.scheduledDate : tomorrowIso());
    setRescheduleSlotId(slots[0]?.id || '');
    setRescheduleReason('No pickup employee available for this slot');
  };

  const handleReschedule = async () => {
    if (!rescheduleOrder) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rescheduleDate)) {
      showToast('Choose a valid date.');
      return;
    }
    setBusy(true);
    try {
      const res = await adminApiClient.patch(`/admin/pickups/${rescheduleOrder.id}/reschedule`, {
        scheduledDate: rescheduleDate,
        timeSlotId: rescheduleSlotId || undefined,
        reason: rescheduleReason || 'Rescheduled by admin',
      });
      if (res.success) {
        showToast(`Rescheduled ${rescheduleOrder.pickupCode} to ${rescheduleDate}.`);
        setRescheduleOrder(null);
        if (selectedOrderId === rescheduleOrder.id) setSelectedOrderId(null);
        await load();
        onMutation?.();
      } else {
        showToast(typeof res.error === 'string' ? res.error : 'Reschedule failed.');
      }
    } catch (e: any) {
      showToast(e?.message || 'Reschedule failed.');
    } finally {
      setBusy(false);
    }
  };

  // Helper renderer for a single pickup order card
  const renderOrderCard = (order: PendingOrder) => {
    const selected = selectedOrderId === order.id;
    return (
      <div
        key={order.id}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onClick={() => selectOrder(order)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectOrder(order);
          }
        }}
        className={`w-full text-left rounded-md border-2 p-3.5 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
          selected
            ? 'border-brand bg-soft-green ring-1 ring-brand/30'
            : 'border-slate-200 bg-white hover:border-slate-300'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-emerald-800">{order.pickupCode}</span>
              {order.isOverdue && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 uppercase tracking-tight">
                  Overdue
                </span>
              )}
            </div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">{order.customerName}</div>
          </div>
          <div className="flex items-center gap-1.5">
            <StatusBadge status={order.status} className="text-[10px] font-bold uppercase px-2 py-0.5" />
            {selected && (
              <span className="text-[10px] font-bold uppercase bg-brand text-white px-2 py-0.5 rounded-full">
                Selected
              </span>
            )}
          </div>
        </div>

        <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <CalendarClock className="w-3.5 h-3.5 text-emerald-700" />
          <span>{order.scheduledDate}</span>
          <span className="text-slate-400">·</span>
          <span>{order.preferredSlot}</span>
        </div>

        <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-slate-500">
          <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span className="line-clamp-2">
            {order.address} · PIN {order.pincode}
          </span>
        </div>

        <div className="mt-1.5 text-[11px] text-slate-600 font-semibold flex items-center justify-between">
          <span>
            {order.weightLabel}
            {(order.tools.length > 0 || order.remarks) && <span className="block mt-2 text-xs font-normal whitespace-pre-wrap"><strong>Pickup requirements: </strong>{order.tools.join(', ') || 'None'}{order.remarks && <span className="block">Remarks: {order.remarks}</span>}</span>}
            {order.categories.length > 0 ? ` · ${order.categories.slice(0, 3).join(', ')}` : ''}
          </span>
          <span className="text-slate-400 font-mono text-[10px]">{order.phone}</span>
        </div>

        {/* Assigned Driver Details */}
        {order.assignment && (
          <div className="mt-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200/60 p-2 text-xs flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <div>
                <span className="font-bold text-slate-800">
                  {order.assignment.employeeName || 'Assigned'}
                </span>
                {order.assignment.employeeCode && (
                  <span className="text-slate-500 ml-1 font-mono text-[10px]">
                    ({order.assignment.employeeCode})
                  </span>
                )}
              </div>
            </div>
            {order.assignment.vehicleNumber && (
              <span className="text-[10px] font-mono font-medium text-slate-600 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                {order.assignment.vehicleNumber}
              </span>
            )}
          </div>
        )}

        {/* Card Action Strip */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-2">
            {['REQUESTED', 'SCHEDULED', 'ASSIGNED'].includes(order.status) && (
              <Button
                type="button"
                onClick={() => openReschedule(order)}
                className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
              >
                Reschedule
              </Button>
            )}
            <a
              href={order.directionsUrl || directionsUrl({ latitude: order.latitude, longitude: order.longitude, address: order.address })}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-bold hover:bg-slate-50 inline-flex items-center gap-1"
              title="Open directions in Google Maps"
            >
              <Navigation className="w-3 h-3 text-emerald-700" />
              <span>Directions ↗</span>
            </a>
            <button
              type="button"
              onClick={() => setTimelinePickupId(order.id)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-bold hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer shadow-xs"
              title="View Complete Activity Timeline & Audit Log"
            >
              <Clock className="w-3 h-3 text-emerald-700" />
              <span>Timeline ↗</span>
            </button>
          </div>
          <Link
            href={`/pickups?pickup=${encodeURIComponent(order.pickupCode)}`}
            className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-900 hover:underline inline-flex items-center gap-1"
          >
            Pickup details →
          </Link>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 max-w-7xl pb-24">
      {toast && (
        <div className="fixed top-4 right-4 z-[70] max-w-sm px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-sm">
          {toast}
        </div>
      )}

      {/* Screen Header, Operational Date Picker & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          {embedded ? <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-emerald-700" />
            Routes, Fleet & Dispatch
          </h2> : <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-emerald-700" />
            Dispatch Board, Routes & Fleet Coordination
          </h1>}
          <p className="text-xs text-slate-500 mt-1">
            Monitor daily queues, plan employee routes, and coordinate fleet vehicles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* View Mode Toggle: List / Map / Fleet */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                viewMode === 'list'
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List Board</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                viewMode === 'map'
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Map View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('fleet')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                viewMode === 'fleet'
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Fleet Coordination</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('exceptions')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                viewMode === 'exceptions'
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
              <span>Exceptions & History</span>
              {exceptionsCount !== null && exceptionsCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white font-mono">
                  {exceptionsCount}
                </span>
              )}
            </button>
          </div>

          {/* Date Selector Strip */}
          <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                aria-label="Previous Day"
                onClick={() => setSelectedDate(shiftDate(selectedDate, -1))}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </Button>
              <div className="relative flex items-center">
                <Calendar className="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="pl-8 pr-2.5 py-1 text-xs font-bold text-slate-900 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-brand"
                />
              </div>
              <Button
                type="button"
                aria-label="Next Day"
                onClick={() => setSelectedDate(shiftDate(selectedDate, 1))}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>

            <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
              <Button
                type="button"
                onClick={() => setSelectedDate(todayIso())}
                className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer ${
                  selectedDate === todayIso()
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Today
              </Button>
              <Button
                type="button"
                onClick={() => setSelectedDate(tomorrowIso())}
                className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer ${
                  selectedDate === tomorrowIso()
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Tomorrow
              </Button>
              <Button
                type="button"
                onClick={load}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer ml-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-700' : ''}`} />
                Refresh
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Operational KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wide">Total Pickups</span>
            <CalendarClock className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <div className="num text-xl font-bold text-slate-900 mt-1">
            {summary?.totalScheduled ?? allDailyOrders.length}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Scheduled for date</div>
        </div>

        <div
          className={`rounded-xl border p-3 shadow-xs bg-white ${
            (summary?.unassigned ?? orders.length) > 0 ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wide">Unassigned</span>
            <Package className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="num text-xl font-bold text-amber-700 mt-1">
            {summary?.unassigned ?? orders.length}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Awaiting employee</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wide">Assigned</span>
            <Users className="w-3.5 h-3.5 text-blue-500" />
          </div>
          <div className="num text-xl font-bold text-blue-800 mt-1">
            {summary?.assigned ?? assignedOrders.length}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Ready for collection</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wide">In Progress</span>
            <Truck className="w-3.5 h-3.5 text-indigo-500" />
          </div>
          <div className="num text-xl font-bold text-indigo-800 mt-1">
            {summary?.inProgress ?? 0}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">En route / measuring</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wide">Completed</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="num text-xl font-bold text-emerald-800 mt-1">
            {summary?.completed ?? 0}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Collected & settled</div>
        </div>

        <div
          className={`rounded-xl border p-3 shadow-xs bg-white ${
            (summary?.overdue ?? 0) > 0 ? 'border-rose-300 ring-1 ring-rose-200 bg-rose-50/20' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wide">Overdue</span>
            <AlertCircle className={`w-3.5 h-3.5 ${(summary?.overdue ?? 0) > 0 ? 'text-rose-600' : 'text-slate-400'}`} />
          </div>
          <div className={`num text-xl font-bold mt-1 ${(summary?.overdue ?? 0) > 0 ? 'text-rose-700' : 'text-slate-800'}`}>
            {summary?.overdue ?? 0}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Past scheduled date</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wide">Workforce</span>
            <User className="w-3.5 h-3.5 text-emerald-700" />
          </div>
          <div className="num text-xl font-bold text-slate-900 mt-1">
            {summary?.availableEmployees ?? 0}
            <span className="text-xs font-normal text-slate-500 ml-1">/ {summary?.onDutyEmployees ?? 0}</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5 truncate">Free / On duty</div>
        </div>
      </div>

      {/* Employee Workload Management Section */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">Field Employee Workload, Capacity & Routes</h2>
            <span className="text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md">
              {workload.filter((w) => w.onDuty).length} on duty · {workload.filter((w) => w.eligible).length} available
            </span>
          </div>
          <Button
            type="button"
            onClick={() => setWorkloadExpanded(!workloadExpanded)}
            className="text-xs font-bold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
          >
            {workloadExpanded ? (
              <>
                <span>Collapse</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span>Expand</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </Button>
        </div>

        {workloadExpanded && (
          <div className="p-3">
            {loading ? (
              <div className="py-6 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                Calculating workload distribution…
              </div>
            ) : workload.length === 0 ? (
              <div className="py-6 text-center text-slate-400 text-xs">
                No approved employees found for this date.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {workload.map((emp) => {
                  const isFiltered = filterEmployeeId === emp.id;
                  const isFull = emp.remainingCapacity === 0;
                  const hasConflict = emp.slotConflicts.length > 0;
                  return (
                    <div
                      key={emp.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        isFiltered
                          ? 'border-brand bg-soft-green/60 ring-2 ring-brand/20'
                          : emp.onDuty
                          ? 'border-slate-200 bg-white hover:border-slate-300'
                          : 'border-slate-200 bg-slate-50/70 opacity-70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs text-slate-900 truncate">{emp.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">{emp.code}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              emp.onDuty
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {emp.onDuty ? 'On Duty' : 'Off Duty'}
                          </span>
                        </div>
                      </div>

                      {/* Workload Metric & Progress Bar */}
                      <div className="mt-2.5 space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 font-medium">Assigned</span>
                          <span className="font-bold text-slate-800">
                            {emp.assignedCount} / {emp.dailyLimit} ({emp.utilizationPercent}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full transition-all rounded-full ${
                              isFull
                                ? 'bg-rose-500'
                                : emp.utilizationPercent >= 70
                                ? 'bg-amber-500'
                                : 'bg-emerald-600'
                            }`}
                            style={{ width: `${Math.min(100, emp.utilizationPercent)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span>Remaining: {emp.remainingCapacity}</span>
                          <span
                            className={
                              emp.eligible ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                            }
                          >
                            {emp.eligible ? 'Eligible' : !emp.onDuty ? 'Off Duty' : !emp.documentsValid ? 'Doc Expired' : 'Limit Reached'}
                          </span>
                        </div>
                      </div>

                      {/* Slot Conflict Alert */}
                      {hasConflict && (
                        <div className="mt-2 text-[10px] text-rose-700 bg-rose-50 border border-rose-200 p-1.5 rounded flex items-center gap-1 font-semibold">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>Slot conflict: {emp.slotConflicts.length} slot(s) full</span>
                        </div>
                      )}

                      {/* Actions: Route Plan & Filter */}
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <button
                          type="button"
                          onClick={() => setFilterEmployeeId(isFiltered ? null : emp.id)}
                          className={`font-semibold hover:underline cursor-pointer ${
                            isFiltered ? 'text-emerald-800 font-bold' : 'text-slate-600'
                          }`}
                        >
                          {isFiltered ? 'Clear ✕' : `Pickups (${emp.assignedCount})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRouteModalEmployee({ id: emp.id, name: emp.name })}
                          className="font-bold text-emerald-800 hover:text-emerald-950 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Navigation className="w-3 h-3 text-emerald-700" />
                          <span>Route Plan ↗</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Main Content Area based on ViewMode (List vs Map vs Fleet) */}
      {viewMode === 'map' ? (
        <DispatchMapView
          orders={displayedOrders}
          selectedOrderId={selectedOrderId}
          onSelectOrder={(mapOrder) => {
            const matched = displayedOrders.find((o) => o.id === mapOrder.id);
            if (matched) {
              selectOrder(matched);
            } else {
              setSelectedOrderId(mapOrder.id);
            }
          }}
          onSwitchToList={() => setViewMode('list')}
          selectedDate={selectedDate}
          onViewTimeline={(id) => setTimelinePickupId(id)}
        />
      ) : viewMode === 'fleet' ? (
        // Fleet & Vehicle Coordination View
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Truck className="w-5 h-5 text-emerald-700" />
                Fleet & Vehicle Coordination
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Active vehicles, assigned daily stops, payload capacity utilization, and operational statuses.
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-slate-100 text-slate-800 px-3 py-1 rounded-lg">
              {fleetVehicles.filter((v) => v.status !== 'AVAILABLE').length} Active of {fleetVehicles.length} Vehicles
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {fleetVehicles.length === 0 ? (
              <div className="col-span-full py-12 text-center text-slate-400 text-xs">
                No vehicles configured in the fleet catalog.
              </div>
            ) : (
              fleetVehicles.map((vehicle) => (
                <div
                  key={vehicle.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">{vehicle.registrationNumber}</div>
                      <div className="text-xs text-slate-500">{vehicle.name} ({vehicle.vehicleType})</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-tight ${
                        vehicle.status === 'ACTIVE'
                          ? 'bg-blue-100 text-blue-800'
                          : vehicle.status === 'OVERLOADED'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {vehicle.status}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span>Assigned Driver:</span>
                      <span className="font-bold text-slate-900">
                        {vehicle.assignedEmployeeName || 'Unassigned'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Scheduled Stops:</span>
                      <span className="font-mono font-bold text-slate-900">{vehicle.assignedStops}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Payload Load:</span>
                      <span className="font-bold text-slate-900">
                        {vehicle.totalEstimatedKg} / {vehicle.capacityKg} kg
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden mt-1">
                      <div
                        className={`h-full rounded-full ${
                          vehicle.utilizationPercent > 100
                            ? 'bg-rose-500'
                            : vehicle.utilizationPercent > 70
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.min(100, vehicle.utilizationPercent)}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-right text-slate-400">
                      {vehicle.utilizationPercent}% capacity utilized
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : viewMode === 'exceptions' ? (
        // Operational Exceptions & Audit History View
        <OperationalExceptionsPanel
          selectedDate={selectedDate}
          onOpenTimeline={(id) => setTimelinePickupId(id)}
          onSelectOrderToAssign={(id) => {
            setViewMode('list');
            const found = allDailyOrders.find((o) => o.id === id);
            if (found) selectOrder(found);
            else setSelectedOrderId(id);
          }}
        />
      ) : (
        // List View Board (Default)
        <div className="space-y-3">
          {/* Search & Mode Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search by pickup ID, customer, address, or employee..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-brand"
              />
            </div>

            <div className="flex items-center gap-2">
              {filterEmployeeId && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                  Filtered by employee
                  <button
                    type="button"
                    onClick={() => setFilterEmployeeId(null)}
                    className="hover:text-emerald-950 cursor-pointer ml-1 font-normal"
                  >
                    ✕
                  </button>
                </span>
              )}
              <Button
                type="button"
                onClick={() => setGroupBySlot(!groupBySlot)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                  groupBySlot
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Group by Time Slot</span>
              </Button>
            </div>
          </div>

          {/* Status Queue Tabs */}
          <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => handleTabChange('unassigned')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors shrink-0 ${
                activeTab === 'unassigned'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Unassigned Requests</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  activeTab === 'unassigned' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summary?.unassigned ?? orders.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('assigned')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors shrink-0 ${
                activeTab === 'assigned'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Assigned (Reassign)</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  activeTab === 'assigned' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summary?.assigned ?? assignedOrders.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('in_progress')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors shrink-0 ${
                activeTab === 'in_progress'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>In Progress</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  activeTab === 'in_progress' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summary?.inProgress ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('completed')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors shrink-0 ${
                activeTab === 'completed'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Completed</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  activeTab === 'completed' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summary?.completed ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('cancelled')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors shrink-0 ${
                activeTab === 'cancelled'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancelled</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  activeTab === 'cancelled' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summary?.cancelled ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('all')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors shrink-0 ${
                activeTab === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>All Pickups</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  activeTab === 'all' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summary?.totalScheduled ?? allDailyOrders.length}
              </span>
            </button>
          </div>

          {/* Overdue Alert Banner if Any Overdue Orders */}
          {(summary?.overdue ?? 0) > 0 && (
            <div className="rounded-xl border border-rose-300 bg-rose-50/80 p-3 text-xs text-rose-900 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  <strong>{summary?.overdue} pickup(s) are overdue</strong> (scheduled prior to today but not completed or cancelled). Please review and dispatch or reschedule immediately.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('all');
                  setSearchQuery('');
                }}
                className="text-xs font-bold text-rose-800 hover:underline shrink-0"
              >
                View Overdue →
              </button>
            </div>
          )}

          {/* Capability Warning if Disabled */}
          {activeTab === 'unassigned' && assignmentCapability !== 'allowed' && !loading && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>{assignmentCapability === 'error' ? `Assignment permission could not be verified. ${capabilityError}` : 'Dispatch assignment is disabled by the backend safety policy. Employee and slot availability do not override this restriction.'}</span>
            </div>
          )}
          {activeTab === 'assigned' && !reassignmentEnabled && !loading && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>Dispatch reassignment is currently disabled pending verification. Viewing queues is read-only.</span>
            </div>
          )}

          {/* Operational Split View: Orders List & Employee Candidates */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-[460px]">
            {/* ORDERS LIST PANEL */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-xs">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-slate-900 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-emerald-700" />
                  <h2 className="text-sm font-bold">
                    {activeTab === 'unassigned'
                      ? 'Unassigned Requests'
                      : activeTab === 'assigned'
                      ? 'Assigned Pickups'
                      : activeTab === 'in_progress'
                      ? 'In-Progress Collections'
                      : activeTab === 'completed'
                      ? 'Completed Pickups'
                      : activeTab === 'cancelled'
                      ? 'Cancelled Pickups'
                      : 'All Daily Pickups'}
                  </h2>
                </div>
                <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">
                  {displayedOrders.length} {displayedOrders.length === 1 ? 'order' : 'orders'}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 max-h-[580px]">
                {loading ? (
                  <div className="py-20 text-center text-slate-400 text-xs">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-700" />
                    Loading pickups for {selectedDate}…
                  </div>
                ) : displayedOrders.length === 0 ? (
                  <div className="py-20 text-center text-slate-400">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-600">No pickups match the selected criteria</p>
                    <p className="text-xs mt-1 text-slate-400">
                      {filterEmployeeId
                        ? 'No pickups for this specific employee under this filter.'
                        : searchQuery
                        ? 'No pickups match your search query.'
                        : 'Pickups scheduled for this date will appear here.'}
                    </p>
                  </div>
                ) : groupBySlot ? (
                  // Grouped by time-slot rendering
                  <div className="space-y-4">
                    {slotGroups.map((group) => (
                      <div key={group.id} className="space-y-2">
                        <div className="flex items-center justify-between bg-slate-100/80 px-3 py-1.5 rounded-lg border border-slate-200/60">
                          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-emerald-700" />
                            {group.label}
                          </span>
                          <span className="text-[10px] font-mono font-bold bg-white text-slate-700 px-1.5 py-0.5 rounded">
                            {group.orders.length}
                          </span>
                        </div>
                        <div className="space-y-2 pl-1">
                          {group.orders.map(renderOrderCard)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  // Flat list rendering
                  displayedOrders.map(renderOrderCard)
                )}
              </div>
            </section>

            {/* EMPLOYEE SELECTION & DETAIL PANEL */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-xs">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-slate-900 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-700" />
                  <h2 className="text-sm font-bold">
                    {selectedOrder && ['REQUESTED', 'SCHEDULED'].includes(selectedOrder.status)
                      ? 'Pickup Employees'
                      : selectedOrder && selectedOrder.status === 'ASSIGNED'
                      ? 'Replacement Candidates'
                      : 'Dispatch Assignment'}
                  </h2>
                </div>
                <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md">
                  {availableDrivers.length} free on {viewDate}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 max-h-[580px]">
                {!selectedOrder ? (
                  <div className="py-20 text-center text-slate-400">
                    <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-600">Select a pickup order</p>
                    <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                      Click any customer request on the left or on the map to review employee eligibility, slot capacity, and dispatch.
                    </p>
                  </div>
                ) : !['REQUESTED', 'SCHEDULED', 'ASSIGNED'].includes(selectedOrder.status) ? (
                  // Read-only overview for in-progress or terminal pickups
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <div>
                        <span className="font-bold text-slate-900 text-sm">{selectedOrder.pickupCode}</span>
                        <p className="text-slate-500">{selectedOrder.customerName}</p>
                      </div>
                      <StatusBadge status={selectedOrder.status} />
                    </div>
                    <div className="space-y-1.5 text-slate-600">
                      <p>
                        <strong>Current Stage:</strong> {selectedOrder.status.replaceAll('_', ' ')}
                      </p>
                      <p>
                        <strong>Assigned Employee:</strong>{' '}
                        {selectedOrder.assignment?.employeeName
                          ? `${selectedOrder.assignment.employeeName} (${selectedOrder.assignment.employeeCode || '—'})`
                          : 'Unassigned'}
                      </p>
                      {selectedOrder.assignment?.vehicleNumber && (
                        <p>
                          <strong>Vehicle:</strong> {selectedOrder.assignment.vehicleNumber} ({selectedOrder.assignment.vehicleType})
                        </p>
                      )}
                      <p>
                        <strong>Scheduled Time:</strong> {selectedOrder.scheduledDate} · {selectedOrder.preferredSlot}
                      </p>
                      <p>
                        <strong>Pickup Address:</strong> {selectedOrder.address}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                      <Link
                        href={`/pickups?pickup=${encodeURIComponent(selectedOrder.pickupCode)}`}
                        className="text-emerald-800 font-bold hover:underline"
                      >
                        Open full audit & history in Kanban →
                      </Link>
                      <a
                        href={selectedOrder.directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-slate-900"
                      >
                        <Navigation className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Navigate ↗</span>
                      </a>
                    </div>
                  </div>
                ) : drivers.length === 0 ? (
                  <div className="py-12 px-4 text-center rounded-xl bg-amber-50 border border-amber-200">
                    <p className="text-sm font-medium text-amber-900">
                      {selectedOrder.status === 'ASSIGNED'
                        ? 'No eligible replacement employees available'
                        : 'No approved pickup employees'}
                    </p>
                    <p className="text-xs text-amber-800 mt-1">
                      Check employee accounts in <strong>Workforce</strong> or ensure field staff are on duty.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Available Section */}
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-2 px-0.5">
                        Available on {viewDate}
                      </p>
                      {availableDrivers.length === 0 ? (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                          Nobody is on duty and free on {viewDate}. Choose another date, reschedule the order, or wait until someone comes on duty.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {availableDrivers.map((driver) => {
                            const selected = selectedDriverId === driver.id;
                            return (
                              <Button
                                key={driver.id}
                                type="button"
                                onClick={() => {
                                  if (driver.id === selectedDriverId) return;
                                  setAssignmentError('');
                                  setSelectedDriverId(driver.id);
                                  setDriverAvailability(null);
                                  setDriverAvailabilityError('');
                                }}
                                className={`w-full text-left rounded-xl border-2 p-3 transition-all cursor-pointer flex items-center gap-3 ${
                                  selected
                                    ? 'border-brand bg-emerald-50 ring-2 ring-brand/15'
                                    : 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400'
                                }`}
                              >
                                <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                                  <User className="w-5 h-5" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm font-bold text-slate-900">{driver.name}</div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    {driver.code} · {driver.jobsThatDay} of {driver.dailyLimit} jobs that day
                                  </div>
                                </div>
                                <span className="text-[11px] font-bold uppercase text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded-full">
                                  Free
                                </span>
                              </Button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Busy Section */}
                    {busyDrivers.length > 0 && (
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-0.5">
                          Logged in, daily limit reached
                        </p>
                        <div className="space-y-2 opacity-70">
                          {busyDrivers.map((driver) => (
                            <div
                              key={driver.id}
                              className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center gap-3"
                            >
                              <div className="w-10 h-10 rounded-xl bg-slate-300 text-slate-600 flex items-center justify-center shrink-0">
                                <User className="w-5 h-5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-bold text-slate-700">{driver.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {driver.jobsThatDay} of {driver.dailyLimit} jobs that day
                                </div>
                              </div>
                              <span className="text-[11px] font-bold uppercase text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                                Busy
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Off Duty Section */}
                    {offDutyDrivers.length > 0 && (
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-0.5">
                          Logged in, off duty
                        </p>
                        <div className="space-y-2 opacity-70">
                          {offDutyDrivers.map((driver) => (
                            <div
                              key={driver.id}
                              className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center gap-3"
                            >
                              <div className="w-10 h-10 rounded-xl bg-slate-300 text-slate-600 flex items-center justify-center shrink-0">
                                <User className="w-5 h-5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-bold text-slate-700">{driver.name}</div>
                                <div className="text-[11px] font-mono text-slate-500">
                                  {driver.code}
                                  {driver.phone ? ` · ${driver.phone}` : ''}
                                </div>
                              </div>
                              <span className="text-[11px] font-bold uppercase text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                                Off duty
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Offline Section */}
                    {offlineDrivers.length > 0 && (
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-0.5">
                          Not logged in
                        </p>
                        <div className="space-y-2 opacity-60">
                          {offlineDrivers.map((driver) => (
                            <div
                              key={driver.id}
                              className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 flex items-center gap-3"
                            >
                              <div className="w-10 h-10 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                                <User className="w-5 h-5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-bold text-slate-600">{driver.name}</div>
                                <div className="text-[11px] font-mono text-slate-400">
                                  {driver.code}
                                  {driver.phone ? ` · ${driver.phone}` : ''}
                                </div>
                              </div>
                              <span className="text-[11px] font-bold uppercase text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                                Offline
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Sticky Bottom Action Bar for Assignment & Reassignment */}
      {selectedOrder && ['REQUESTED', 'SCHEDULED', 'ASSIGNED'].includes(selectedOrder.status) && (
        <div className="sticky bottom-3 z-30 rounded-xl border border-slate-200 bg-white shadow-lg p-4 space-y-3">
          {selectedOrder && selectedDriver && (
            <div className="rounded-lg border border-border bg-slate-50 p-3 text-xs">
              {!availabilityMatchesSelection && !driverAvailabilityError ? (
                <p className="text-slate-500 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                  Loading verified employee and slot availability…
                </p>
              ) : driverAvailabilityError ? (
                <p className="text-rose-600 font-semibold">{driverAvailabilityError}</p>
              ) : selectedSlotAvailability ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{selectedOrder.preferredSlot}</p>
                    <p className="mt-0.5 text-slate-600">
                      Employee slot load{' '}
                      <span className="font-mono font-bold">
                        {selectedSlotAvailability.employeeBooked}/{selectedSlotAvailability.employeeSlotCapacity}
                      </span>{' '}
                      · Global slot load{' '}
                      <span className="font-mono font-bold">
                        {selectedSlotAvailability.globalBooked}/{selectedSlotAvailability.globalCapacity}
                      </span>{' '}
                      · Day load{' '}
                      <span className="font-mono font-bold">
                        {driverAvailability?.capacity.dayLoad}/{driverAvailability?.capacity.dailyLimit}
                      </span>
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-tight ${
                      selectedSlotAvailability.isAvailable
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {selectedSlotAvailability.isAvailable
                      ? 'Available for slot'
                      : selectedSlotAvailability.reasons.map((r) => r.replaceAll('_', ' ')).join(', ')}
                  </span>
                </div>
              ) : (
                <p className="text-amber-700">The pickup’s configured time slot is unavailable in the current slot catalog.</p>
              )}
            </div>
          )}

          {/* Reassignment Reason Input */}
          {selectedOrder.status === 'ASSIGNED' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label className="font-bold uppercase text-slate-500">
                  Reassignment Reason <span className="text-rose-600">*</span>
                </label>
                <span
                  className={`font-mono ${
                    reassignReason.length > 300 ? 'text-rose-600 font-bold' : 'text-slate-400'
                  }`}
                >
                  {reassignReason.length}/300
                </span>
              </div>
              <input
                type="text"
                maxLength={300}
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                placeholder="e.g. Employee requested swap / vehicle breakdown / route optimization (required)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand/40"
              />
            </div>
          )}

          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">Order</div>
                <div className="font-bold text-slate-900 mt-0.5 truncate">{selectedOrder.pickupCode}</div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  {selectedOrder.status === 'ASSIGNED' ? 'Current ➔ Replacement' : 'Assigned Employee'}
                </div>
                <div className="font-bold text-slate-900 mt-0.5 truncate flex items-center gap-1.5">
                  {selectedOrder.status === 'ASSIGNED' ? (
                    <>
                      <span className="text-slate-600">
                        {selectedOrder.assignment?.employeeName || 'Assigned'}
                      </span>
                      <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className={selectedDriver ? 'text-emerald-700 font-bold' : 'text-slate-400 font-normal'}>
                        {selectedDriver ? selectedDriver.name : 'select replacement'}
                      </span>
                    </>
                  ) : (
                    selectedDriver ? selectedDriver.name : '— select employee on right'
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                <label className="text-[11px] font-bold uppercase text-slate-400 block">Vehicle</label>
                <select
                  aria-label="Assignment vehicle"
                  value={selectedVehicleId}
                  onChange={(e) => setSelectedVehicleId(e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-bold text-slate-900 outline-none cursor-pointer"
                >
                  {vehicles.length === 0 && <option value="">No vehicles — add in Fleet</option>}
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registrationNumber} ({v.name})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedOrder.status === 'ASSIGNED' ? (
              <Button
                type="button"
                disabled={
                  !reassignmentEnabled ||
                  busy ||
                  !selectedOrder ||
                  !selectedDriver ||
                  !selectedVehicle ||
                  !reassignReason.trim() ||
                  reassignReason.trim().length > 300 ||
                  !selectedSlotAvailability?.isAvailable
                }
                onClick={handleReassign}
                className="w-full md:w-auto px-6 py-3 rounded-xl bg-brand text-white text-sm font-bold hover:bg-[var(--brand-hover)] disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer inline-flex items-center justify-center gap-2 shadow-sm"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 text-amber-400" />}
                Confirm reassignment
              </Button>
            ) : (
              <Button
                type="button"
                disabled={Boolean(assignmentReason)}
                aria-describedby="dispatch-assignment-feedback"
                onClick={handleAssign}
                className="w-full md:w-auto px-6 py-3 rounded-xl bg-brand text-white text-sm font-bold hover:bg-[var(--brand-hover)] disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer inline-flex items-center justify-center gap-2 shadow-sm"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 text-amber-400" />}
                Assign to employee
              </Button>
            )}
          </div>
          {selectedOrder.status !== 'ASSIGNED' && <div id="dispatch-assignment-feedback" role="status" className="text-xs leading-relaxed text-slate-700" aria-live="polite">
            {assignmentError && <p className="font-semibold text-rose-700">{assignmentError}</p>}
            {assignmentReason && <p>{assignmentReason}</p>}
            {(assignmentReason || assignmentError) && <button type="button" disabled={busy || loading} onClick={() => void load()} className="mt-1 min-h-9 font-semibold text-brand underline underline-offset-2">Refresh dispatch checks</button>}
          </div>}
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <DialogSurface
            onClose={() => setRescheduleOrder(null)}
            label="Reschedule order"
            className="w-full max-w-md bg-white rounded-xl shadow-lg overflow-hidden border border-slate-200"
          >
            <div className="p-4 bg-amber-500 text-slate-950 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg">Reschedule order</h3>
                <p className="text-[11px] font-mono opacity-80">{rescheduleOrder.pickupCode}</p>
              </div>
              <Button
                aria-label="Close"
                type="button"
                onClick={() => setRescheduleOrder(null)}
                className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Move this order to another date or time slot when no pickup employee is available.
              </p>
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                  New date
                </label>
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                  New time slot
                </label>
                <select
                  value={rescheduleSlotId}
                  onChange={(e) => setRescheduleSlotId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-900 cursor-pointer"
                >
                  {slots.length === 0 && <option value="">No slots configured</option>}
                  {slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                  Reason
                </label>
                <input
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-slate-800"
                />
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Button
                type="button"
                onClick={() => setRescheduleOrder(null)}
                className="px-4 py-2 rounded-xl text-slate-600 font-bold text-xs hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={handleReschedule}
                className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 cursor-pointer inline-flex items-center gap-2"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarClock className="w-4 h-4" />}
                Save new slot
              </Button>
            </div>
          </DialogSurface>
        </div>
      )}

      {/* Employee Route Planning Modal */}
      {routeModalEmployee && (
        <EmployeeRoutePlanningModal
          employeeId={routeModalEmployee.id}
          employeeName={routeModalEmployee.name}
          date={selectedDate}
          onClose={() => setRouteModalEmployee(null)}
          onSequenceSaved={load}
        />
      )}

      {/* Pickup Activity Timeline & Audit Log Modal */}
      {timelinePickupId && (
        <PickupActivityTimelineModal
          pickupId={timelinePickupId}
          onClose={() => setTimelinePickupId(null)}
          onAssignClick={(id) => {
            setTimelinePickupId(null);
            setViewMode('list');
            const found = allDailyOrders.find((o) => o.id === id);
            if (found) selectOrder(found);
            else setSelectedOrderId(id);
          }}
        />
      )}
    </div>
  );
};
