"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AdminAppShell } from "../../components/layout/AdminAppShell";
import { OperationsCalendar } from "../../components/calendar/OperationsCalendar";
import { HolidayAndRoutePlanningScreen } from "../../components/calendar/HolidayAndRoutePlanningScreen";
function CalendarContent() {
  const p = useSearchParams();
  return p.get("view") === "planning" || p.has("tab") ? (
    <HolidayAndRoutePlanningScreen />
  ) : (
    <OperationsCalendar />
  );
}
export default function CalendarPage() {
  return (
    <AdminAppShell>
      <Suspense fallback={<p>Loading calendar...</p>}>
        <CalendarContent />
      </Suspense>
    </AdminAppShell>
  );
}
