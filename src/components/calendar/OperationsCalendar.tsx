"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAdminNav } from "../../context/AdminNavContext";
import { useAdminAuth } from "../../context/AdminAuthContext";
import { adminApiClient } from "../../lib/api-client";
interface Pickup {
  _id: string;
  pickupCode: string;
  status: string;
  scheduledDate: string;
  timeSlotSnapshot?: { displayLabel: string };
  assignment?: { employeeName?: string };
}
interface Holiday {
  _id: string;
  name: string;
  date: string;
}
interface CalendarData {
  total: number;
  truncated: boolean;
  items: Pickup[];
  holidays: Holiday[];
  upcomingHolidays: Holiday[];
  statuses: { _id: string; count: number }[];
  location: string;
  from: string;
  to: string;
}
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function calendarDates(date: string, mode: "day" | "week" | "month") {
  const first = new Date(date + "T00:00:00Z");
  const last = new Date(first);
  if (mode === "week") {
    first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
    last.setTime(first.getTime() + 6 * 86400000);
  }
  if (mode === "month") {
    first.setUTCDate(1);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
  }
  const days: string[] = [];
  for (let d = new Date(first); d <= last; d.setUTCDate(d.getUTCDate() + 1))
    days.push(d.toISOString().slice(0, 10));
  return days;
}
export function OperationsCalendar() {
  const { admin } = useAdminAuth();
  const { selectedDivisionId, setSelectedDivisionId } = useAdminNav();
  const [initRetry, setInitRetry] = useState(0);
  const [date, setDate] = useState("");
  const [mode, setMode] = useState<"day" | "week" | "month">("month");
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([]);
  const [response, setResponse] = useState<CalendarData | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const request = useRef(0);
  useEffect(() => {
    let active = true;
    if (!admin) return;
    void adminApiClient
      .get<{ canConsolidate: boolean; items: { _id: string; name: string }[] }>(
        "/admin/dashboard/locations",
      )
      .then((r) => {
        if (!active) return;
        if (!r.success)
          throw Error(r.error || "Service Locations unavailable.");
        const list = [
          ...(r.data.canConsolidate
            ? [{ id: "all", name: "All Locations" }]
            : []),
          ...r.data.items.map((p) => ({ id: p._id, name: p.name })),
        ];
        setPlaces(list);
        let saved: { location?: string } | null = null;
        try {
          saved = JSON.parse(
            localStorage.getItem(`aslikaata-dashboard-${admin.userId}`) ||
              "null",
          );
        } catch {
          /* Storage is optional. */
        }
        const chosen = list.find((p) => p.id === saved?.location) || list[0];
        if (!chosen)
          throw Error("Your account needs a Service Location allocation.");
        setSelectedDivisionId(chosen.id);
        setDate(today());
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [admin, setSelectedDivisionId, initRetry]);
  const days = date ? calendarDates(date, mode) : [];
  const from = days[0] || "";
  const to = days.at(-1) || "";
  useEffect(() => {
    if (!from || !to || !places.length || !admin) return;
    let active = true;
    const id = ++request.current;
    void Promise.resolve().then(() => {
      if (!active) return;
      setError("");
      setResponse(null);
      try {
        localStorage.setItem(
          `aslikaata-dashboard-${admin.userId}`,
          JSON.stringify({
            ...JSON.parse(
              localStorage.getItem(`aslikaata-dashboard-${admin.userId}`) ||
                "{}",
            ),
            location: selectedDivisionId,
          }),
        );
      } catch {
        /* Storage is optional. */
      }
      void adminApiClient
        .get<CalendarData>(
          `/admin/dashboard/calendar?location=${encodeURIComponent(selectedDivisionId)}&from=${from}&to=${to}`,
        )
        .then((r) => {
          if (!active || request.current !== id) return;
          if (r.success) setResponse(r.data);
          else setError(r.error || "Calendar unavailable.");
        })
        .catch(() => {
          if (active) setError("Calendar could not be loaded.");
        });
    });
    return () => {
      active = false;
    };
  }, [admin, from, to, selectedDivisionId, places.length, refresh]);
  const data =
    response?.location === selectedDivisionId &&
    response.from === from &&
    response.to === to
      ? response
      : null;
  const count = (statuses: string[]) =>
    data?.statuses
      .filter((s) => statuses.includes(s._id))
      .reduce((n, s) => n + s.count, 0) || 0;
  function shift(direction: number) {
    const d = new Date(date + "T00:00:00Z");
    if (mode === "month") {
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + direction);
    } else d.setUTCDate(d.getUTCDate() + direction * (mode === "week" ? 7 : 1));
    setDate(d.toISOString().slice(0, 10));
  }
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Operations Calendar</h1>
          <p className="mt-1 text-xs text-slate-500">
            Pickup schedules, assignments and configured holidays
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <Link href="/" className="rounded border bg-white p-2">
            Dashboard
          </Link>
          <Link
            href="/calendar?view=planning"
            className="rounded border bg-white p-2"
          >
            Holiday & route planning
          </Link>
          <select
            aria-label="Calendar Service Location"
            value={selectedDivisionId}
            onChange={(e) => setSelectedDivisionId(e.target.value)}
            className="max-w-60 rounded border bg-white p-2"
          >
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              if (places.length) setRefresh((n) => n + 1);
              else setInitRetry((n) => n + 1);
            }}
            className="rounded border bg-white p-2"
          >
            Refresh calendar
          </button>
        </div>
      </header>
      <div className="flex gap-3 overflow-x-auto">
        {[
          ["Open pickups in view", data?.total],
          ["Requested", count(["REQUESTED"])],
          ["Scheduled", count(["SCHEDULED"])],
          ["Pending assignments", count(["REQUESTED", "SCHEDULED"])],
          [
            "Assigned / ongoing",
            count([
              "ASSIGNED",
              "ON_THE_WAY",
              "ARRIVED",
              "VERIFIED",
              "IN_PROGRESS",
              "MEASURED",
              "SUMMARY_READY",
              "CUSTOMER_CONFIRMED",
              "PAYMENT_PENDING",
            ]),
          ],
          ["Holidays in view", data?.holidays.length],
        ].map(([label, value]) => (
          <div
            key={label}
            className="min-w-36 flex-1 rounded-lg border bg-white px-3 py-2"
          >
            <p className="whitespace-nowrap text-[10px] text-slate-500">
              {label}
            </p>
            <strong className="text-xl tabular-nums">
              {data ? value : "—"}
            </strong>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <button
            disabled={!date}
            aria-label="Previous calendar period"
            className="rounded border bg-white px-3 py-2"
            onClick={() => shift(-1)}
          >
            ←
          </button>
          <input
            aria-label="Calendar focus date"
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
            className="rounded border bg-white p-2"
          />
          <button
            disabled={!date}
            aria-label="Next calendar period"
            className="rounded border bg-white px-3 py-2"
            onClick={() => shift(1)}
          >
            →
          </button>
          <button
            className="rounded border bg-white p-2"
            onClick={() => setDate(today())}
          >
            Today
          </button>
        </div>
        <div className="flex gap-1" role="group" aria-label="Calendar view">
          {(["day", "week", "month"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={mode === v}
              onClick={() => setMode(v)}
              className={`rounded border px-3 py-2 capitalize ${mode === v ? "bg-[#1B5E3A] text-white" : "bg-white"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded border border-amber-200 bg-amber-50 p-3 text-sm"
        >
          {error}
        </p>
      )}
      {!data && !error && (
        <p role="status" className="rounded bg-slate-100 p-5 text-sm">
          Loading operational schedules…
        </p>
      )}
      {data && (
        <>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <div
              className={
                mode === "day" ? "p-3" : "grid min-w-[680px] grid-cols-7"
              }
            >
              {mode !== "day" &&
                ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <div
                    key={d}
                    className="border-b bg-slate-50 p-2 text-xs font-semibold"
                  >
                    {d}
                  </div>
                ))}
              {mode === "month" &&
                Array.from(
                  {
                    length: (new Date(from + "T00:00:00Z").getUTCDay() + 6) % 7,
                  },
                  (_, i) => (
                    <div
                      key={"blank" + i}
                      className="border-b border-r bg-slate-50/40"
                    />
                  ),
                )}
              {days.map((day) => {
                const pickups = data.items.filter(
                  (p) => p.scheduledDate === day,
                );
                const holidays = data.holidays.filter((h) => h.date === day);
                return (
                  <section
                    key={day}
                    className={`min-w-0 border-b border-r p-2 ${mode === "day" ? "" : "min-h-28"} ${day === today() ? "bg-emerald-50/40" : ""}`}
                    aria-label={"Calendar day " + day}
                  >
                    <button
                      className="mb-2 text-xs font-bold text-emerald-900"
                      onClick={() => {
                        setDate(day);
                        setMode("day");
                      }}
                    >
                      {new Date(day + "T00:00:00Z").toLocaleDateString(
                        "en-IN",
                        { timeZone: "UTC", day: "numeric", month: "short" },
                      )}
                    </button>
                    {holidays.map((h) => (
                      <p
                        key={h._id}
                        className="mb-1 rounded bg-amber-100 px-1.5 py-1 text-[10px] text-amber-950"
                      >
                        {h.name}
                      </p>
                    ))}
                    {(mode === "day" ? pickups : pickups.slice(0, 3)).map(
                      (p) => (
                        <Link
                          key={p._id}
                          href={`/pickups?pickup=${encodeURIComponent(p.pickupCode)}`}
                          className="mb-1 block rounded border border-emerald-100 bg-white px-1.5 py-1.5 text-[10px] leading-relaxed focus-visible:outline-emerald-700"
                        >
                          <strong>{p.pickupCode}</strong>
                          <p>
                            {p.timeSlotSnapshot?.displayLabel ||
                              "Time not specified"}
                          </p>
                          <p>
                            {p.status.replaceAll("_", " ")} ·{" "}
                            {p.assignment?.employeeName || "Unassigned"}
                          </p>
                        </Link>
                      ),
                    )}
                    {!pickups.length && !holidays.length && (
                      <p className="text-[10px] text-slate-400">
                        No scheduled activity
                      </p>
                    )}
                    {mode !== "day" && pickups.length > 3 && (
                      <button
                        onClick={() => {
                          setDate(day);
                          setMode("day");
                        }}
                        className="text-[10px] font-semibold text-emerald-800"
                      >
                        +{pickups.length - 3} more
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
          {data.truncated && (
            <p className="text-xs text-amber-800">
              Showing the first 500 of {data.total} pickups. Select a day to
              narrow the view.
            </p>
          )}
          <section className="rounded-xl border bg-white p-3">
            <h2 className="text-sm font-bold">Upcoming holidays</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.upcomingHolidays?.length ? (
                data.upcomingHolidays.map((h) => (
                  <div
                    key={h._id}
                    className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs"
                  >
                    <strong>{h.name}</strong>
                    <p className="mt-1">{h.date}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">
                  No configured holidays in the next 30 days for this location.
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
