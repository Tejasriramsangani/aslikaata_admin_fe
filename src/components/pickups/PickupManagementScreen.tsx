"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { adminApiClient } from "../../lib/api-client";
import { useAdminAuth } from "../../context/AdminAuthContext";
import { useAdminNav } from "../../context/AdminNavContext";
import { DialogSurface, StatusBadge } from "../ui";
import { PickupActivityTimelineModal } from "./PickupActivityTimelineModal";
import { DispatchPickupScreen } from "../dispatch/DispatchPickupScreen";
import { mapSearchUrl, directionsUrl, hasPin } from "../../lib/maps";
import {
  manualAssignmentDisabledReason,
  type DispatchCapabilityState,
  type ManualEmployeeOption,
  type ManualVehicleOption,
} from "../../lib/dispatch-assignment";

type Row = {
  _id: string;
  pickupCode: string;
  customerId?: string;
  status: string;
  pickupSize?: string;
  customerName: string;
  customerPhone?: string;
  locationName: string;
  divisionId?: string;
  createdAt: string;
  updatedAt?: string;
  scheduledDate: string;
  timeSlotId?: string;
  timeSlotSnapshot?: { displayLabel?: string };
  addressSnapshot?: {
    houseNumber?: string;
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    pincode?: string;
    landmark?: string;
    location?: { coordinates?: number[] };
  };
  categories?: Array<{ name?: string } | string>;
  categoryNames?: string[];
  estimatedWeightSnapshot?: { displayLabel?: string; maxGrams?: number };
  assignment?: {
    employeeProfileId?: string;
    employeeName?: string;
    employeeCode?: string;
    employeePhone?: string;
    vehicleNumber?: string;
    vehicleType?: string;
    assignedAt?: string;
    notes?: string;
  };
  totals?: { netWeightGrams?: number; totalAmount?: number };
  preparation?: { tools?: string[]; remarks?: string };
  closure?: { reason?: string; notes?: string };
  timestamps?: Record<string, string>;
  items?: Array<{
    productName?: string;
    grossWeightGrams?: number;
    wastageGrams?: number;
    netWeightGrams?: number;
    ratePerKgSnapshot?: number;
    pricingModel?: string;
    unit?: string;
    pieceCount?: number;
    appliedUnitRatePaise?: number;
    amount?: number;
  }>;
  settlementPreference?: string;
};
type Data = {
  items: Row[];
  total: number;
  page: number;
  limit: number;
  summary: Record<string, number>;
  location: string;
};
type Event = {
  _id: string;
  toStatus?: string;
  eventType?: string;
  occurredAt: string;
  actorRole?: string;
  actor?: { role?: string; name?: string | null; userId?: string | null };
  payload?: { reason?: string; notes?: string; employeeName?: string };
  displayTitle?: string;
  displayDescription?: string;
};
type InvoiceSummary = {
  _id?: string;
  invoiceNumber?: string;
  totalAmount?: number;
  issuedAt?: string;
  type?: string;
} | null;
type PickupActivityResponse = {
  events: Event[];
  settlement?: Record<string, unknown> | null;
  invoice?: InvoiceSummary;
};
type Employee = ManualEmployeeOption;
type Vehicle = ManualVehicleOption;
type FilterEmployee = { _id: string; fullName: string; employeeCode?: string };
type FilterCategory = { id: string; name: string; isActive?: boolean };
type CatalogCategoryResponse = {
  id?: string | null;
  _id?: string | null;
  name: string;
  isActive?: boolean;
};
const quicks = [
  ["all", "All Pickups"],
  ["unassigned", "Unassigned"],
  ["assigned", "Assigned"],
  ["scheduled", "Scheduled"],
  ["in_progress", "In Progress"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
  ["failed", "Failed"],
  ["overdue", "Overdue"],
  ["needs_attention", "Needs Attention"],
];
const states = [
  "REQUESTED",
  "SCHEDULED",
  "ASSIGNED",
  "ON_THE_WAY",
  "ARRIVED",
  "VERIFIED",
  "IN_PROGRESS",
  "MEASURED",
  "SUMMARY_READY",
  "CUSTOMER_CONFIRMED",
  "PAYMENT_PENDING",
  "SETTLED",
  "OTP_VERIFIED",
  "INVOICED",
  "COMPLETED",
  "CANCELLED",
  "FAILED",
];
const fmt = (s?: string) =>
  s
    ? new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
    : "Not recorded";
const cash = (p?: number) =>
  p == null
    ? "Not recorded"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
      }).format(p / 100);
const words = (s?: string) => s?.replaceAll("_", " ") || "Not recorded";
const statusLabel = (status?: string) => ({
  REQUESTED: "Requested",
  SCHEDULED: "Scheduled",
  ASSIGNED: "Assigned",
  ON_THE_WAY: "En Route",
  ARRIVED: "Arrived",
  VERIFIED: "Verified",
  IN_PROGRESS: "In Progress",
  MEASURED: "Weighed",
  SUMMARY_READY: "Awaiting Customer Confirmation",
  CUSTOMER_CONFIRMED: "Customer Confirmed",
  PAYMENT_PENDING: "Payment Pending",
  SETTLED: "Settlement Recorded",
  OTP_VERIFIED: "Completion Verified",
  INVOICED: "Invoiced",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  FAILED: "Failed",
} as Record<string, string>)[status || ""] || words(status);
const address = (r?: Row) =>
  [
    r?.addressSnapshot?.houseNumber,
    r?.addressSnapshot?.line1,
    r?.addressSnapshot?.line2,
    r?.addressSnapshot?.city,
    r?.addressSnapshot?.state,
    r?.addressSnapshot?.pincode,
  ]
    .filter(Boolean)
    .join(", ") || "Not recorded";
const mapTarget = (r: Row) => ({
  address: address(r),
  longitude: r.addressSnapshot?.location?.coordinates?.[0],
  latitude: r.addressSnapshot?.location?.coordinates?.[1],
});
const material = (r: Row) =>
  (r.categoryNames?.length ? r.categoryNames : r.categories)
    ?.map((c) => (typeof c === "string" ? c : c.name))
    .filter(Boolean)
    .join(", ") || "Not recorded";
const input = "rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs";

export function PickupManagementScreen() {
  const params = useSearchParams();
  const { admin } = useAdminAuth();
  const { selectedDivisionId, setSelectedDivisionId, divisions } =
    useAdminNav();
  const canWrite =
    admin?.role === "SUPER_ADMIN" || admin?.role === "ADMIN" || admin?.role === "DISPATCHER";
  const canUseDispatchTools =
    admin?.role === "DISPATCHER" ||
    (admin?.role === "SUPER_ADMIN" && selectedDivisionId === "all");
  const [quick, setQuick] = useState(() => {
    const quickParam = params.get("quick");
    if (quicks.some(([value]) => value === quickParam)) return quickParam || "all";
    const value = params.get("status")?.toUpperCase();
    if (value === "OVERDUE") return "overdue";
    if (value === "UNASSIGNED") return "unassigned";
    if (value === "IN_PROGRESS") return "in_progress";
    return "all";
  });
  const [search, setSearch] = useState(params.get("pickup") || "");
  const [debounced, setDebounced] = useState(search);
  const [page, setPage] = useState(1),
    [limit, setLimit] = useState(20),
    [sort, setSort] = useState("createdAt"),
    [direction, setDirection] = useState("desc");
  const [status, setStatus] = useState(() => {
      const value = params.get("status")?.toUpperCase() || "";
      return states.includes(value) ? value : "";
    }),
    [assignment, setAssignment] = useState(""),
    [scheduledFrom, setScheduledFrom] = useState(""),
    [scheduledTo, setScheduledTo] = useState(""),
    [requestedFrom, setRequestedFrom] = useState(""),
    [requestedTo, setRequestedTo] = useState(""),
    [createdFrom, setCreatedFrom] = useState(""),
    [createdTo, setCreatedTo] = useState(""),
    [completedFrom, setCompletedFrom] = useState(""),
    [completedTo, setCompletedTo] = useState(""),
    [employee, setEmployee] = useState(""),
    [vehicle, setVehicle] = useState(""),
    [category, setCategory] = useState(""),
    [paymentStatus, setPaymentStatus] = useState("");
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [tick, setTick] = useState(0),
    [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Row | null>(null),
    [deepLinkOpened, setDeepLinkOpened] = useState(false),
    [locationLinkApplied, setLocationLinkApplied] = useState(false),
    [events, setEvents] = useState<Event[]>([]),
    [settlement, setSettlement] = useState<Record<string, unknown> | null>(
      null,
    ),
    [invoice, setInvoice] = useState<InvoiceSummary>(null),
    [drawerError, setDrawerError] = useState(""),
    [timeline, setTimeline] = useState("");
  const [showDispatchTools, setShowDispatchTools] = useState(
    params.get("dispatchTools") === "1",
  );
  const [assignOpen, setAssignOpen] = useState(false),
    [pickupId, setPickupId] = useState(""),
    [assignmentSearch, setAssignmentSearch] = useState(""),
    [assignmentOptions, setAssignmentOptions] = useState<Row[]>([]),
    [assignmentOptionsError, setAssignmentOptionsError] = useState(""),
    [staff, setStaff] = useState<Employee[]>([]),
    [fleet, setFleet] = useState<Vehicle[]>([]),
    [staffId, setStaffId] = useState(""),
    [employeeSearch, setEmployeeSearch] = useState(""),
    [vehicleId, setVehicleId] = useState(""),
    [vehicleSearch, setVehicleSearch] = useState(""),
    [assignmentNotes, setAssignmentNotes] = useState(""),
    [manualOptionsLoading, setManualOptionsLoading] = useState(false),
    [manualOptionsError, setManualOptionsError] = useState(""),
    [capability, setCapability] = useState<DispatchCapabilityState>("loading"),
    [capabilityError, setCapabilityError] = useState(""),
    [busy, setBusy] = useState(false),
    [assignError, setAssignError] = useState("");
  const [filterEmployees, setFilterEmployees] = useState<FilterEmployee[]>([]);
  const [filterCategories, setFilterCategories] = useState<FilterCategory[]>(
    [],
  );
  const operationalLocations = divisions.filter((division) => division.id !== "all");
  const loadingLocationOptions = divisions.length === 1 && divisions[0].id === "all";
  const pickupLocationId = operationalLocations.length === 1
    ? operationalLocations[0].id
    : selectedDivisionId;
  const pickupLocationScopeReady =
    !loadingLocationOptions &&
    operationalLocations.length > 0 &&
    (operationalLocations.some((division) => division.id === pickupLocationId) ||
      (pickupLocationId === "all" && divisions.some((division) => division.id === "all")));
  const visibleData = pickupLocationScopeReady ? data : null;
  const visibleLoading = loadingLocationOptions || (pickupLocationScopeReady && loading);
  const visibleError = pickupLocationScopeReady
    ? error
    : loadingLocationOptions
      ? ""
      : operationalLocations.length === 0
        ? "No active Service Location is available for pickup management."
        : "Select an active Service Location to view pickups.";
  const [cancelReason, setCancelReason] = useState(""),
    [cancelRemarks, setCancelRemarks] = useState("");
  useEffect(() => {
    const target = params.get("dashboardLocation");
    if (
      !target ||
      locationLinkApplied ||
      !divisions.some((division) => division.id === target)
    )
      return;
    void Promise.resolve().then(() => {
      setLocationLinkApplied(true);
      if (target !== selectedDivisionId) setSelectedDivisionId(target);
    });
  }, [
    params,
    selectedDivisionId,
    setSelectedDivisionId,
    divisions,
    locationLinkApplied,
  ]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    let active = true;
    void Promise.all([
      adminApiClient.get<FilterEmployee[]>("/admin/employees?status=APPROVED"),
      adminApiClient.get<CatalogCategoryResponse[]>("/catalog/categories"),
    ]).then(([people, categories]) => {
      if (!active) return;
      if (people.success && Array.isArray(people.data))
        setFilterEmployees(people.data);
      if (categories.success && Array.isArray(categories.data)) {
        const uniqueCategories = new Map<string, FilterCategory>();
        for (const item of categories.data) {
          const id = item.id || item._id;
          if (typeof id === "string" && id.trim() && !uniqueCategories.has(id)) {
            uniqueCategories.set(id, { id, name: item.name, isActive: item.isActive });
          }
        }
        setFilterCategories([...uniqueCategories.values()]);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const query = useMemo(() => {
    const q = new URLSearchParams({
      location: pickupLocationId,
      page: String(page),
      limit: String(limit),
      sort,
      direction,
      quick,
      search: debounced,
    });
    for (const [k, v] of Object.entries({
      status,
      assignment,
      scheduledFrom,
      scheduledTo,
      requestedFrom,
      requestedTo,
      createdFrom,
      createdTo,
      completedFrom,
      completedTo,
      employee,
      vehicle,
      category,
      paymentStatus,
    }))
      if (v) q.set(k, v);
    return q.toString();
  }, [
    pickupLocationId,
    page,
    limit,
    sort,
    direction,
    quick,
    debounced,
    status,
    assignment,
    scheduledFrom,
    scheduledTo,
    requestedFrom,
    requestedTo,
    createdFrom,
    createdTo,
    completedFrom,
    completedTo,
    employee,
    vehicle,
    category,
    paymentStatus,
  ]);
  useEffect(() => {
    if (!pickupLocationScopeReady) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setLoading(true);
      setError("");
      void adminApiClient
        .get<Data>("/admin/pickups/management?" + query)
        .then((r) => {
          if (!active) return;
          if (r.success) setData(r.data);
          else setError(r.error || "Pickups could not be loaded.");
          setLoading(false);
        })
        .catch(() => {
          if (active) {
            setError("Pickups could not be loaded.");
            setLoading(false);
          }
        });
    });
    return () => {
      active = false;
    };
  }, [query, tick, pickupLocationScopeReady, loadingLocationOptions, operationalLocations.length]);
  const openDetails = useCallback(
    async (r: Row) => {
      setSelected(r);
      setDrawerError("");
      setEvents([]);
      setSettlement(null);
      setInvoice(null);
      const canViewPayment = ["SUPER_ADMIN", "ACCOUNTANT"].includes(
        admin?.role || "",
      );
      const [detail, activity, payment] = await Promise.all([
        adminApiClient.get<Row>("/pickups/" + r._id),
        adminApiClient.get<PickupActivityResponse>(
          "/admin/pickups/" + r._id + "/activity",
        ),
        canViewPayment
          ? adminApiClient.get<{ settlement: Record<string, unknown> | null }>(
              "/admin/pickups/" + r._id + "/payment",
            )
          : Promise.resolve(null),
      ]);
      if (detail.success)
        setSelected({
          ...r,
          ...detail.data,
          customerName: r.customerName,
          customerPhone: r.customerPhone,
          locationName: r.locationName,
        });
      else setDrawerError(detail.error || "Details unavailable");
      if (activity?.success) {
        setEvents(activity.data.events || []);
        setInvoice(activity.data.invoice || null);
        if (activity.data.settlement) setSettlement(activity.data.settlement);
      }
      if (payment?.success) setSettlement(payment.data.settlement);
    },
    [admin?.role],
  );
  useEffect(() => {
    const code = params.get("pickup");
    if (deepLinkOpened || !code || !visibleData?.items.length) return;
    const match = visibleData.items.find((item) => item.pickupCode === code);
    if (!match) return;
    void Promise.resolve().then(() => {
      setDeepLinkOpened(true);
      void openDetails(match);
    });
  }, [params, deepLinkOpened, visibleData, openDetails]);
  const selectedForAssignment = pickupId
    ? assignmentOptions.find((r) => r._id === pickupId) ||
      visibleData?.items.find((r) => r._id === pickupId) ||
      (selected?._id === pickupId ? selected : null)
    : null;
  const selectedAssignmentId = selectedForAssignment?._id;
  useEffect(() => {
    if (!assignOpen || !pickupLocationScopeReady) return;
    let active = true;
    const timer = setTimeout(() => {
      const query = new URLSearchParams({
        location: pickupLocationId,
        quick: "unassigned",
        search: assignmentSearch,
        limit: "50",
      });
      void adminApiClient
        .get<Data>("/admin/pickups/management?" + query)
        .then((result) => {
          if (!active) return;
          if (result.success) {
            setAssignmentOptions(result.data.items);
            setAssignmentOptionsError("");
          } else {
            setAssignmentOptions([]);
            setAssignmentOptionsError(
              result.error || "Pickup options unavailable.",
            );
          }
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [assignOpen, assignmentSearch, pickupLocationId, pickupLocationScopeReady, tick]);
  async function openAssignment(r?: Row) {
    if (!pickupLocationScopeReady) return;
    setAssignOpen(true);
    setPickupId(r?._id || "");
    setAssignmentSearch(r?.pickupCode || "");
    setStaffId("");
    setEmployeeSearch("");
    setVehicleId("");
    setVehicleSearch("");
    setAssignmentNotes("");
    setManualOptionsLoading(Boolean(r));
    setManualOptionsError("");
    setStaff([]);
    setFleet([]);
    setAssignError("");
    setCapability("loading");
    const cap = await adminApiClient.get<{ assignment: boolean }>(
      "/admin/dispatch/capabilities",
    );
    setCapability(
      cap.success ? (cap.data.assignment ? "allowed" : "restricted") : "error",
    );
    setCapabilityError(cap.error || "");
  }
  useEffect(() => {
    if (!assignOpen || !selectedAssignmentId) return;
    let active = true;
    void adminApiClient.get<{ employees: Employee[]; vehicles: Vehicle[] }>(
      `/admin/pickups/${encodeURIComponent(selectedAssignmentId)}/manual-assignment-options`,
    ).then((result) => {
      if (!active) return;
      setManualOptionsLoading(false);
      if (result.success) {
        setStaff(result.data.employees || []);
        setFleet(result.data.vehicles || []);
      } else {
        setManualOptionsError(result.error || "Employee and vehicle options are unavailable.");
      }
    });
    return () => {
      active = false;
    };
  }, [assignOpen, selectedAssignmentId]);
  const chosenStaff = staff.find((s) => s.id === staffId),
    chosenVehicle = fleet.find((v) => v.id === vehicleId);
  const chosenVehicleEligible = Boolean(chosenVehicle && selectedForAssignment &&
    chosenVehicle.eligible && chosenVehicle.status === "ACTIVE" &&
    (!selectedForAssignment.estimatedWeightSnapshot?.maxGrams ||
      Number(selectedForAssignment.estimatedWeightSnapshot.maxGrams) <= chosenVehicle.capacityKg * 1000));
  const reason = manualAssignmentDisabledReason({
    capability,
    capabilityError,
    optionsLoading: manualOptionsLoading,
    optionsError: manualOptionsError,
    busy,
    pickup: selectedForAssignment
      ? {
          id: selectedForAssignment._id,
          status: selectedForAssignment.status,
          assignment: selectedForAssignment.assignment,
        }
      : null,
    employeeId: staffId,
    employeeEligible: Boolean(chosenStaff?.eligible && chosenStaff.onDuty),
    vehicleSelected: Boolean(chosenVehicle),
    vehicleEligible: chosenVehicleEligible,
  });
  async function submit() {
    if (reason || !selectedForAssignment || !chosenVehicle) return;
    setBusy(true);
    const r = await adminApiClient.post(
      "/admin/pickups/" + selectedForAssignment._id + "/assign",
      {
        employeeProfileId: staffId,
        vehicleType: chosenVehicle.vehicleType,
        vehicleNumber: chosenVehicle.registrationNumber,
        notes: assignmentNotes.trim() || undefined,
      },
    );
    setBusy(false);
    if (!r.success) {
      setAssignError(r.error || "Assignment failed");
      return;
    }
    setAssignOpen(false);
    setNotice("Pickup assigned successfully.");
    setTick((n) => n + 1);
    if (selected) void openDetails(selected);
  }
  async function cancel() {
    if (!selected || !cancelReason.trim()) return;
    setBusy(true);
    const r = await adminApiClient.post(
      "/admin/pickups/" + selected._id + "/cancel",
      {
        reason: cancelReason.trim(),
        remarks: cancelRemarks.trim() || undefined,
      },
    );
    setBusy(false);
    if (!r.success) {
      setDrawerError(r.error || "Cancellation failed");
      return;
    }
    setNotice("Pickup cancelled.");
    setTick((n) => n + 1);
    setSelected(null);
  }
  const reset = () => {
    setSearch("");
    setQuick("all");
    setStatus("");
    setAssignment("");
    setScheduledFrom("");
    setScheduledTo("");
    setRequestedFrom("");
    setRequestedTo("");
    setCreatedFrom("");
    setCreatedTo("");
    setCompletedFrom("");
    setCompletedTo("");
    setEmployee("");
    setVehicle("");
    setCategory("");
    setPaymentStatus("");
    setSort("createdAt");
    setDirection("desc");
    setLimit(20);
    if (admin?.role === "SUPER_ADMIN" && divisions.some((division) => division.id === "all")) {
      setSelectedDivisionId("all");
    }
    setPage(1);
  };
  const cells: [string, number][] = [
    ["Total Pickups", visibleData?.summary.total || 0],
    ["Unassigned", visibleData?.summary.unassigned || 0],
    ["Assigned", visibleData?.summary.assigned || 0],
    ["In Progress", visibleData?.summary.inProgress || 0],
    ["Completed", visibleData?.summary.completed || 0],
    ["Cancelled", visibleData?.summary.cancelled || 0],
    ["Needs Attention", visibleData?.summary.needsAttention || 0],
  ];
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Pickup Management</h1>
          <p className="text-sm text-slate-500">
            Manage, assign and track every pickup from request to completion.
          </p>
        </div>
        <div className="flex gap-2">
          {canWrite && (
            <button
              className="rounded-lg bg-[#1B5E3A] px-4 py-2 text-sm font-bold text-white"
              disabled={!pickupLocationScopeReady}
              onClick={() => void openAssignment()}
            >
              Assign Pickup
            </button>
          )}
          <button className={input} onClick={() => setTick((n) => n + 1)}>
            Refresh
          </button>
          {canUseDispatchTools && (
            <button
              className={input}
              aria-expanded={showDispatchTools}
              onClick={() => setShowDispatchTools((open) => !open)}
            >
              {showDispatchTools
                ? "Hide dispatch tools"
                : "Routes, Fleet & Exceptions"}
            </button>
          )}
        </div>
      </header>
      {notice && (
        <p
          role="status"
          className="rounded bg-emerald-50 p-2 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      <section className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
        {cells.map(([label, value], i) => (
          <button
            key={label}
            className="rounded-lg border bg-white p-3 text-left"
            onClick={() => {
              reset();
              setQuick(
                [
                  "all",
                  "unassigned",
                  "assigned",
                  "in_progress",
                  "completed",
                  "cancelled",
                  "needs_attention",
                ][i],
              );
            }}
          >
            <span className="block text-xs text-slate-500">{label}</span>
            <strong className="text-xl tabular-nums">{value}</strong>
          </button>
        ))}
      </section>
      <p className="-mt-2 text-xs text-slate-500">
        Needs Attention overlaps lifecycle totals and counts requested, scheduled, awaiting customer confirmation, payment-pending and failed pickups.
        {admin?.role === "SUPER_ADMIN" && divisions.filter((division) => division.id !== "all").length === 1
          ? " Historical pickups from prior Service Locations are included in this organization-wide list."
          : ""}
      </p>
      <section className="rounded-xl border bg-white p-3">
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="Search pickups"
            placeholder={
              admin?.role === "SUPER_ADMIN" || admin?.role === "DISPATCHER"
                ? "ID, customer, phone, address, employee, vehicle"
                : "ID, customer, address, employee, vehicle"
            }
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className={input + " min-w-64 flex-1"}
          />
          <select
            aria-label="Quick pickup filter"
            className={input}
            value={quick}
            onChange={(e) => {
              setQuick(e.target.value);
              setPage(1);
            }}
          >
            {quicks.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label="Pickup status"
            className={input}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Any lifecycle status</option>
            {states.map((s) => (
              <option key={s} value={s}>{statusLabel(s)}</option>
            ))}
          </select>
          <select
            aria-label="Assignment status"
            className={input}
            value={assignment}
            onChange={(e) => {
              setAssignment(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Any assignment</option>
            <option value="assigned">Assigned</option>
            <option value="unassigned">Unassigned</option>
          </select>
          <select
            aria-label="Sort pickups"
            className={input}
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            {[
              ["createdAt", "Created"],
              ["requestedAt", "Requested"],
              ["scheduledDate", "Scheduled"],
              ["status", "Status"],
              ["customerName", "Customer"],
              ["completedAt", "Completed"],
              ["locationName", "Location"],
              ["assignmentStatus", "Assignment"],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <button
            className={input}
            onClick={() => setDirection((v) => (v === "desc" ? "asc" : "desc"))}
            aria-label="Toggle sort direction"
          >
            {direction === "desc" ? "Newest first ↓" : "Oldest first ↑"}
          </button>
          <button className={input} onClick={reset}>
            Clear all
          </button>
        </div>
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer font-semibold text-emerald-900">
            Advanced filters
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              ["Scheduled from", scheduledFrom, setScheduledFrom],
              ["Scheduled to", scheduledTo, setScheduledTo],
              ["Requested from", requestedFrom, setRequestedFrom],
              ["Requested to", requestedTo, setRequestedTo],
              ["Created from", createdFrom, setCreatedFrom],
              ["Created to", createdTo, setCreatedTo],
              ["Completed from", completedFrom, setCompletedFrom],
              ["Completed to", completedTo, setCompletedTo],
            ].map(([l, v, set]) => (
              <label key={l as string}>
                {l as string}
                <input
                  type="date"
                  className={input + " ml-1"}
                  value={v as string}
                  onChange={(e) => {
                    (set as (s: string) => void)(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
            ))}
            <select
              aria-label="Employee filter"
              className={input}
              value={employee}
              onChange={(e) => {
                setEmployee(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All employees</option>
              {filterEmployees.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.fullName}
                </option>
              ))}
            </select>
            <input
              aria-label="Vehicle filter"
              placeholder="Vehicle registration"
              className={input}
              value={vehicle}
              onChange={(e) => {
                setVehicle(e.target.value);
                setPage(1);
              }}
            />
            <select
              aria-label="Scrap category filter"
              className={input}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All scrap categories</option>
              {filterCategories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Settlement status"
              className={input}
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Any settlement</option>
              <option>COMPLETED</option>
              <option>PENDING</option>
              <option>FAILED</option>
            </select>
          </div>
        </details>
      </section>
      {visibleError && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm">
          {visibleError}{" "}
          <button className="underline" onClick={() => setTick((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      <section className="overflow-hidden rounded-xl border bg-white">
        <div className="divide-y md:hidden">
          {visibleData?.items.map((r) => (
            <article key={r._id} className="space-y-3 p-4" onClick={() => void openDetails(r)}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <button className="font-bold text-emerald-900 underline" onClick={() => void openDetails(r)}>{r.pickupCode}</button>
                  <p className="truncate text-sm font-semibold">{r.customerName}</p>
                  <p className="text-xs text-slate-500">{r.customerPhone || "Contact unavailable"}</p>
                </div>
                <StatusBadge status={r.status}>{statusLabel(r.status)}</StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div><span className="block text-slate-500">Scheduled</span><span>{r.scheduledDate || "Date pending"} · {r.timeSlotSnapshot?.displayLabel || "Time pending"}</span></div>
                <div><span className="block text-slate-500">Scrap / estimate</span><span>{material(r)} · {r.estimatedWeightSnapshot?.displayLabel || "Estimate unavailable"}</span></div>
                <div><span className="block text-slate-500">Employee / vehicle</span><span>{r.assignment?.employeeName || "Unassigned"} · {r.assignment?.vehicleNumber || "No vehicle"}</span></div>
                <div><span className="block text-slate-500">Service Location</span><span>{r.locationName || "Not recorded"}</span></div>
              </div>
              <div className="flex gap-4 border-t pt-2 text-xs font-semibold">
                <button className="text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View details</button>
                {canWrite && ["REQUESTED", "SCHEDULED"].includes(r.status) && !r.assignment?.employeeProfileId && <button className="text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openAssignment(r); }}>Assign pickup</button>}
                {r.assignment?.employeeProfileId && <button className="text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View assignment</button>}
              </div>
            </article>
          ))}
          {!visibleLoading && !visibleData?.items.length && <p className="p-8 text-center text-slate-500">No pickups match these filters.</p>}
        </div>
        <table className="hidden w-full table-fixed text-left text-xs md:table">
          <colgroup><col className="w-[21%]"/><col className="w-[17%]"/><col className="w-[19%]"/><col className="w-[19%]"/><col className="w-[12%]"/><col className="w-[12%]"/></colgroup>
          <thead className="bg-slate-50"><tr>{["Pickup / customer", "Scheduled", "Scrap / estimate", "Employee / vehicle", "Status", "Actions"].map((h) => <th key={h} className="p-3 font-bold">{h}</th>)}</tr></thead>
          <tbody>
            {visibleData?.items.map((r) => (
              <tr key={r._id} className="cursor-pointer border-t align-top hover:bg-emerald-50/30" onClick={() => void openDetails(r)}>
                <td className="p-3"><button className="font-bold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>{r.pickupCode}</button><p className="mt-1 break-words font-semibold">{r.customerName}</p><p className="text-slate-500">{r.customerPhone || "Contact unavailable"}</p><p className="mt-1 text-[11px] text-slate-500">{r.locationName}</p></td>
                <td className="p-3"><strong>{r.scheduledDate || "Date pending"}</strong><p className="mt-1 text-slate-600">{r.timeSlotSnapshot?.displayLabel || "Time pending"}</p><p className="mt-1 text-[11px] text-slate-500">Requested {fmt(r.timestamps?.requestedAt || r.createdAt)}</p></td>
                <td className="p-3"><p className="break-words">{material(r)}</p><p className="mt-1 text-slate-500">{r.estimatedWeightSnapshot?.displayLabel || "Estimate unavailable"}</p></td>
                <td className="p-3"><p className="break-words">{r.assignment?.employeeName || "Unassigned"}</p><p className="mt-1 text-slate-500">{r.assignment?.vehicleNumber || "No vehicle assigned"}</p></td>
                <td className="p-3"><StatusBadge status={r.status}>{statusLabel(r.status)}</StatusBadge><p className="mt-1 text-[11px] text-slate-500">{r.assignment?.employeeProfileId ? "Assigned" : "Unassigned"}</p></td>
                <td className="p-3"><div className="flex flex-col items-start gap-2"><button className="font-semibold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View details</button>{canWrite && ["REQUESTED", "SCHEDULED"].includes(r.status) && !r.assignment?.employeeProfileId && <button className="font-semibold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openAssignment(r); }}>Assign pickup</button>}{r.assignment?.employeeProfileId && <button className="font-semibold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View assignment</button>}</div></td>
              </tr>
            ))}
            {!visibleLoading && !visibleData?.items.length && <tr><td colSpan={6} className="p-8 text-center text-slate-500">No pickups match these filters.</td></tr>}
          </tbody>
        </table>
        {visibleLoading && (
          <p role="status" className="p-4">
            Loading pickups…
          </p>
        )}
      </section>
      <footer className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <span>
          {visibleData?.total ?? 0} matching pickups · page {page}
        </span>
        <div className="flex gap-2">
          <select
            aria-label="Rows per page"
            className={input}
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
          >
            {[10, 20, 50].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <button
            disabled={page === 1}
            className={input}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <button
            disabled={!visibleData || page * limit >= visibleData.total}
            className={input}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </footer>
      {canUseDispatchTools && showDispatchTools && (
          <section
            className="rounded-xl border bg-white p-3"
            aria-label="Dispatch operations"
          >
            <DispatchPickupScreen
              embedded
              onMutation={() => setTick((n) => n + 1)}
            />
          </section>
        )}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          <DialogSurface
            label="Pickup details"
            onClose={() => setSelected(null)}
            className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-lg"
          >
            <header className="sticky top-0 z-10 flex justify-between border-b bg-white p-4">
              <div>
                <p className="text-xs text-slate-500">Pickup details</p>
                <h2 className="text-xl font-bold">{selected.pickupCode}</h2>
              </div>
              <button
                aria-label="Close pickup details"
                onClick={() => setSelected(null)}
              >
                ✕
              </button>
            </header>
            <div className="space-y-4 p-4 text-sm">
              {drawerError && (
                <p role="alert" className="text-red-700">
                  {drawerError}
                </p>
              )}
              {[
                [
                  "Overview",
                  `Status: ${statusLabel(selected.status)} | Assignment: ${selected.assignment?.employeeProfileId ? "Assigned" : "Unassigned"} | Service Location: ${selected.locationName} | Pickup ID: ${selected.pickupCode} | Created ${fmt(selected.createdAt)} | Requested ${fmt(selected.timestamps?.requestedAt)} | Scheduled ${selected.scheduledDate} ${selected.timeSlotSnapshot?.displayLabel || ""} | Updated ${fmt(selected.updatedAt)}`,
                ],
                [
                  "Customer",
                  `${selected.customerName} | Customer ID: ${selected.customerId || "Not provided by API"} | Contact: ${selected.customerPhone || "Not recorded"} | Address: ${address(selected)} | Landmark: ${selected.addressSnapshot?.landmark || "Not recorded"} | Directions/notes: ${selected.preparation?.remarks || "Not recorded"} | Coordinates: ${hasPin(mapTarget(selected).latitude, mapTarget(selected).longitude) ? `${mapTarget(selected).latitude}, ${mapTarget(selected).longitude}` : "Not recorded"}`,
                ],
                [
                  "Scrap",
                  `${material(selected)} · Size: ${selected.pickupSize || "Not recorded"} · Estimated: ${selected.estimatedWeightSnapshot?.displayLabel || "Not recorded"} · Actual: ${selected.timestamps?.measuredAt && selected.totals?.netWeightGrams != null ? selected.totals.netWeightGrams / 1000 + " kg" : "Not recorded"} · Purchase: ${selected.timestamps?.measuredAt ? cash(selected.totals?.totalAmount) : "Not recorded"}`,
                ],
                [
                  "Assignment",
                  `Employee: ${selected.assignment?.employeeName || "Unassigned"} | Employee ID: ${selected.assignment?.employeeCode || selected.assignment?.employeeProfileId || "Not recorded"} | Contact: ${selected.assignment?.employeePhone || "Not recorded"} | Vehicle: ${selected.assignment?.vehicleType || ""} ${selected.assignment?.vehicleNumber || "Not recorded"} | Vehicle ID: not stored on the assignment snapshot | Assigned: ${fmt(selected.assignment?.assignedAt)} | Assignment notes: ${selected.assignment?.notes || "Not recorded"}`,
                ],
                [
                  "Instructions",
                  `${selected.preparation?.tools?.join(", ") || "No tools"} · ${selected.preparation?.remarks || "No remarks"}`,
                ],
              ].map(([h, v]) => (
                <section key={h} className="rounded-lg border p-3">
                  <h3 className="font-bold">{h}</h3>
                  <p className="mt-1 text-slate-600">{v}</p>
                </section>
              ))}
              {selected.items?.length ? (
                <section className="rounded-lg border p-3">
                  <h3 className="font-bold">Measured materials</h3>
                  <ul className="mt-2 divide-y text-slate-600">
                    {selected.items.map((item, index) => (
                      <li
                        key={`${item.productName}-${index}`}
                        className="flex flex-wrap justify-between gap-2 py-2"
                      >
                        <span>
                          {item.productName || "Material"} ·{" "}
                          {item.unit === "PIECE" || item.pricingModel?.includes("PIECE")
                            ? item.pieceCount == null ? "Piece count unavailable" : `${item.pieceCount} pcs`
                            : `Gross ${item.grossWeightGrams == null ? "not recorded" : `${item.grossWeightGrams / 1000} kg`} · Wastage ${item.wastageGrams == null ? "not recorded" : `${item.wastageGrams / 1000} kg`} · Net ${item.netWeightGrams == null ? "not recorded" : `${item.netWeightGrams / 1000} kg`}`}{" "}
                          ·{" "}
                          {item.appliedUnitRatePaise != null
                            ? `${cash(item.appliedUnitRatePaise)}/${item.unit === "PIECE" || item.pricingModel?.includes("PIECE") ? "piece" : "kg"}`
                            : item.ratePerKgSnapshot == null
                              ? "Rate unavailable"
                              : `${cash(item.ratePerKgSnapshot)}/kg`}
                        </span>
                        <strong>{cash(item.amount)}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <section className="rounded-lg border p-3">
                <h3 className="font-bold">Lifecycle timeline</h3>
                {events.length ? (
                  <ol className="mt-2 border-l pl-4">
                    {events.map((e) => (
                      <li key={e._id} className="mb-2">
                        <b>{e.displayTitle || statusLabel(e.toStatus) || words(e.eventType)}</b> ·{" "}
                        {fmt(e.occurredAt)}
                        <p className="text-xs text-slate-500">
                          {e.actor?.name || e.actor?.role || e.actorRole || ""}{" "}
                          {e.displayDescription || e.payload?.reason || e.payload?.notes || ""}
                        </p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-slate-500">No recorded events.</p>
                )}
              </section>
              <section className="rounded-lg border p-3">
                <h3 className="font-bold">Payment and settlement</h3>
                <p>
                  {settlement
                    ? `Settlement ${words(String(settlement.status))} | Payment ${words(String(settlement.payoutStatus || "Not recorded"))} | ${words(String(settlement.type))} | ${cash(Number(settlement.amount))} | Settlement: ${String(settlement._id || "Not recorded")} | Receipt: ${String(settlement.receiptNumber || "Not recorded")} | ${fmt(String(settlement.settledAt || ""))}`
                    : "No authorized settlement record available."}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Invoice: {invoice?.invoiceNumber || "Not recorded"}
                  {invoice?.totalAmount != null ? ` · ${cash(invoice.totalAmount)}` : ""}
                  {invoice?.issuedAt ? ` · Issued ${fmt(invoice.issuedAt)}` : ""}
                </p>
                <p className="mt-1 text-xs text-slate-500">Requested method: {words(selected.settlementPreference)}. Payment status is shown only when an authorized persisted settlement record is available.</p>
              </section>
              <section className="rounded-lg border p-3">
                <h3 className="font-bold">Completion</h3>
                <p className="mt-1 text-slate-600">Verification: {selected.timestamps?.otpVerifiedAt ? "Verified" : "Not recorded"} · Verified at: {fmt(selected.timestamps?.otpVerifiedAt)} · Completed at: {fmt(selected.timestamps?.completedAt)}. Verification codes are never displayed here.</p>
              </section>
              {selected.closure?.reason && (
                <p>
                  Closure: {selected.closure.reason} ·{" "}
                  {selected.closure.notes || ""}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {canWrite &&
                  ["REQUESTED", "SCHEDULED"].includes(selected.status) &&
                  !selected.assignment?.employeeProfileId && (
                    <button
                      className={input}
                      onClick={() => void openAssignment(selected)}
                    >
                      Assign Pickup
                    </button>
                  )}
                <button
                  className={input}
                  onClick={() => setTimeline(selected._id)}
                >
                  Full timeline
                </button>
                <a
                  className={input}
                  target="_blank"
                  rel="noopener noreferrer"
                  href={mapSearchUrl(mapTarget(selected))}
                >
                  Locate on map
                </a>
                <a
                  className={input}
                  target="_blank"
                  rel="noopener noreferrer"
                  href={directionsUrl(mapTarget(selected))}
                >
                  Directions
                </a>
                {canWrite &&
                  [
                    "REQUESTED",
                    "SCHEDULED",
                    "ASSIGNED",
                    "ON_THE_WAY",
                    "ARRIVED",
                  ].includes(selected.status) && (
                    <button
                      className={input}
                      onClick={() => setCancelReason("Customer request")}
                    >
                      Cancel Pickup
                    </button>
                  )}
              </div>
              {cancelReason && (
                <section className="rounded border p-3">
                  <select
                    aria-label="Cancellation reason"
                    className={input}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                  >
                    {[
                      "Customer request",
                      "Duplicate request",
                      "Address inaccessible",
                      "Outside service area",
                      "Unable to fulfill",
                      "Other",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <textarea
                    aria-label="Cancellation remarks"
                    className={input + " mt-2 block w-full"}
                    maxLength={300}
                    placeholder="Remarks"
                    value={cancelRemarks}
                    onChange={(e) => setCancelRemarks(e.target.value)}
                  />
                  <button
                    disabled={busy}
                    className="mt-2 rounded bg-red-700 px-3 py-2 text-white"
                    onClick={() => void cancel()}
                  >
                    Confirm cancellation
                  </button>
                </section>
              )}
            </div>
          </DialogSurface>
        </div>
      )}
      {assignOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-3">
          <DialogSurface
            label="Assign Pickup"
            onClose={() => setAssignOpen(false)}
            className="max-h-[95vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5"
          >
            <header className="flex justify-between">
              <h2 className="text-lg font-bold">Assign Pickup</h2>
              <button
                onClick={() => setAssignOpen(false)}
                aria-label="Close assignment"
              >
                ✕
              </button>
            </header>
            <div className="mt-4 space-y-3 text-sm">
              <label className="block">
                Search unassigned pickups
                <input
                  aria-label="Search assignment pickups"
                  className={input + " mt-1 w-full"}
                  placeholder="Pickup ID, customer or address"
                  value={assignmentSearch}
                  onChange={(e) => setAssignmentSearch(e.target.value)}
                />
              </label>
              {assignmentOptionsError && (
                <p role="alert" className="text-red-700">
                  {assignmentOptionsError}
                </p>
              )}
              <label className="block">
                Pickup
                <select
                  aria-label="Pickup to assign"
                  className={input + " mt-1 w-full"}
                  value={pickupId}
                  onChange={(e) => {
                    setPickupId(e.target.value);
                    setStaffId("");
                    setVehicleId("");
                    setAssignmentNotes("");
                    setManualOptionsLoading(Boolean(e.target.value));
                    setManualOptionsError("");
                    setStaff([]);
                    setFleet([]);
                  }}
                >
                  <option value="">Select unassigned pickup</option>
                  {[
                    ...assignmentOptions,
                    ...(selectedForAssignment &&
                    !assignmentOptions.some(
                      (option) => option._id === selectedForAssignment._id,
                    )
                      ? [selectedForAssignment]
                      : []),
                  ]
                    .filter(
                      (r) =>
                        ["REQUESTED", "SCHEDULED"].includes(r.status) &&
                        !r.assignment?.employeeProfileId,
                    )
                    .map((r) => (
                      <option key={r._id} value={r._id}>
                        {r.pickupCode} · {r.customerName} · {r.scheduledDate}
                      </option>
                    ))}
                </select>
              </label>
              {selectedForAssignment && (
                <p className="rounded bg-emerald-50 p-3">
                  {selectedForAssignment.pickupCode} ·{" "}
                  {selectedForAssignment.customerName} ·{" "}
                  {address(selectedForAssignment)} ·{" "}
                  {selectedForAssignment.locationName} ·{" "}
                  {selectedForAssignment.scheduledDate}{" "}
                  {selectedForAssignment.timeSlotSnapshot?.displayLabel} ·{" "}
                  {material(selectedForAssignment)}
                </p>
              )}
              <label className="block">
                Employee · all Service Locations
                <input aria-label="Search eligible employees" className={input + " mt-1 w-full"} placeholder="Search by name or employee ID" value={employeeSearch} onChange={(e) => setEmployeeSearch(e.target.value)} />
                <select
                  aria-label="Assignment employee"
                  className={input + " mt-1 w-full"}
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                >
                  <option value="">Select employee</option>
                  {staff
                    .filter(
                    (s) =>
                      `${s.name} ${s.code}`.toLowerCase().includes(employeeSearch.toLowerCase()),
                    )
                    .map((s) => (
                      <option key={s.id} value={s.id} disabled={!s.eligible}>
                        {s.name} | {s.code} | {s.designation || "Collection Executive"} | {s.onDuty ? "ON DUTY" : "OFF DUTY"}{s.reason ? ` — ${s.reason}` : ""}
                      </option>
                    ))}
                </select>
              </label>
              {!manualOptionsLoading && !manualOptionsError && staff.length === 0 && (
                <p className="text-xs text-amber-800">No employee profiles are available. <a className="font-semibold underline" href="/workforce">Open Employee Management</a>.</p>
              )}
              {!manualOptionsLoading && !manualOptionsError && staff.length > 0 && !staff.some((s) => s.eligible) && <p className="text-xs text-amber-800">No employee is currently eligible. Unavailable employees remain visible with their reason.</p>}
              <label className="block">
                Vehicle
                <input aria-label="Search assignment vehicles" className={input + " mt-1 w-full"} placeholder="Search vehicle ID, name or type" value={vehicleSearch} onChange={(e) => setVehicleSearch(e.target.value)} />
                <select
                  aria-label="Assignment vehicle"
                  className={input + " mt-1 w-full"}
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                >
                  <option value="">Select vehicle</option>
                  {fleet.filter((v) =>
                    `${v.registrationNumber} ${v.vehicleType} ${v.name}`.toLowerCase().includes(vehicleSearch.toLowerCase()),
                  ).map((v) => (
                    <option key={v.id} value={v.id} disabled={!v.eligible || v.status !== "ACTIVE"}>
                      {v.registrationNumber} | {v.name} | {v.vehicleType} | {v.capacityKg} kg{v.reason ? ` — ${v.reason}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              {!manualOptionsLoading && !manualOptionsError && fleet.length === 0 && (
                <p className="text-xs text-amber-800">No vehicles are registered. {admin?.role === "SUPER_ADMIN" || admin?.role === "DISPATCHER" ? <a className="font-semibold underline" href="/fleet">Open Vehicle Management</a> : "Ask an authorized Fleet Dispatcher to register an eligible vehicle."}</p>
              )}
              {!manualOptionsLoading && !manualOptionsError && fleet.length > 0 && !fleet.some((v) => v.eligible) && <p className="text-xs text-amber-800">No vehicle is currently eligible for this pickup. Unavailable vehicles remain visible with their reason.</p>}
              <label className="block">Assignment notes (optional)<textarea aria-label="Assignment notes" maxLength={300} rows={2} className={input + " mt-1 w-full"} value={assignmentNotes} onChange={(e) => setAssignmentNotes(e.target.value)} placeholder="Short operational note" /></label>
              {manualOptionsLoading && <p role="status" className="text-xs text-slate-600">Loading organization-wide employee and vehicle options…</p>}
              {manualOptionsError && <p role="alert" className="text-sm text-red-700">{manualOptionsError}</p>}
              <p role="status" className="text-xs text-slate-600">
                {assignError ||
                  reason ||
                  "Ready to assign through the existing validated backend workflow."}
              </p>
              <div className="flex justify-end gap-2">
                <button className={input} onClick={() => setAssignOpen(false)}>
                  Close
                </button>
                <button
                  disabled={Boolean(reason)}
                  className="rounded bg-[#1B5E3A] px-4 py-2 font-bold text-white disabled:bg-slate-300"
                  onClick={() => void submit()}
                >
                  Assign Pickup
                </button>
              </div>
            </div>
          </DialogSurface>
        </div>
      )}
      {timeline && (
        <PickupActivityTimelineModal
          pickupId={timeline}
          onClose={() => setTimeline("")}
        />
      )}
    </div>
  );
}
