"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import {
  CalendarDays,
  Check,
  Clock3,
  Copy,
  MapPin,
  MessageSquareText,
  PackageCheck,
  Phone,
  Truck,
  UserRound,
  Wrench,
} from "lucide-react";
import { adminApiClient } from "../../lib/api-client";
import { useAdminAuth } from "../../context/AdminAuthContext";
import { useAdminNav } from "../../context/AdminNavContext";
import { DialogSurface, StatusBadge } from "../ui";
import { PickupActivityTimelineModal } from "./PickupActivityTimelineModal";
import { PickupEvidenceDetailsSection } from "./PickupEvidenceDetailsSection";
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
  selectedScrapTypes?: string[];
  selectedScrapTypeNames?: string[];
  selectedScrapTypeSnapshots?: Array<{
    id?: string;
    code: string;
    name: string;
    imageUrl?: string | null;
    fallbackEmoji?: string;
    mappedProductIds?: string[];
  }>;
  estimatedWeightSnapshot?: { displayLabel?: string; maxGrams?: number };
  assignment?: {
    employeeProfileId?: string;
    employeeName?: string;
    employeeCode?: string;
    employeePhone?: string;
    employeePhotoUrl?: string | null;
    vehicleNumber?: string;
    vehicleType?: string;
    assignedAt?: string;
    notes?: string;
  };
  totals?: { netWeightGrams?: number; totalPieceCount?: number; totalAmount?: number };
  preparation?: { tools?: string[]; remarks?: string };
  closure?: { reason?: string; notes?: string };
  timestamps?: Record<string, string>;
  items?: Array<{
    lineItemId?: string | null;
    productId?: string | null;
    isCustom?: boolean;
    categoryName?: string | null;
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
  reviewSnapshots?: Array<{
    revisionVersion?: number;
    summaryVersion?: number;
    savedAt?: string;
    totals?: { netWeightGrams?: number; totalPieceCount?: number; totalAmount?: number };
    items?: Array<{ lineItemId?: string; productName?: string; unit?: string; pieceCount?: number; netWeightGrams?: number; amount?: number }>;
  }>;
  settlementPreference?: string;
  customerUpiId?: string | null;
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
const scheduledDateLabel = (value?: string) => {
  if (!value) return "Schedule pending";
  const date = new Date(`${value}T00:00:00+05:30`);
  return Number.isNaN(date.getTime())
    ? "Schedule pending"
    : date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "2-digit", month: "short", year: "numeric" });
};
const initials = (name?: string) => name?.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?";
const pendingOrRecorded = (value: string | null | undefined, pending: boolean) =>
  value || (pending ? "Pending collection" : "Not recorded");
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
const QUICK_SCRAP_TYPE_LABELS: Record<string, string> = {
  paper_cardboard_plastic: "Paper / Cardboard / Plastic",
  small_appliances: "Small Appliances",
  iron: "Iron",
  fridge_washing_microwave: "Fridge / Washing Machine / Microwave",
  aluminium_copper_brass: "Aluminium / Copper / Brass",
  bike_scooter_car: "Bike / Scooter / Car",
  stainless_steel: "Stainless Steel",
  clothes_glass: "Clothes / Glass",
  ac: "AC",
  laptop_cpu: "Laptop / CPU",
  water_taps: "Water Taps",
  inverter_battery: "Inverter Battery",
  others: "Others",
};

const scrapTypeList = (
  r: Row,
): string[] => {
  if (Array.isArray(r.selectedScrapTypeNames) && r.selectedScrapTypeNames.length > 0) {
    return r.selectedScrapTypeNames.filter(Boolean);
  }
  if (Array.isArray(r.selectedScrapTypeSnapshots) && r.selectedScrapTypeSnapshots.length > 0) {
    return r.selectedScrapTypeSnapshots.map((s) => s.name || QUICK_SCRAP_TYPE_LABELS[s.code] || "Saved selection (label unavailable)");
  }
  if (Array.isArray(r.selectedScrapTypes) && r.selectedScrapTypes.length > 0) {
    return r.selectedScrapTypes.map((id) => QUICK_SCRAP_TYPE_LABELS[id] || "Saved selection (label unavailable)");
  }
  const legacy = (r.categoryNames?.length ? r.categoryNames : r.categories)
    ?.map((c) => (typeof c === "string" ? c : c.name))
    .filter((v): v is string => Boolean(v));
  return legacy || [];
};

const scrapTypeChipData = (
  r: Row,
): Array<{ key: string; name: string; imageUrl?: string | null; fallbackEmoji?: string }> => {
  if (Array.isArray(r.selectedScrapTypeSnapshots) && r.selectedScrapTypeSnapshots.length > 0) {
    return r.selectedScrapTypeSnapshots.map((s) => ({
      key: s.code,
      name: s.name || QUICK_SCRAP_TYPE_LABELS[s.code] || "Saved selection (label unavailable)",
      imageUrl: s.imageUrl,
      fallbackEmoji: s.fallbackEmoji,
    }));
  }
  return scrapTypeList(r).map((name) => ({ key: name, name }));
};

const material = (r: Row) => scrapTypeList(r).join("\n") || "Not recorded";
const input = "rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs";

function DetailField({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <div className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
    <dt className="text-xs font-medium text-slate-500">{label}</dt>
    <dd className="mt-1 break-words text-sm font-medium text-slate-900">{children || "Not recorded"}</dd>
  </div>;
}

function DetailSection({ title, icon, children, id }: { title: string; icon?: ReactNode; children: ReactNode; id?: string }) {
  return <section id={id} className="rounded-xl border border-[#E3E7E4] bg-white p-4 sm:p-5">
    <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
      {icon && <span className="text-[#1B5E3A]">{icon}</span>}{title}
    </h3>
    <div className="mt-4">{children}</div>
  </section>;
}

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
  useEffect(() => {
    const onRefresh = () => setTick((n) => n + 1);
    const onVisible = () => {
      if (document.visibilityState === "visible") setTick((n) => n + 1);
    };
    window.addEventListener("aslikaata:admin-refresh", onRefresh);
    window.addEventListener("online", onRefresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("aslikaata:admin-refresh", onRefresh);
      window.removeEventListener("online", onRefresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const [evidenceResult, setEvidenceResult] = useState<{ requestKey: string; items: Record<string, { customerPhotoCount: number; verifiedEmployeeLineCount: number; purchasedLineCount: number; evidenceStatus: string; applicabilityStatus: string }> }>({ requestKey: "", items: {} });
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
  const [copiedUpi, setCopiedUpi] = useState(false);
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
  const [rescheduleTarget, setRescheduleTarget] = useState<Row | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlotId, setRescheduleSlotId] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [rescheduleSlots, setRescheduleSlots] = useState<Array<{ id: string; displayLabel: string }>>([]);
  const [rescheduleBusy, setRescheduleBusy] = useState(false);
  const [rescheduleError, setRescheduleError] = useState("");
  const [rescheduleSuccess, setRescheduleSuccess] = useState("");
  const canReschedule = (status: string) => ["REQUESTED", "SCHEDULED", "ASSIGNED", "ON_THE_WAY"].includes(status);
  const todayIstDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  async function openReschedule(r: Row) {
    setRescheduleTarget(r);
    setRescheduleDate(r.scheduledDate || todayIstDate());
    setRescheduleSlotId(r.timeSlotId || "");
    setRescheduleReason("");
    setRescheduleError("");
    const slotsRes = await adminApiClient.get<Array<{ id?: string; _id?: string; displayLabel?: string; label?: string }>>("/catalog/slots");
    if (slotsRes.success && Array.isArray(slotsRes.data)) {
      const normalized = slotsRes.data
        .map((s) => ({ id: String(s.id || s._id || ""), displayLabel: s.displayLabel || s.label || String(s.id || s._id || "") }))
        .filter((s) => s.id);
      setRescheduleSlots(normalized);
      if (!r.timeSlotId && normalized.length > 0) setRescheduleSlotId(normalized[0].id);
    }
  }
  async function submitReschedule() {
    if (!rescheduleTarget || !rescheduleDate || !rescheduleSlotId) return;
    setRescheduleBusy(true);
    setRescheduleError("");
    const res = await adminApiClient.patch<Row>(`/admin/pickups/${encodeURIComponent(rescheduleTarget._id)}/reschedule`, {
      scheduledDate: rescheduleDate,
      timeSlotId: rescheduleSlotId,
      reason: rescheduleReason.trim() || "Rescheduled by Admin",
    });
    setRescheduleBusy(false);
    if (!res.success) {
      setRescheduleError(res.error || "Unable to reschedule pickup.");
      return;
    }
    const targetCode = rescheduleTarget.pickupCode;
    setRescheduleTarget(null);
    setRescheduleSuccess(`Pickup ${targetCode} rescheduled to ${rescheduleDate}.`);
    setTick((n) => n + 1);
    if (selected && selected._id === rescheduleTarget._id && res.data) {
      setSelected({ ...selected, ...res.data });
    }
  }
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
  const visiblePickupIds = visibleData?.items.map((item) => item._id).join(",") || "";
  const evidenceRequestKey = `${visiblePickupIds}:${tick}`;
  const evidenceMap = evidenceResult.requestKey === evidenceRequestKey ? evidenceResult.items : {};
  useEffect(() => {
    let cancelled = false;
    if (!visiblePickupIds) return;
    void adminApiClient.get<{ items: Array<{ pickupId: string; customerPhotoCount: number; verifiedEmployeeLineCount: number; purchasedLineCount: number; evidenceStatus: string; applicabilityStatus: string }> }>(`/admin/pickups/evidence/batch?pickupIds=${encodeURIComponent(visiblePickupIds)}`).then((res) => {
      if (cancelled) return;
      if (!res.success || !res.data?.items) {
        setEvidenceResult({ requestKey: evidenceRequestKey, items: {} });
        return;
      }
      const next: Record<string, { customerPhotoCount: number; verifiedEmployeeLineCount: number; purchasedLineCount: number; evidenceStatus: string; applicabilityStatus: string }> = {};
      for (const item of res.data.items) next[item.pickupId] = item;
      setEvidenceResult({ requestKey: evidenceRequestKey, items: next });
    }).catch(() => {
      if (!cancelled) setEvidenceResult({ requestKey: evidenceRequestKey, items: {} });
    });
    return () => { cancelled = true; };
  }, [visiblePickupIds, evidenceRequestKey]);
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
    const onPaymentDetailsChanged = (event: globalThis.Event) => {
      const pickupId = (event as unknown as CustomEvent<{ pickupId?: string }>).detail?.pickupId;
      if (!pickupId) return;
      setTick((current) => current + 1);
      if (selected?._id !== pickupId) return;
      void adminApiClient.get<Row>(`/pickups/${encodeURIComponent(pickupId)}`).then((response) => {
        if (response.success) setSelected((current) => current?._id === pickupId ? { ...current, ...response.data } : current);
      });
    };
    window.addEventListener('aslikaata:pickup-payment-details-changed', onPaymentDetailsChanged);
    return () => window.removeEventListener('aslikaata:pickup-payment-details-changed', onPaymentDetailsChanged);
  }, [selected?._id]);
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
      {rescheduleSuccess && (
        <p role="status" className="rounded bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center justify-between">
          <span>{rescheduleSuccess}</span>
          <button className="text-xs underline" onClick={() => setRescheduleSuccess("")}>Dismiss</button>
        </p>
      )}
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
                <div><span className="block text-slate-500">Scrap / estimate</span><span className="whitespace-pre-line">{material(r)}</span><span className="mt-1 block text-slate-500">{r.estimatedWeightSnapshot?.displayLabel || "Estimate unavailable"}</span></div>
                <div><span className="block text-slate-500">Employee / vehicle</span><span>{r.assignment?.employeeName || "Unassigned"} · {r.assignment?.vehicleNumber || "No vehicle"}</span></div>
                <div><span className="block text-slate-500">Service Location</span><span>{r.locationName || "Not recorded"}</span></div>
              </div>
              <div className="flex gap-4 border-t pt-2 text-xs font-semibold">
                <button className="text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View details</button>
                {canWrite && ["REQUESTED", "SCHEDULED"].includes(r.status) && !r.assignment?.employeeProfileId && <button className="text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openAssignment(r); }}>Assign pickup</button>}
                {canWrite && canReschedule(r.status) && <button className="text-amber-800 underline" onClick={(e) => { e.stopPropagation(); void openReschedule(r); }}>Reschedule Pickup</button>}
                {r.assignment?.employeeProfileId && <button className="text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View assignment</button>}
              </div>
            </article>
          ))}
          {!visibleLoading && !visibleData?.items.length && <p className="p-8 text-center text-slate-500">No pickups match these filters.</p>}
        </div>
        <table className="hidden w-full table-fixed text-left text-xs md:table">
          <colgroup><col className="w-[21%]"/><col className="w-[17%]"/><col className="w-[19%]"/><col className="w-[19%]"/><col className="w-[12%]"/><col className="w-[12%]"/></colgroup>
          <thead className="bg-slate-50"><tr>{["Pickup / customer", "Scheduled", "Scrap / estimate", "Employee / vehicle", "Status", "Evidence", "Actions"].map((h) => <th key={h} className="p-3 font-bold">{h}</th>)}</tr></thead>
          <tbody>
            {visibleData?.items.map((r) => (
              <tr key={r._id} className="cursor-pointer border-t align-top hover:bg-emerald-50/30" onClick={() => void openDetails(r)}>
                <td className="p-3"><button className="font-bold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>{r.pickupCode}</button><p className="mt-1 break-words font-semibold">{r.customerName}</p><p className="text-slate-500">{r.customerPhone || "Contact unavailable"}</p><p className="mt-1 text-[11px] text-slate-500">{r.locationName}</p></td>
                <td className="p-3"><strong>{r.scheduledDate || "Date pending"}</strong><p className="mt-1 text-slate-600">{r.timeSlotSnapshot?.displayLabel || "Time pending"}</p><p className="mt-1 text-[11px] text-slate-500">Requested {fmt(r.timestamps?.requestedAt || r.createdAt)}</p></td>
                <td className="p-3"><p className="break-words whitespace-pre-line">{material(r)}</p><p className="mt-1 text-slate-500">{r.estimatedWeightSnapshot?.displayLabel || "Estimate unavailable"}</p></td>
                <td className="p-3"><p className="break-words">{r.assignment?.employeeName || "Unassigned"}</p><p className="mt-1 text-slate-500">{r.assignment?.vehicleNumber || "No vehicle assigned"}</p></td>
                <td className="p-3"><StatusBadge status={r.status}>{statusLabel(r.status)}</StatusBadge><p className="mt-1 text-[11px] text-slate-500">{r.assignment?.employeeProfileId ? "Assigned" : "Unassigned"}</p></td>
                <td className="p-3 text-xs">{(() => { const ev = evidenceMap[r._id]; if (!ev) return <span className="text-slate-400">{evidenceResult.requestKey === evidenceRequestKey ? "Evidence unavailable" : "Loading evidence…"}</span>; return <div className="space-y-0.5"><p className="font-semibold text-slate-700">{ev.customerPhotoCount === 0 ? "No Photos" : `${ev.customerPhotoCount} Cust.`}</p><p className="text-[11px] text-slate-600">{ev.purchasedLineCount === 0 ? ev.applicabilityStatus : `${ev.verifiedEmployeeLineCount}/${ev.purchasedLineCount} Verified`}</p><span className="text-[10px] font-bold text-slate-500">{ev.evidenceStatus.replaceAll("_", " ")}</span></div>; })()}</td>
                <td className="p-3"><div className="flex flex-col items-start gap-2"><button className="font-semibold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View details</button><button className="font-semibold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View Evidence</button>{canWrite && ["REQUESTED", "SCHEDULED"].includes(r.status) && !r.assignment?.employeeProfileId && <button className="font-semibold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openAssignment(r); }}>Assign pickup</button>}{canWrite && canReschedule(r.status) && <button className="font-semibold text-amber-800 underline" onClick={(e) => { e.stopPropagation(); void openReschedule(r); }}>Reschedule Pickup</button>}{r.assignment?.employeeProfileId && <button className="font-semibold text-emerald-900 underline" onClick={(e) => { e.stopPropagation(); void openDetails(r); }}>View assignment</button>}</div></td>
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
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <DialogSurface label="Pickup details" onClose={() => setSelected(null)} className="!m-0 !max-h-full !max-w-none !overflow-hidden flex h-full min-h-0 w-full flex-col rounded-none bg-[#F5F7F5] shadow-2xl sm:w-[min(100vw,760px)] sm:rounded-l-2xl" style={{ maxHeight: "100dvh" }}>
            <header className="border-b border-slate-200 bg-white px-5 py-4 shadow-sm sm:px-7">
              <div className="flex items-start justify-between gap-4"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pickup details</p><h2 className="mt-1 truncate text-xl font-bold text-slate-950">{selected.pickupCode}</h2><div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600"><StatusBadge status={selected.status}>{statusLabel(selected.status)}</StatusBadge><span className="inline-flex items-center gap-1"><MapPin size={13} />{selected.locationName}</span></div></div><div className="flex shrink-0 items-center gap-2">{canWrite && canReschedule(selected.status) && <button className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100" onClick={() => void openReschedule(selected)}>Reschedule</button>}<button className="grid size-9 place-items-center rounded-full text-xl text-slate-500 hover:bg-slate-100" aria-label="Close pickup details" onClick={() => setSelected(null)}>×</button></div></div>
            </header>
            <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-white px-5 py-3 sm:px-7">{canWrite && ["REQUESTED", "SCHEDULED"].includes(selected.status) && !selected.assignment?.employeeProfileId && <button className="rounded-lg bg-[#1B5E3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#164d30]" onClick={() => void openAssignment(selected)}>Assign pickup</button>}<button className={input} onClick={() => setTimeline(selected._id)}>Full timeline</button>{hasPin(mapTarget(selected).latitude, mapTarget(selected).longitude) && <><a className={input} target="_blank" rel="noopener noreferrer" href={mapSearchUrl(mapTarget(selected))}>Locate on map</a><a className={input} target="_blank" rel="noopener noreferrer" href={directionsUrl(mapTarget(selected))}>Directions</a></>}</div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pb-8 sm:p-6 sm:pb-10">
              {drawerError && <p role="alert" className="text-red-700">{drawerError}</p>}
              <DetailSection title="Schedule" icon={<CalendarDays size={18} />}><div className="grid gap-4 sm:grid-cols-[1fr_1.3fr]"><div className="rounded-xl bg-[#EAF2ED] p-4"><p className="text-xs font-medium text-slate-600">Scheduled date</p><p className="mt-1 text-lg font-bold text-[#174E32]">{scheduledDateLabel(selected.scheduledDate)}</p><p className="mt-1 flex items-center gap-1 text-sm text-slate-700"><Clock3 size={14} />{selected.timeSlotSnapshot?.displayLabel || "Time not recorded"}</p></div><dl className="grid grid-cols-2 gap-4"><DetailField label="Requested">{fmt(selected.timestamps?.requestedAt)}</DetailField><DetailField label="Created">{fmt(selected.createdAt)}</DetailField><DetailField label="Last updated">{fmt(selected.updatedAt)}</DetailField><DetailField label="Service location">{selected.locationName}</DetailField></dl></div></DetailSection>
              <DetailSection title="Customer" icon={<UserRound size={18} />}><div className="flex items-start gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-full bg-[#EAF2ED] font-bold text-[#1B5E3A]">{initials(selected.customerName)}</div><div className="min-w-0 flex-1"><p className="font-semibold text-slate-950">{selected.customerName}</p><p className="mt-0.5 text-xs text-slate-500">Customer ID: {selected.customerId || "Not recorded"}</p><dl className="mt-3 grid gap-3 sm:grid-cols-2"><DetailField label="Phone">{selected.customerPhone ? <a className="inline-flex items-center gap-1 text-[#1B5E3A] hover:underline" href={`tel:${selected.customerPhone}`}><Phone size={13} />{selected.customerPhone}</a> : "Not recorded"}</DetailField><DetailField label="Address" wide>{address(selected)}</DetailField><DetailField label="Landmark">{selected.addressSnapshot?.landmark || "Not recorded"}</DetailField><DetailField label="Map pin">{hasPin(mapTarget(selected).latitude, mapTarget(selected).longitude) ? "Available" : "Not recorded"}</DetailField></dl></div></div></DetailSection>
              <DetailSection title="Scrap selection" icon={<PackageCheck size={18} />}><div className="grid grid-cols-2 gap-3"><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Pickup size</p><p className="mt-1 font-semibold">{selected.pickupSize || "Not recorded"}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Estimated weight</p><p className="mt-1 font-semibold">{selected.estimatedWeightSnapshot?.displayLabel || "Not recorded"}</p></div></div><div className="mt-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Customer-selected scrap types</p><div className="mt-2 flex flex-wrap gap-2">{scrapTypeChipData(selected).length ? scrapTypeChipData(selected).map((chip) => <span key={chip.key} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900">{chip.imageUrl ? <img src={chip.imageUrl} alt="" className="size-4 object-contain" /> : chip.fallbackEmoji || null}{chip.name}</span>) : <span className="text-sm text-slate-500">Not recorded</span>}</div></div></DetailSection>
              <DetailSection title="Assignment" icon={<Truck size={18} />}>{selected.assignment?.employeeProfileId ? <><div className="flex items-center gap-3"><div className="grid size-12 place-items-center overflow-hidden rounded-full bg-slate-100 font-bold text-slate-600">{selected.assignment.employeePhotoUrl ? <img src={selected.assignment.employeePhotoUrl} alt="" className="size-full object-cover" /> : initials(selected.assignment.employeeName)}</div><div><p className="font-semibold">{selected.assignment.employeeName || "Assigned employee"}</p><p className="text-xs text-slate-500">{selected.assignment.employeeCode || "Employee ID not recorded"}</p></div></div><dl className="mt-4 grid grid-cols-2 gap-4"><DetailField label="Employee contact">{selected.assignment.employeePhone || "Not recorded"}</DetailField><DetailField label="Vehicle">{[selected.assignment.vehicleType, selected.assignment.vehicleNumber].filter(Boolean).join(" · ") || "Not recorded"}</DetailField><DetailField label="Assigned at">{fmt(selected.assignment.assignedAt)}</DetailField><DetailField label="Assignment notes">{selected.assignment.notes || "Not recorded"}</DetailField></dl></> : <div className="rounded-lg bg-slate-50 p-4"><p className="font-medium">No employee assigned</p><p className="mt-1 text-sm text-slate-500">Assignment details will appear here after dispatch.</p></div>}</DetailSection>
              <DetailSection title="Pickup requirements" icon={<Wrench size={18} />}><dl className="grid gap-4 sm:grid-cols-2"><DetailField label="Tools requested">{selected.preparation?.tools?.length ? selected.preparation.tools.join(", ") : "None specified"}</DetailField><DetailField label="Customer notes" wide>{selected.preparation?.remarks || "None specified"}</DetailField></dl></DetailSection>
              {selected.items?.length ? <DetailSection title="Collected products" icon={<PackageCheck size={18} />}><ul className="divide-y">{selected.items.map((item, index) => {
                const isCustomItem = Boolean(item.isCustom ?? (item.productId === null || item.categoryName === "Others"));
                const categoryLabel = item.categoryName || (isCustomItem ? "Others" : null);
                const isPiece = item.unit === "PIECE" || item.pricingModel?.includes("PIECE");
                return <li key={item.lineItemId || item.productId || `${item.productName}-${index}`} className="flex flex-wrap justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{item.productName || "Material"}</p>{categoryLabel && <span className="rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[11px] font-semibold text-[#1B5E3A]">{categoryLabel}</span>}</div><p className="mt-1 text-xs text-slate-500">{isPiece ? (item.pieceCount == null ? "Piece count unavailable" : `${item.pieceCount} pcs`) : `Gross ${item.grossWeightGrams == null ? "not recorded" : `${item.grossWeightGrams / 1000} kg`} · Wastage ${item.wastageGrams == null ? "not recorded" : `${item.wastageGrams / 1000} kg`} · Net ${item.netWeightGrams == null ? "not recorded" : `${item.netWeightGrams / 1000} kg`}`} · {item.appliedUnitRatePaise != null ? `${cash(item.appliedUnitRatePaise)}/${isPiece ? "piece" : "kg"}` : item.ratePerKgSnapshot == null ? "Rate unavailable" : `${cash(item.ratePerKgSnapshot)}/kg`}</p></div><div className="text-right"><p className="text-xs text-slate-500">Line amount</p><p className="font-semibold">{cash(item.amount)}</p></div></li>;
              })}</ul><dl className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-3"><DetailField label="Actual weight">{selected.timestamps?.measuredAt && selected.totals?.netWeightGrams != null ? `${selected.totals.netWeightGrams / 1000} kg` : "Not recorded"}</DetailField>{selected.totals?.totalPieceCount ? <DetailField label="Total pieces">{selected.totals.totalPieceCount} pcs</DetailField> : null}<DetailField label="Purchase amount">{selected.timestamps?.measuredAt ? cash(selected.totals?.totalAmount) : "Not recorded"}</DetailField></dl></DetailSection> : <DetailSection title="Collection" icon={<PackageCheck size={18} />}><dl className="grid grid-cols-2 gap-4"><DetailField label="Actual weight">{selected.timestamps?.measuredAt && selected.totals?.netWeightGrams != null ? `${selected.totals.netWeightGrams / 1000} kg` : pendingOrRecorded(undefined, !["COMPLETED", "CANCELLED", "FAILED"].includes(selected.status))}</DetailField><DetailField label="Purchase amount">{selected.timestamps?.measuredAt ? cash(selected.totals?.totalAmount) : "Not recorded"}</DetailField></dl></DetailSection>}
              {selected.reviewSnapshots?.length ? <DetailSection title="Earlier collection reviews" icon={<Clock3 size={18} />}><div className="space-y-3">{selected.reviewSnapshots.map((snapshot, index) => <div key={`${snapshot.revisionVersion ?? index}-${snapshot.summaryVersion ?? index}`} className="rounded-xl border border-slate-200 bg-white p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-[#1B5E3A]">Review {snapshot.summaryVersion ?? index + 1} · revision {snapshot.revisionVersion ?? '—'}</p><p className="text-sm font-bold">{cash(snapshot.totals?.totalAmount)}</p></div><p className="mt-1 text-xs text-slate-600">{snapshot.items?.length ?? 0} lines · {((snapshot.totals?.netWeightGrams ?? 0) / 1000).toLocaleString('en-IN')} kg · {snapshot.totals?.totalPieceCount ?? 0} pcs</p><ul className="mt-2 divide-y border-t text-xs">{snapshot.items?.map((item, itemIndex) => <li key={item.lineItemId ?? itemIndex} className="flex justify-between gap-2 py-1.5"><span>{item.productName || 'Material'} · {item.unit === 'PIECE' ? `${item.pieceCount ?? 0} pcs` : `${((item.netWeightGrams ?? 0) / 1000).toLocaleString('en-IN')} kg`}</span><span className="font-semibold">{cash(item.amount)}</span></li>)}</ul></div>)}</div></DetailSection> : null}
              <PickupEvidenceDetailsSection key={selected._id} pickupId={selected._id} />
              <DetailSection title="Payment and settlement"><p>Requested payment method: <strong>{words(String(selected.settlementPreference || "CASH"))}</strong></p>{selected.settlementPreference === "UPI" && <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border bg-slate-50 p-2"><div className="min-w-0"><p className="text-xs text-slate-500">Customer UPI ID</p><p className="break-all font-semibold">{selected.customerUpiId || "Not available — customer update required"}</p></div>{selected.customerUpiId && <button type="button" aria-label={copiedUpi ? "UPI ID copied" : "Copy customer UPI ID"} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50" onClick={() => { void navigator.clipboard.writeText(selected.customerUpiId!).then(() => { setCopiedUpi(true); window.setTimeout(() => setCopiedUpi(false), 1600); }); }}>{copiedUpi ? <Check size={15} /> : <Copy size={15} />}{copiedUpi ? "Copied" : "Copy"}</button>}</div>}<p className="mt-2">{settlement ? `Settlement ${words(String(settlement.status))} · Payment ${words(String(settlement.payoutStatus || "Not recorded"))} · ${words(String(settlement.type))} · ${cash(Number(settlement.amount))} · Receipt: ${String(settlement.receiptNumber || "Not recorded")}` : "Payment status: No settlement record has been created."}</p><p className="mt-2 text-xs text-slate-500">Invoice: {invoice?.invoiceNumber || "Not recorded"}{invoice?.totalAmount != null ? ` · ${cash(invoice.totalAmount)}` : ""}{invoice?.issuedAt ? ` · Issued ${fmt(invoice.issuedAt)}` : ""}</p></DetailSection>
              <DetailSection title="Activity" icon={<MessageSquareText size={18} />}>{events.length ? <ol className="space-y-4 border-l border-slate-200 pl-4">{events.map((e) => <li key={e._id} className="relative"><span className="absolute -left-[21px] top-1 size-2.5 rounded-full bg-[#1B5E3A] ring-4 ring-white" /><p className="font-semibold">{e.displayTitle || statusLabel(e.toStatus) || words(e.eventType)}</p><p className="text-xs text-slate-500">{fmt(e.occurredAt)}{e.actor?.name || e.actor?.role || e.actorRole ? ` · ${e.actor?.name || e.actor?.role || e.actorRole}` : ""}</p>{(e.displayDescription || e.payload?.reason || e.payload?.notes) && <p className="mt-1 text-sm text-slate-600">{e.displayDescription || e.payload?.reason || e.payload?.notes}</p>}</li>)}</ol> : <p className="text-sm text-slate-500">No recorded activity.</p>}<div className="mt-4 border-t pt-3 text-xs text-slate-500">Completion verification: {selected.timestamps?.otpVerifiedAt ? `Verified · ${fmt(selected.timestamps.otpVerifiedAt)}` : "Not recorded"} · Completed: {fmt(selected.timestamps?.completedAt)}</div></DetailSection>
              {selected.closure?.reason && <DetailSection title="Closure"><p className="font-medium">{selected.closure.reason}</p>{selected.closure.notes && <p className="mt-1 text-sm text-slate-600">{selected.closure.notes}</p>}</DetailSection>}
              {canWrite && ["REQUESTED", "SCHEDULED", "ASSIGNED", "ON_THE_WAY", "ARRIVED"].includes(selected.status) && <DetailSection title="Pickup actions"><button className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50" onClick={() => setCancelReason("Customer request")}>Cancel pickup</button>{cancelReason && <div className="mt-3"><select aria-label="Cancellation reason" className={input} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>{["Customer request", "Duplicate request", "Address inaccessible", "Outside service area", "Unable to fulfill", "Other"].map((x) => <option key={x}>{x}</option>)}</select><textarea aria-label="Cancellation remarks" className={input + " mt-2 block w-full"} maxLength={300} placeholder="Remarks" value={cancelRemarks} onChange={(e) => setCancelRemarks(e.target.value)} /><button disabled={busy} className="mt-2 rounded bg-red-700 px-3 py-2 text-white" onClick={() => void cancel()}>Confirm cancellation</button></div>}</DetailSection>}
            </div>
          </DialogSurface>
        </div>
      )}      {assignOpen && (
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
                ?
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
                Employee · Vijayawada, Andhra Pradesh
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
                        {s.name} | {s.code} | {s.designation || "Collection Executive"} | {s.onDuty ? "ON DUTY" : "OFF DUTY"} | {s.dailyAssignedCount ?? 0}/{s.dailyCapacity ?? 100}{s.reason ? ` — ${s.reason}` : ""}
                      </option>
                    ))}
                </select>
              </label>
              {(() => {
                const chosenEmployee = staff.find((s) => s.id === staffId);
                if (!chosenEmployee) return null;
                return (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                  <div className="flex items-center justify-between font-medium text-slate-700">
                    <span>Assigned Pickups: {chosenEmployee.dailyAssignedCount ?? 0}/{chosenEmployee.dailyCapacity ?? 100}</span>
                    <span className={(chosenEmployee.availableCapacity ?? 100) <= 0 ? "font-bold text-red-700" : "text-emerald-800"}>
                      {(chosenEmployee.availableCapacity ?? 100) <= 0
                        ? `Daily Capacity Reached: ${chosenEmployee.dailyAssignedCount ?? 100}/${chosenEmployee.dailyCapacity ?? 100}`
                        : `Available Capacity: ${chosenEmployee.availableCapacity ?? 100}`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${(chosenEmployee.availableCapacity ?? 100) <= 0 ? "bg-red-600" : "bg-emerald-600"}`}
                      style={{ width: `${Math.min(100, Math.round(((chosenEmployee.dailyAssignedCount ?? 0) / (chosenEmployee.dailyCapacity ?? 100)) * 100))}%` }}
                    />
                  </div>
                </div>
                );
              })()}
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
      {rescheduleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !rescheduleBusy) setRescheduleTarget(null);
          }}
        >
          <DialogSurface
            label="Reschedule Pickup"
            onClose={() => !rescheduleBusy && setRescheduleTarget(null)}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"
          >
            <header className="mb-4 flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Reschedule Pickup</h2>
                <p className="text-xs text-slate-500">
                  {rescheduleTarget.pickupCode} · {rescheduleTarget.customerName}
                </p>
              </div>
              <button
                aria-label="Close reschedule modal"
                disabled={rescheduleBusy}
                onClick={() => setRescheduleTarget(null)}
              >
                ?
              </button>
            </header>
            <div className="space-y-3 text-sm">
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                <p><strong>Current Schedule:</strong> {rescheduleTarget.scheduledDate || "Not set"} · {rescheduleTarget.timeSlotSnapshot?.displayLabel || "Not set"}</p>
                <p className="mt-1"><strong>Assigned Employee:</strong> {rescheduleTarget.assignment?.employeeName || "Unassigned"}</p>
              </div>
              <label className="block">
                <span className="font-medium text-slate-700">New Pickup Date</span>
                <input
                  type="date"
                  min={todayIstDate()}
                  className={input + " mt-1 w-full"}
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="font-medium text-slate-700">Available Time Slot</span>
                <select
                  className={input + " mt-1 w-full"}
                  value={rescheduleSlotId}
                  onChange={(e) => setRescheduleSlotId(e.target.value)}
                >
                  <option value="">Select time slot</option>
                  {rescheduleSlots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.displayLabel}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-medium text-slate-700">Rescheduling Reason</span>
                <textarea
                  rows={2}
                  maxLength={300}
                  className={input + " mt-1 w-full"}
                  placeholder="Reason for rescheduling (e.g. Customer requested later slot)"
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                />
              </label>
              {rescheduleError && (
                <p role="alert" className="rounded bg-red-50 p-2.5 text-xs text-red-700">
                  {rescheduleError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  className={input}
                  disabled={rescheduleBusy}
                  onClick={() => setRescheduleTarget(null)}
                >
                  Cancel
                </button>
                <button
                  disabled={rescheduleBusy || !rescheduleDate || !rescheduleSlotId}
                  className="rounded-lg bg-[#1B5E3A] px-4 py-2 font-bold text-white disabled:bg-slate-300"
                  onClick={() => void submitReschedule()}
                >
                  {rescheduleBusy ? "Rescheduling…" : "Confirm Reschedule"}
                </button>
              </div>
            </div>
          </DialogSurface>
        </div>
      )}
    </div>
  );
}
