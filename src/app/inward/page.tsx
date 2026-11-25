"use client";
import { useAdminNav } from "../../context/AdminNavContext";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AdminAppShell } from "../../components/layout/AdminAppShell";
import { MultiChannelInwardScreen } from "../../components/inward/MultiChannelInwardScreen";
import { InventoryActionRecords } from "../../components/dashboard/InventoryActionRecords";
function Content() {
  const p = useSearchParams();
  const { selectedDivisionId } = useAdminNav();
  return p.has("dashboardInventory") ? (
    <InventoryActionRecords
      kind={p.get("dashboardInventory") || "stock"}
      location={p.get("dashboardLocation") || "all"}
    />
  ) : (
    <MultiChannelInwardScreen key={selectedDivisionId} />
  );
}
export default function InwardPage() {
  return (
    <AdminAppShell>
      <Suspense fallback={<p>Loading inventory...</p>}>
        <Content />
      </Suspense>
    </AdminAppShell>
  );
}
