"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminAppShell } from "../../components/layout/AdminAppShell";
import { SettlementsFinanceScreen } from "../../components/finance/SettlementsFinanceScreen";
import { SettlementExceptionRecords } from "../../components/dashboard/SettlementExceptionRecords";
import { FinanceLedgerScreen } from "../../components/finance/FinanceLedgerScreen";
import { EmployeeFundAuthorizationScreen } from "../../components/finance/EmployeeFundAuthorizationScreen";
import { CustomerBeneficiariesScreen } from "../../components/finance/CustomerBeneficiariesScreen";
import { PaymentAuthorizationScreen } from "../../components/finance/PaymentAuthorizationScreen";
import { OnlinePaymentsScreen } from "../../components/finance/OnlinePaymentsScreen";
import { PaymentExceptionsScreen } from "../../components/finance/PaymentExceptionsScreen";
import { AccountingPoliciesScreen } from "../../components/finance/AccountingPoliciesScreen";
import { PaymentReadinessScreen } from "../../components/finance/PaymentReadinessScreen";
import { StatementReconciliationScreen } from "../../components/finance/StatementReconciliationScreen";
import { PaymentCommunicationsScreen } from "../../components/finance/PaymentCommunicationsScreen";
import { FinancialSecurityScreen } from "../../components/finance/FinancialSecurityScreen";

type FinanceView =
  | 'online-payments'
  | 'exceptions'
  | 'reconciliation'
  | 'communications'
  | 'security'
  | 'settlements'
  | 'ledger'
  | 'authorization'
  | 'beneficiaries'
  | 'payment-authorizations'
  | 'accounting-policies'
  | 'readiness';

function Content() {
  const p = useSearchParams();
  const initialView = (p.get('view') as FinanceView) || 'online-payments';
  const [view, setView] = useState<FinanceView>(
    ['online-payments', 'exceptions', 'reconciliation', 'communications', 'security', 'settlements', 'ledger', 'authorization', 'beneficiaries', 'payment-authorizations', 'accounting-policies', 'readiness'].includes(initialView)
      ? initialView
      : 'online-payments',
  );
  const [selectedExceptionId, setSelectedExceptionId] = useState<string | null>(null);
  if (p.has("dashboardExceptions")) return (
    <SettlementExceptionRecords
      location={p.get("dashboardLocation") || "all"}
    />
  );
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-2">{([
      ['online-payments', 'Online Payments'],
      ['exceptions', 'Payment Exceptions'],
      ['reconciliation', 'Statement Reconciliation'],
      ['communications', 'Communications'],
      ['security', 'Security & Controls'],
      ['beneficiaries', 'Beneficiary Verification'],
      ['authorization', 'Online Authorization'],
      ['accounting-policies', 'Accounting Policies'],
      ['readiness', 'Payment Readiness'],
      ['settlements', 'Settlements'],
      ['ledger', 'Financial Ledger'],
      ['payment-authorizations', 'Transaction Authorizations'],
    ] as const).map(([key, label]) => <button key={key} onClick={() => setView(key)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${view === key ? 'bg-[#1B5E3A] text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>{label}</button>)}</div>
    {view === 'online-payments' ? (
      <OnlinePaymentsScreen onSelectException={(id) => { setSelectedExceptionId(id); setView('exceptions'); }} />
    ) : view === 'exceptions' ? (
      <PaymentExceptionsScreen initialExceptionId={selectedExceptionId} />
    ) : view === 'reconciliation' ? (
      <StatementReconciliationScreen />
    ) : view === 'communications' ? (
      <PaymentCommunicationsScreen />
    ) : view === 'security' ? (
      <FinancialSecurityScreen />
    ) : view === 'accounting-policies' ? (
      <AccountingPoliciesScreen />
    ) : view === 'readiness' ? (
      <PaymentReadinessScreen />
    ) : view === 'ledger' ? (
      <FinanceLedgerScreen key={p.get('accountLocation')} accountLocation={p.get('accountLocation')} />
    ) : view === 'authorization' ? (
      <EmployeeFundAuthorizationScreen />
    ) : view === 'beneficiaries' ? (
      <CustomerBeneficiariesScreen />
    ) : view === 'payment-authorizations' ? (
      <PaymentAuthorizationScreen />
    ) : (
      <SettlementsFinanceScreen />
    )}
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
