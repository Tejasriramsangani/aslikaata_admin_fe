"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  RefreshCw,
  CalendarDays,
  Package,
  CheckCircle2,
  Scale,
  Wallet,
  Truck,
  Users,
  Warehouse,
  AlertCircle,
} from "lucide-react";
import { adminApiClient } from "../../lib/api-client";
import { useAdminAuth } from "../../context/AdminAuthContext";
import { useAdminNav } from "../../context/AdminNavContext";

import { canAccessPath } from "../../lib/permissions";
import {
  MovementChart,
  StatusDonut,
  SettlementTrend,
} from "./OperationalCharts";
const DashboardEmptyContext = createContext(
  "No records match this date range.",
);

type Series = { label: string; value: number }[];
interface Data {
  emptyMessage: string;
  updatedAt: string;
  from: string;
  to: string;
  location: string;
  missingOwnership: number;
  definitions: Record<string, string>;
  kpis: {
    total: number;
    completed: number;
    pending: number;
    netGrams: number;
    purchasePaise: number | null;
  };
  attention: {
    id: string;
    label: string;
    count: number;
    priority: string;
    href: string;
  }[];
  timeline: { label: string; completed: number; pending: number }[];
  customerMix: Series;
  requests: Series;
  weights: Series;
  categoryValues: Series | null;
  productivity: Series;
  missingMeasuredPickups: number;
  inventory: {
    available: boolean;
    reason: string;
    stockKg: number;
    categories: Series;
    received: Series;
    dispatched: Series;
    exceptions: Series;
    unallocatedStock: number | null;
    emptyState: string;
  };
  employees: {
    available: boolean;
    reason?: string;
    total: number;
    signedIn: number;
    distribution: Series;
    unallocated: number | null;
  };
  resale: {
    available: boolean;
    reason?: string;
    total?: number;
    series?: Series;
    definition?: string;
  };
  supplierPurchases: { available: boolean; total?: number; series?: Series };
  settlements: {
    available: boolean;
    reason?: string;
    total?: number;
    series?: Series;
  };
  events: {
    id: string;
    label: string;
    code: string;
    at: string;
    href: string;
  }[];
  alerts: {
    id: string;
    label: string;
    count: number;
    priority: string;
    href: string;
  }[];
}
const number = (n: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);
const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
function dates(preset: string): [string, string] {
  const end = today();
  const d = new Date(end + "T00:00:00Z");
  if (preset === "This Month") d.setUTCDate(1);
  else
    d.setUTCDate(
      d.getUTCDate() -
        (preset === "Last 30 Days" ? 29 : preset === "Last 7 Days" ? 6 : 0),
    );
  return [d.toISOString().slice(0, 10), end];
}
function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-3 min-w-0 break-inside-avoid rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <h2 className="text-sm font-bold text-slate-900">{title}</h2>
      {description && (
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {description}
        </p>
      )}
      <div className="mt-3">{children}</div>
    </section>
  );
}
function Empty({ text }: { text?: string }) {
  const emptyMessage = useContext(DashboardEmptyContext);
  return (
    <p className="flex min-h-12 items-center justify-center rounded-lg bg-slate-50 p-4 text-center text-xs leading-relaxed text-slate-500">
      {text || emptyMessage}
    </p>
  );
}
function Bars({
  rows,
  format = number,
  tone = "green",
}: {
  rows: Series;
  format?: (n: number) => string;
  tone?: "green" | "yellow";
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return rows.length ? (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div
          key={r.label + i}
          tabIndex={0}
          title={`${r.label}: ${format(r.value)}`}
          className="rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-emerald-700"
        >
          <div className="mb-1 flex justify-between gap-3 text-xs">
            <span className="min-w-0 break-words text-slate-600">
              {r.label}
            </span>
            <strong className="shrink-0 tabular-nums text-slate-900">
              {format(r.value)}
            </strong>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div
              className={`h-2 rounded-full ${tone === "green" ? "bg-[#1B5E3A]" : "bg-[#FFC615]"}`}
              style={{ width: `${(r.value / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  ) : (
    <Empty />
  );
}
function PickupChart({ rows }: { rows: Data["timeline"] }) {
  const max = Math.max(...rows.flatMap((r) => [r.pending, r.completed]), 1);
  if (!rows.some((r) => r.completed || r.pending)) return <Empty />;
  return (
    <>
      <div className="mb-2 flex gap-4 text-xs text-slate-600">
        <span>■ Completed by completion date</span>
        <span className="text-amber-700">▨ Open by booking date</span>
      </div>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${Math.max(360, rows.length * 28)} 175`}
          role="img"
          aria-label="Pickup counts by date"
          className="h-44 w-full"
          style={{ minWidth: Math.max(360, rows.length * 14) }}
        >
          <line
            x1="0"
            y1="140"
            x2={Math.max(360, rows.length * 28)}
            y2="140"
            stroke="#e2e8f0"
          />
          {rows.map((r, i) => {
            const x = i * Math.max(28, 360 / rows.length);
            return (
              <g
                key={r.label}
                tabIndex={0}
                aria-label={`${r.label}: ${r.completed} completed, ${r.pending} open bookings`}
              >
                <title>
                  {r.label}: {r.completed} completed; {r.pending} open bookings
                </title>
                <rect
                  x={x + 2}
                  y={140 - (r.completed / max) * 120}
                  width="9"
                  height={(r.completed / max) * 120}
                  rx="2"
                  fill="#1B5E3A"
                />
                <rect
                  x={x + 13}
                  y={140 - (r.pending / max) * 120}
                  width="9"
                  height={(r.pending / max) * 120}
                  rx="2"
                  fill="#FFC615"
                />
                {(rows.length <= 10 ||
                  i % Math.ceil(rows.length / 8) === 0) && (
                  <text x={x + 1} y="158" fontSize="9" fill="#64748b">
                    {r.label.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
          <text x="0" y="11" fontSize="10" fill="#64748b">
            Pickups · scale 0–{max}
          </text>
        </svg>
      </div>
    </>
  );
}

export function CommandDashboard() {
  const { admin } = useAdminAuth();
  const { divisions, selectedDivisionId, setSelectedDivisionId } =
    useAdminNav();
  const [authorizedPlaces, setAuthorizedPlaces] = useState<
    { id: string; name: string }[]
  >([]);
  const [preset, setPreset] = useState("Last 7 Days");
  const [range, setRange] = useState<[string, string] | null>(null);
  const [response, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const sequence = useRef(0);
  const [restored, setRestored] = useState(false);
  const [initRetry, setInitRetry] = useState(0);
  const reloadDashboard = () => {
    if (restored) setRefresh((n) => n + 1);
    else setInitRetry((n) => n + 1);
  };
  useEffect(() => {
    if (!admin) return;
    const key = `aslikaata-dashboard-${admin.userId}`;
    let active = true;
    void adminApiClient
      .get<{ canConsolidate: boolean; items: { _id: string; name: string }[] }>(
        "/admin/dashboard/locations",
      )
      .then((result) => {
        if (!active) return;
        const knownLocations =
          result.success && result.data
            ? result.data.items.map((d) => String(d._id))
            : [];
        if (!result.success || !result.data)
          throw new Error(
            result.error || "Service Locations could not be loaded.",
          );
        const options = [
          ...(result.data.canConsolidate
            ? [{ id: "all", name: "All Locations" }]
            : []),
          ...result.data.items.map((d) => ({
            id: String(d._id),
            name: d.name,
          })),
        ];
        setAuthorizedPlaces(options);
        if (!options.length) {
          setError(
            "Your account needs a Service Location allocation. Contact a Super Admin.",
          );
          setLoading(false);
          return;
        }
        try {
          const saved = JSON.parse(localStorage.getItem(key) || "null");
          if (
            saved?.location &&
            ((saved.location === "all" && result.data.canConsolidate) ||
              knownLocations.includes(saved.location))
          )
            setSelectedDivisionId(saved.location);
          else setSelectedDivisionId(options[0].id);
          if (saved?.from && saved?.to) {
            setRange([saved.from, saved.to]);
            setPreset("Custom Range");
          } else setRange(dates("Last 7 Days"));
        } catch {
          setSelectedDivisionId(options[0].id);
          setRange(dates("Last 7 Days"));
        }
        setRestored(true);
      })
      .catch((e) => {
        if (active) {
          setError(
            e instanceof Error
              ? e.message
              : "Service Locations could not be loaded.",
          );
          setLoading(false);
          setRestored(false);
        }
      });
    return () => {
      active = false;
    };
  }, [admin, setSelectedDivisionId, initRetry]);
  useEffect(() => {
    if (!admin || !restored || !range) return;
    let active = true;
    const request = ++sequence.current;
    void Promise.resolve().then(() => {
      if (!active || request !== sequence.current) return;
      setData(null);
      setLoading(true);
      setError("");
      try {
        localStorage.setItem(
          `aslikaata-dashboard-${admin.userId}`,
          JSON.stringify({
            location: selectedDivisionId,
            from: range[0],
            to: range[1],
          }),
        );
      } catch {
        /* Storage is optional. */
      }
      const params = new URLSearchParams({
        location: selectedDivisionId,
        from: range[0],
        to: range[1],
      });
      void adminApiClient
        .get<Data>("/admin/dashboard?" + params)
        .then((r) => {
          if (!active || request !== sequence.current) return;
          if (!r.success || !r.data)
            throw new Error(r.error || "Dashboard unavailable.");
          setData(r.data);
        })
        .catch((e) => {
          if (active && request === sequence.current)
            setError(e instanceof Error ? e.message : "Dashboard unavailable.");
        })
        .finally(() => {
          if (active && request === sequence.current) setLoading(false);
        });
    });
    return () => {
      active = false;
    };
  }, [admin, restored, range, selectedDivisionId, refresh]);
  const data =
    response &&
    response.location === selectedDivisionId &&
    response.from === range?.[0] &&
    response.to === range?.[1]
      ? response
      : null;
  const locationName =
    divisions.find((d) => d.id === selectedDivisionId)?.name ||
    "Select Service Location";
  const kpis = data
    ? [
        {
          label: "Total pickup requests",
          value: number(data.kpis.total),
          detail: "Created in selected period",
          icon: Package,
        },
        {
          label: "Completed pickups",
          value: number(data.kpis.completed),
          detail: "Completed in selected period",
          icon: CheckCircle2,
        },
        {
          label: "Pending pickups",
          value: number(data.kpis.pending),
          detail: "Open bookings from selected period",
          icon: Truck,
        },
        {
          label: "Scrap collected",
          value: number(data.kpis.netGrams / 1000) + " kg",
          detail: "Net weight · completed pickups",
          icon: Scale,
        },
        {
          label: "Scrap purchase paid",
          value:
            data.kpis.purchasePaise === null
              ? "Unavailable"
              : money(data.kpis.purchasePaise),
          detail: "Completed CASH / UPI settlements",
          icon: Wallet,
        },
        {
          label: "Available inventory",
          value: number(data.inventory.stockKg) + " kg",
          detail: "Current location-owned stock balance",
          icon: Warehouse,
        },
        {
          label: "Active employees",
          value: number(data.employees.signedIn),
          detail: "Approved, on duty and signed in",
          icon: Users,
        },
      ]
    : [];
  return (
    <DashboardEmptyContext.Provider
      value={data?.emptyMessage || "No records match this date range."}
    >
      <div className="mx-auto max-w-[1600px] space-y-4 py-1">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#1B5E3A]">
              Business command center
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
              Dashboard
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {locationName} · Operations, material and financial performance
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {canAccessPath(admin?.role, "/calendar") && (
              <Link
                className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2.5 font-semibold text-emerald-800"
                href="/calendar?view=operations"
              >
                <CalendarDays size={15} />
                Operations Calendar
              </Link>
            )}
            <select
              disabled={!restored}
              aria-label="Dashboard Service Location"
              value={selectedDivisionId}
              onChange={(e) => setSelectedDivisionId(e.target.value)}
              className="max-w-64 rounded-lg border bg-white px-3 py-2.5"
            >
              {authorizedPlaces
                .filter((d) => d.id !== "all" || admin?.role === "SUPER_ADMIN")
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id === "all" ? "All Locations" : d.name}
                  </option>
                ))}
            </select>
            <select
              disabled={!restored}
              aria-label="Date range"
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value);
                if (e.target.value !== "Custom Range")
                  setRange(dates(e.target.value));
              }}
              className="rounded-lg border bg-white px-3 py-2.5"
            >
              {[
                "Today",
                "Last 7 Days",
                "Last 30 Days",
                "This Month",
                "Custom Range",
              ].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <button
              aria-label="Refresh dashboard"
              onClick={reloadDashboard}
              className="rounded-lg border bg-white p-2.5 disabled:opacity-50"
              disabled={loading}
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
        </header>
        {preset === "Custom Range" && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <CalendarDays size={16} />
            <input
              aria-label="Start date"
              type="date"
              value={range?.[0] || ""}
              onChange={(e) =>
                setRange([e.target.value, range?.[1] || today()])
              }
              className="rounded-md border p-2"
            />
            <span>to</span>
            <input
              aria-label="End date"
              type="date"
              value={range?.[1] || ""}
              onChange={(e) =>
                setRange([range?.[0] || today(), e.target.value])
              }
              className="rounded-md border p-2"
            />
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <span>{error}</span>
            <button onClick={reloadDashboard} className="underline">
              Retry
            </button>
          </div>
        )}
        {loading && (
          <div
            role="status"
            aria-label="Loading dashboard"
            className="grid animate-pulse gap-3 sm:grid-cols-3"
          >
            <div className="h-32 rounded-xl bg-slate-200 sm:col-span-3" />
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-24 rounded-xl bg-slate-100" />
            ))}
          </div>
        )}
        {data && (
          <>
            <Panel
              title="Needs your attention"
              description="Current open work · not limited to the reporting period"
            >
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.attention.map((a) => (
                  <Link
                    key={a.id}
                    href={`${a.href}&dashboardLocation=${encodeURIComponent(selectedDivisionId)}`}
                    className="group flex items-center justify-between gap-3 rounded-lg border border-amber-100 bg-amber-50/60 p-3 focus-visible:outline-emerald-700"
                  >
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-amber-800">
                        {a.priority} priority
                      </span>
                      <p className="mt-1 text-xs font-semibold text-slate-800">
                        {a.label}
                      </p>
                    </div>
                    <strong className="text-xl tabular-nums">{a.count}</strong>
                    <ArrowUpRight size={14} />
                  </Link>
                ))}
              </div>
              {!data.attention.length && (
                <p className="flex items-center gap-2 text-sm text-[#1B5E3A]">
                  <CheckCircle2 size={17} />
                  No pending administrator actions in the supported pickup
                  checks.
                </p>
              )}
            </Panel>
            {data.missingOwnership > 0 && (
              <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertCircle size={16} className="shrink-0" />
                {number(data.missingOwnership)} historical pickups have no
                canonical location. They appear in consolidated totals, not
                individual locations.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
              {kpis.map((k) => (
                <div
                  key={k.label}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>{k.label}</span>
                    <k.icon size={15} className="shrink-0 text-[#1B5E3A]" />
                  </div>
                  <p className="mt-3 break-words text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
                    {k.value}
                  </p>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                    {k.detail}
                  </p>
                </div>
              ))}
            </div>
            <div className="columns-1 gap-3 lg:columns-2 xl:columns-3">
              <Panel
                title="Pickup performance"
                description="Independent date cohorts; completed and open series are not additive."
              >
                <PickupChart rows={data.timeline} />
              </Panel>
              <Panel
                title="Customer overview"
                description="Unique requesters: first-ever booking determines new versus returning"
              >
                <Bars rows={data.customerMix} />
              </Panel>
              <Panel
                title="Employee productivity"
                description="Completed pickups in period · historical assigned employee"
              >
                <Bars rows={data.productivity.slice(0, 5)} />
                <div className="mt-3 border-t pt-3">
                  <StatusDonut rows={data.employees.distribution} />
                  <p className="mt-2 text-[10px] text-slate-500">
                    Current duty/session/capacity state, distinct from
                    completed-pickup productivity.
                  </p>
                  {data.employees.unallocated ? (
                    <p className="mt-2 text-xs text-amber-800">
                      {data.employees.unallocated} employees need a primary
                      Service Location.
                    </p>
                  ) : null}
                </div>
              </Panel>
              <Panel
                title="Category demand mix"
                description="Share among displayed categories, not share of total pickups"
              >
                <Bars
                  rows={data.requests.map((r) => ({
                    label: r.label,
                    value: data.requests.reduce((n, x) => n + x.value, 0)
                      ? (r.value /
                          data.requests.reduce((n, x) => n + x.value, 0)) *
                        100
                      : 0,
                  }))}
                  format={(n) => number(n) + "%"}
                  tone="yellow"
                />
              </Panel>
              <Panel
                title="Collected weight by category"
                description="Measured net item weights from completed pickups"
              >
                <Bars
                  rows={data.weights}
                  format={(n) => number(n / 1000) + " kg"}
                />
                {data.missingMeasuredPickups > 0 && (
                  <p className="mt-3 text-xs text-amber-800">
                    {data.missingMeasuredPickups} completed pickups lack
                    measured items; their weight is not allocated to categories.
                  </p>
                )}
              </Panel>
              <Panel
                title="Purchase value by category"
                description="Itemized CASH/UPI purchases paid in this period, by settlement date."
              >
                {data.categoryValues ? (
                  <Bars rows={data.categoryValues} format={money} />
                ) : (
                  <Empty text="Finance access required." />
                )}
              </Panel>
              <Panel
                title="Stock received vs dispatched"
                description="Actual movement weights in the selected period"
              >
                <MovementChart
                  received={data.inventory.received}
                  dispatched={data.inventory.dispatched}
                />
              </Panel>
              <Panel
                title="Inventory by category"
                description="Current available stock, not cumulative collected weight"
              >
                {data.inventory.categories.length ? (
                  <Bars
                    rows={data.inventory.categories}
                    format={(n) => number(n) + " kg"}
                  />
                ) : (
                  <Empty text={data.inventory.reason} />
                )}
              </Panel>
              <Panel title="Inventory exceptions">
                {data.inventory.exceptions.length ? (
                  <Bars rows={data.inventory.exceptions} />
                ) : (
                  <p className="text-xs text-emerald-800">
                    No unresolved shortage reconciliations in this location.
                  </p>
                )}
                {data.inventory.exceptions.length &&
                ["SUPER_ADMIN", "YARD_MANAGER", "ACCOUNTANT"].includes(
                  admin?.role || "",
                ) ? (
                  <Link
                    className="mt-2 block text-xs font-semibold text-emerald-800 underline"
                    href={`/inward?dashboardInventory=shortages&dashboardLocation=${encodeURIComponent(selectedDivisionId)}`}
                  >
                    Review shortage records
                  </Link>
                ) : null}
                {data.inventory.unallocatedStock ? (
                  <p className="mt-2 text-xs text-amber-800">
                    {data.inventory.unallocatedStock} legacy stock records need
                    explicit location mapping.
                  </p>
                ) : null}
              </Panel>
              <Panel
                title="Financial performance"
                description={data.definitions.purchase}
              >
                {data.settlements.available ? (
                  <Bars
                    rows={[
                      {
                        label: "Customer settlements (F1)",
                        value: data.settlements.total || 0,
                      },
                      {
                        label: "Yard / B2B purchases (non-doorstep)",
                        value: data.supplierPurchases.total || 0,
                      },
                      {
                        label: "Paid-full resale invoices",
                        value: data.resale.total || 0,
                      },
                    ]}
                    format={money}
                  />
                ) : (
                  <Empty text={data.settlements.reason} />
                )}
                {data.settlements.available && (
                  <SettlementTrend
                    rows={data.settlements.series || []}
                    from={data.from}
                    to={data.to}
                    format={money}
                  />
                )}
                <p className="mt-3 text-xs text-slate-500">
                  {data.resale.definition || data.resale.reason} Settlements and
                  purchases are separate sources; no profit is inferred.
                </p>
              </Panel>
              <Panel
                title="Recent business activity"
                description="Latest five significant persisted events in this period"
              >
                {data.events.length ? (
                  <ol className="divide-y divide-slate-100">
                    {data.events.map((e) => (
                      <li
                        key={e.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold capitalize">
                            {e.label.toLowerCase()}
                          </span>
                          <p className="mt-1 text-slate-500">
                            {e.code} ·{" "}
                            {new Date(e.at).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                            })}
                          </p>
                        </div>
                        <Link
                          href={e.href}
                          aria-label={`View ${e.code}`}
                          className="rounded-md p-2 text-[#1B5E3A]"
                        >
                          <ArrowUpRight size={16} />
                        </Link>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Empty text="No recent significant business events." />
                )}
              </Panel>
              <Panel
                title="Operational alerts"
                description="Broader current warnings · separate from immediate action groups"
              >
                {data.alerts.length ? (
                  data.alerts.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs"
                    >
                      <strong>
                        {a.count} {a.label}
                      </strong>
                      <Link
                        href={`${a.href}&dashboardLocation=${encodeURIComponent(selectedDivisionId)}`}
                        className="mt-2 inline-block text-amber-900 underline"
                      >
                        Review overdue pickups
                      </Link>
                    </div>
                  ))
                ) : (
                  <Empty text="No overdue pickups in this location." />
                )}
              </Panel>
            </div>
            <footer className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Updated{" "}
                {new Date(data.updatedAt).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST
              </span>
              <span>
                Period metrics use IST date boundaries · current snapshots are
                marked
              </span>
            </footer>
          </>
        )}
      </div>
    </DashboardEmptyContext.Provider>
  );
}
