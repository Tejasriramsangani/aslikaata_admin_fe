"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { adminApiClient } from "../../lib/api-client";
import { useAdminAuth } from "../../context/AdminAuthContext";
interface Row {
  _id: string;
  pickupCode: string;
  status: string;
  scheduledDate: string;
  timeSlotSnapshot?: { displayLabel: string };
  addressSnapshot?: { line1: string; city: string };
  assignment?: { employeeName: string; vehicleNumber: string };
  preparation?: { remarks?: string };
}
export function DashboardPickupRecords({
  location,
  status,
}: {
  location: string;
  status: string;
}) {
  const { admin } = useAdminAuth();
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
          `/admin/dashboard/records?location=${encodeURIComponent(location)}&status=${encodeURIComponent(status)}&page=${page}`,
        )
        .then((r) => {
          if (!active) return;
          if (r.success && r.data) setData(r.data);
          else setError(r.error || "Records unavailable.");
        })
        .catch(() => {
          if (active) setError("Records unavailable.");
        });
    });
    return () => {
      active = false;
    };
  }, [location, status, page, retry]);
  return (
    <div className="space-y-4 p-5">
      <div className="flex justify-between">
        <div>
          <h1 className="text-xl font-bold">Pickup Management · Overview</h1>
          <p className="mt-1 text-xs text-slate-500">
            Dashboard action records · {status.replaceAll("_", " ")} · current
            snapshot
          </p>
        </div>
        <Link href="/" className="text-sm text-emerald-800 underline">
          Dashboard
        </Link>
      </div>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button className="underline" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : !data ? (
        <p role="status">Loading records…</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50">
                <tr>
                  {[
                    "Pickup",
                    "Status",
                    "Schedule",
                    "Address",
                    "Employee / vehicle",
                    "Remarks",
                  ].map((x) => (
                    <th key={x} className="p-3">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r._id} className="border-t">
                    <td className="p-3 font-semibold">
                      {r.pickupCode}
                      {['SUPER_ADMIN', 'DISPATCHER'].includes(admin?.role || '') && ['REQUESTED', 'SCHEDULED'].includes(r.status) && <Link className="mt-2 block text-emerald-800 underline" href={`/dispatch?pickup=${encodeURIComponent(r.pickupCode)}&date=${encodeURIComponent(r.scheduledDate)}`}>Open Dispatch</Link>}
                    </td>
                    <td className="p-3">{r.status}</td>
                    <td className="p-3">
                      {r.scheduledDate}
                      <br />
                      {r.timeSlotSnapshot?.displayLabel}
                    </td>
                    <td className="p-3">
                      {r.addressSnapshot?.line1}, {r.addressSnapshot?.city}
                    </td>
                    <td className="p-3">
                      {r.assignment?.employeeName || "Unassigned"}
                      <br />
                      {r.assignment?.vehicleNumber}
                    </td>
                    <td className="p-3">{r.preparation?.remarks || "—"}</td>
                  </tr>
                ))}
                {!data.items.length && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center">
                      No records match this action.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <footer className="flex items-center justify-between text-xs">
            <span>{data.total} records</span>
            <div className="flex items-center gap-3">
              <button
                disabled={page <= 1}
                onClick={() => setPage((n) => n - 1)}
                className="rounded border px-3 py-2 disabled:opacity-40"
              >
                Previous
              </button>
              <span>Page {page}</span>
              <button
                disabled={page * 20 >= data.total}
                onClick={() => setPage((n) => n + 1)}
                className="rounded border px-3 py-2 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </footer>
        </>
      )}
      <Link
        href="/pickups"
        className="inline-block text-xs text-emerald-800 underline"
      >
        Open full pickup management, search and actions
      </Link>
    </div>
  );
}
