"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { adminApiClient } from "../../lib/api-client";
interface Row {
  _id: string;
  code: string;
  status: string;
  amount: number;
  type: string;
}
export function SettlementExceptionRecords({ location }: { location: string }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number } | null>(
    null,
  );
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setData(null);
      setError("");
      void adminApiClient
        .get<{ items: Row[]; total: number }>(
          `/admin/dashboard/settlement-exceptions?location=${encodeURIComponent(location)}&page=${page}`,
        )
        .then((r) => {
          if (!active) return;
          if (r.success) setData(r.data);
          else setError(r.error || "Settlement exceptions unavailable.");
        });
    });
    return () => {
      active = false;
    };
  }, [location, page, retry]);
  return (
    <div className="space-y-3">
      <header className="flex justify-between">
        <div>
          <h1 className="text-xl font-bold">Finance · Settlement exceptions</h1>
          <p className="mt-1 text-xs text-slate-500">
            Current pending and failed settlement records for the selected
            location
          </p>
        </div>
        <Link href="/" className="text-sm text-emerald-800 underline">
          Dashboard
        </Link>
      </header>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button className="underline" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : !data ? (
        <p role="status">Loading settlement exceptions…</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  {["Pickup", "Settlement status", "Method", "Amount"].map(
                    (x) => (
                      <th key={x} className="p-3">
                        {x}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r._id}>
                    <td className="p-3">{r.code}</td>
                    <td className="p-3">{r.status}</td>
                    <td className="p-3">{r.type}</td>
                    <td className="p-3 tabular-nums">
                      {new Intl.NumberFormat("en-IN", {
                        style: "currency",
                        currency: "INR",
                      }).format(r.amount / 100)}
                    </td>
                  </tr>
                ))}
                {!data.items.length && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-slate-500">
                      No settlement exceptions in this location.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <footer className="flex justify-between text-xs">
            <span>{data.total} records</span>
            <div className="flex gap-3">
              <button
                disabled={page <= 1}
                onClick={() => setPage((n) => n - 1)}
              >
                Previous
              </button>
              <span>{page}</span>
              <button
                disabled={page * 20 >= data.total}
                onClick={() => setPage((n) => n + 1)}
              >
                Next
              </button>
            </div>
          </footer>
        </>
      )}
      <Link
        href="/finance"
        className="inline-block text-xs text-emerald-800 underline"
      >
        Open full Finance F1 records
      </Link>
    </div>
  );
}
