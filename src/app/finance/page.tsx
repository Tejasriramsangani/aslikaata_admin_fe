"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminAppShell } from "../../components/layout/AdminAppShell";
import { SettlementsFinanceScreen } from "../../components/finance/SettlementsFinanceScreen";
import { SettlementExceptionRecords } from "../../components/dashboard/SettlementExceptionRecords";
import { FinanceLedgerScreen } from "../../components/finance/FinanceLedgerScreen";
function Content() {
  const p = useSearchParams();
  const [view, setView] = useState<'settlements' | 'ledger'>(p.get('view') === 'ledger' ? 'ledger' : 'settlements');
  if (p.has("dashboardExceptions")) return (
    <SettlementExceptionRecords
      location={p.get("dashboardLocation") || "all"}
    />
  );
  return <div className="space-y-5">
    <div className="flex gap-2"><button onClick={() => setView('settlements')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${view === 'settlements' ? 'bg-emerald-800 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>Settlements</button><button onClick={() => setView('ledger')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${view === 'ledger' ? 'bg-emerald-800 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>Financial Ledger</button></div>
    {view === 'ledger' ? <FinanceLedgerScreen key={p.get('accountLocation')} accountLocation={p.get('accountLocation')} /> : <SettlementsFinanceScreen />}
  </div>;
}
export default function FinancePage() {
  return (
    <AdminAppShell>
      <Suspense fallback={<p>Loading finance...</p>}>
        <Content />
      </Suspense>
    </AdminAppShell>
  );
}
