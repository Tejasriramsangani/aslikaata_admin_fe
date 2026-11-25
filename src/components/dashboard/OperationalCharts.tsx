"use client";
type Row = { label: string; value: number };
export function SettlementTrend({
  rows,
  from,
  to,
  format,
}: {
  rows: Row[];
  from: string;
  to: string;
  format: (n: number) => string;
}) {
  if (!rows.length)
    return (
      <p className="text-xs text-slate-500">
        No completed customer settlements in this period.
      </p>
    );
  const days: Row[] = [];
  for (
    let d = new Date(from + "T00:00:00Z");
    d <= new Date(to + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const label = d.toISOString().slice(0, 10);
    days.push({
      label,
      value: rows.find((r) => r.label === label)?.value || 0,
    });
  }
  const max = Math.max(...days.map((r) => r.value), 1);
  const x = (i: number) =>
    days.length === 1 ? 160 : 12 + (i / (days.length - 1)) * 296;
  const y = (n: number) => 85 - (n / max) * 70;
  return (
    <div className="mt-3 border-t pt-3">
      <p className="text-xs font-semibold">Customer settlement trend</p>
      <p className="mt-1 text-[10px] text-slate-500">
        Daily paid amount · scale {format(0)}–{format(max)}
      </p>
      <svg
        viewBox="0 0 320 108"
        role="img"
        aria-label="Daily completed customer settlement amounts"
        className="mt-1 h-28 w-full"
      >
        <line x1="12" y1="85" x2="308" y2="85" stroke="#e2e8f0" />
        <polyline
          fill="none"
          stroke="#1B5E3A"
          strokeWidth="2"
          points={days.map((r, i) => `${x(i)},${y(r.value)}`).join(" ")}
        />
        {days.map((r, i) => (
          <circle
            key={r.label}
            tabIndex={0}
            aria-label={`${r.label}: ${format(r.value)}`}
            cx={x(i)}
            cy={y(r.value)}
            r={days.length > 60 ? 1.5 : 3}
            fill="#1B5E3A"
          >
            <title>
              {r.label}: {format(r.value)}
            </title>
          </circle>
        ))}
        <text x="12" y="103" fontSize="9" fill="#64748b">
          {from.slice(5)}
        </text>
        <text x="308" y="103" textAnchor="end" fontSize="9" fill="#64748b">
          {to.slice(5)}
        </text>
      </svg>
    </div>
  );
}
export function MovementChart({
  received,
  dispatched,
}: {
  received: Row[];
  dispatched: Row[];
}) {
  const days = [
    ...new Set([...received, ...dispatched].map((r) => r.label)),
  ].sort();
  const max = Math.max(
    ...received.map((r) => r.value),
    ...dispatched.map((r) => r.value),
    1,
  );
  if (!days.length)
    return (
      <p className="rounded bg-slate-50 p-3 text-xs text-slate-500">
        No verified stock movements in this date range.
      </p>
    );
  return (
    <>
      <div className="mb-2 flex gap-3 text-[11px]">
        <span>■ Received (kg)</span>
        <span className="text-amber-800">▨ Dispatched (kg)</span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex h-36 min-w-full items-end gap-3 border-b border-slate-200 pb-5">
          {days.map((day) => {
            const a = received.find((r) => r.label === day)?.value || 0;
            const b = dispatched.find((r) => r.label === day)?.value || 0;
            return (
              <div
                key={day}
                tabIndex={0}
                title={`${day}: received ${a} kg; dispatched ${b} kg`}
                aria-label={`${day}: received ${a} kg; dispatched ${b} kg`}
                className="relative flex h-full min-w-10 flex-1 items-end justify-center gap-1"
              >
                <div
                  className="w-3 rounded-t bg-[#1B5E3A]"
                  style={{ height: `${(a / max) * 100}%` }}
                />
                <div
                  className="w-3 rounded-t bg-[#FFC615]"
                  style={{ height: `${(b / max) * 100}%` }}
                />
                <span className="absolute -bottom-4 whitespace-nowrap text-[9px] text-slate-500">
                  {day.slice(5)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-[10px] text-slate-500">
        Weight scale 0–{max.toLocaleString("en-IN")} kg · hover or focus for
        values
      </p>
    </>
  );
}
export function StatusDonut({ rows: sourceRows }: { rows: Row[] }) {
  const rows = [
    "Available",
    "Busy / at capacity",
    "Offline / off duty",
  ].flatMap((label) => sourceRows.filter((r) => r.label === label));
  const total = rows.reduce((n, r) => n + r.value, 0);
  const colors = rows.map((r) =>
    r.label === "Available"
      ? "#1B5E3A"
      : r.label === "Busy / at capacity"
        ? "#FFC615"
        : "#94a3b8",
  );
  if (!total)
    return (
      <p className="rounded bg-slate-50 p-3 text-xs text-slate-500">
        No approved employees are allocated to this Service Location.
      </p>
    );
  const segments = rows.map((r, i) => {
    const start =
      (rows.slice(0, i).reduce((n, x) => n + x.value, 0) / total) * 100;
    const offset = start + (r.value / total) * 100;
    return `${colors[i % colors.length]} ${start}% ${offset}%`;
  });
  return (
    <div className="flex items-center gap-4">
      <div
        role="img"
        aria-label={rows.map((r) => `${r.label}: ${r.value}`).join(", ")}
        className="grid size-24 shrink-0 place-items-center rounded-full"
        style={{ background: `conic-gradient(${segments.join(",")})` }}
      >
        <div className="grid size-16 place-items-center rounded-full bg-white text-lg font-bold">
          {total}
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2 text-xs">
        {rows.map((r, i) => (
          <li key={r.label} className="flex justify-between gap-2">
            <span>
              <span
                className="mr-1 inline-block size-2 rounded-sm"
                style={{ background: colors[i % colors.length] }}
              />
              {r.label}
            </span>
            <strong>{r.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
