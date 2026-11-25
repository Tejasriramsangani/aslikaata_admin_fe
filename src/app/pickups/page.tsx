"use client";

import { AdminAppShell } from "../../components/layout/AdminAppShell";
import { PickupManagementScreen } from "../../components/pickups/PickupManagementScreen";
import { Suspense } from "react";

function PickupContent() {
  return <PickupManagementScreen />;
}

export default function PickupManagementPage() {
  return (
    <AdminAppShell>
      <Suspense fallback={<p className="p-5">Loading pickups?</p>}>
        <PickupContent />
      </Suspense>
    </AdminAppShell>
  );
}
