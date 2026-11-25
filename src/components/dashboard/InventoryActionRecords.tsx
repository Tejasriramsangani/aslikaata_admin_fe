"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { adminApiClient } from "../../lib/api-client";
import { useAdminNav } from "../../context/AdminNavContext";
interface RecordRow {
  _id: string;
  voucherNumber?: string;
  gatePassNumber?: string;
  vehicleReg?: string;
  date?: string;
  createdAt?: string;
  status?: string;
  categoryName?: string;
  productName?: string;
  currentTonnageKg?: number;
  totalNetKg?: number;
  dispatchedWeightKg?: number;
  physicalYardScaleKg?: number;
  weightVarianceKg?: number;
}
export function InventoryActionRecords({
  location,
  kind,
}: {
  location: string;
  kind: string;
}) {
  const { setSelectedDivisionId } = useAdminNav();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{
    items: RecordRow[];
    total: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setData(null);
      setError("");
      void adminApiClient
        .get<{ items: RecordRow[]; total: number }>(
          `/admin/dashboard/inventory-records?location=${encodeURIComponent(location)}&kind=${encodeURIComponent(kind)}&page=${page}`,
        )
        .then((r) => {
          if (!active) return;
          if (r.success) {
            setData(r.data);
            setSelectedDivisionId(location);
          } else setError(r.error || "Inventory records unavailable.");
        });
    });
    return () => {
      active = false;
    };
  }, [location, kind, page, retry, setSelectedDivisionId]);
  return (
    <div className="space-y-3">
      <header className="flex justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">
            Inventory · {kind === "shortages" ? "Unresolved shortages" : kind}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Actual records from the selected Service Location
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
        <p role="status">Loading inventory records…</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  {[
                    "Record",
                    "Status",
                    "Date",
                    "Material",
                    "Weight (kg)",
                    "Variance (kg)",
                  ].map((h) => (
                    <th key={h} className="p-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r._id}>
                    <td className="p-3">
                      {r.voucherNumber ||
                        r.gatePassNumber ||
                        r.vehicleReg ||
                        r._id.slice(-8)}
                    </td>
                    <td className="p-3">{r.status || "Stock balance"}</td>
                    <td className="p-3">
                      {r.date ||
                        (r.createdAt
                          ? new Date(r.createdAt).toLocaleDateString("en-IN", {
                              timeZone: "Asia/Kolkata",
                            })
                          : "—")}
                    </td>
                    <td className="p-3">
                      {r.productName || r.categoryName || "—"}
                    </td>
                    <td className="p-3 tabular-nums">
                      {r.currentTonnageKg ??
                        r.totalNetKg ??
                        r.dispatchedWeightKg ??
                        r.physicalYardScaleKg ??
                        "—"}
                    </td>
                    <td className="p-3 tabular-nums">
                      {r.weightVarianceKg ?? "—"}
                    </td>
                  </tr>
                ))}
                {!data.items.length && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-500">
                      No matching inventory records belong to this location.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <footer className="flex justify-between text-xs">
            <span>{data.total} records</span>
            <div className="flex items-center gap-3">
              <button
                disabled={page <= 1}
                onClick={() => setPage((n) => n - 1)}
              >
                Previous
              </button>
              <span>Page {page}</span>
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
        href="/inward"
        className="inline-block text-xs text-emerald-800 underline"
      >
        Open Inventory Management controls
      </Link>
    </div>
  );
}
