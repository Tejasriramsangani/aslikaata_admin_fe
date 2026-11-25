"use client";

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, BookOpen, ShieldCheck } from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { useAdminNav } from '../../context/AdminNavContext';

type Tab = 'OVERVIEW' | 'ACCOUNTS' | 'ACCOUNT_BALANCES' | 'JOURNALS' | 'TRIAL_BALANCE' | 'AUDIT';
type Account = { _id: string; code: string; name: string; classification: string; normalBalance: string; active: boolean; system: boolean; divisionId?: string | null };
type Journal = { _id: string; sourceType: string; sourceId: string; postingType: string; divisionId?: string | null; actorId: string; actorRole: string; effectiveAt: string; debitTotalPaise: number; creditTotalPaise: number; reversalOfId?: string | null; reversalReason?: string | null };
type Paged<T> = { items: T[]; total: number; page: number; limit: number; totalPages: number };
type Trial = { accounts: Array<{ accountId: string; code: string; name: string; classification: string; debitPaise: number; creditPaise: number; balancePaise: number }>; debitPaise: number; creditPaise: number; balanced: boolean; historicalOpeningBalances: string };
type Overview = { accountCount: number; activeAccountCount: number; journalCountInPeriod: number; debitPaise: number; creditPaise: number; balanced: boolean; recentJournals: Journal[]; serviceLocationTotals?: Array<{ divisionId: string | null; journalCount: number; debitPaise: number; creditPaise: number }>; historicalOpeningBalances: string };
type AccountBalance = { accountId: string; code: string; name: string; classification: string; balancePaise: number; openingBalancePaise: number; periodDebitPaise: number; periodCreditPaise: number; closingBalancePaise: number };
type AuditItem = { _id: string; action: string; resource: string; resourceId?: string; actorId?: string; actorRole: string; createdAt: string; metadata?: Record<string, unknown> };
type PickupCompletionReadiness = { database: string; ready: boolean; divisionId: string; financialDivisionId?: string; paymentType: 'CASH'; requiredAccountCodes: string[]; missingAccountCodes: string[] };
type ServiceLocation = { _id: string; name: string; city?: string; state?: string; isActive: boolean; operationalOwnerDivisionId?: string | null };

const endpoint = '/admin/operations/finance';
const money = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const queryString = (values: Record<string, string>) => {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => { if (value) params.set(key, value); });
  return params.toString();
};

export function FinanceLedgerScreen({ accountLocation }: { accountLocation?: string | null }) {
  const [tab, setTab] = useState<Tab>(accountLocation ? 'ACCOUNTS' : 'OVERVIEW');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [journals, setJournals] = useState<Paged<Journal> | null>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [balanceRows, setBalanceRows] = useState<AccountBalance[]>([]);
  const [audit, setAudit] = useState<Paged<AuditItem> | null>(null);
  const [reversals, setReversals] = useState<Paged<Journal> | null>(null);
  const [completionReadiness, setCompletionReadiness] = useState<PickupCompletionReadiness | null>(null);
  const [serviceLocations, setServiceLocations] = useState<ServiceLocation[]>([]);
  const [mappingSource, setMappingSource] = useState<ServiceLocation | null>(null);
  const [mappingTarget, setMappingTarget] = useState('');
  const [mappingReason, setMappingReason] = useState('Operational consolidation: unresolved Vijayawada pickups use canonical Vijayawada ownership; original pickup location references remain unchanged.');
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { selectedDivisionId } = useAdminNav();
  const location = tab === 'ACCOUNTS' && accountLocation ? accountLocation : selectedDivisionId;
  const accountPages = Math.max(1, Math.ceil(accounts.length / 10));
  const accountPageRows = accounts.slice((page - 1) * 10, page * 10);

  const load = useCallback(async () => {
    setBusy(true); setError('');
    const range = queryString({ divisionId: location === 'all' ? '' : location, from, to });
    try {
      if (tab === 'OVERVIEW') {
        const [summary, accountRes, balanceRes] = await Promise.all([
          adminApiClient.get<Overview>(`${endpoint}/overview${range ? `?${range}` : ''}`),
          adminApiClient.get<Account[]>(`${endpoint}/accounts?${queryString({ divisionId: location === 'all' ? '' : location })}`),
          adminApiClient.get<{ items: AccountBalance[] }>(`${endpoint}/account-balances${range ? `?${range}` : ''}`),
        ]);
        if (!summary.success || !summary.data) throw new Error(summary.error || 'Could not load Finance overview.');
        if (!accountRes.success || !accountRes.data) throw new Error(accountRes.error || 'Could not load accounts.');
        if (!balanceRes.success || !balanceRes.data) throw new Error(balanceRes.error || 'Could not load account balances.');
        setOverview(summary.data); setAccounts(accountRes.data); setBalanceRows(balanceRes.data.items || []);
      } else if (tab === 'ACCOUNTS') {
        const canCheckReadiness = /^[a-f\d]{24}$/i.test(location);
        const locationsRes = await adminApiClient.get<ServiceLocation[]>('/admin/divisions');
        if (locationsRes.success && locationsRes.data) setServiceLocations(locationsRes.data);
        const selectedLocation = locationsRes.data?.find((item) => item._id === location);
        // Archived, unmapped locations are shown only to let Super Admin initiate
        // the audited compatibility mapping. Do not request scoped Finance data
        // for that location or expose an account-provision action against it.
        if (selectedLocation && !selectedLocation.isActive && !selectedLocation.operationalOwnerDivisionId) {
          setAccounts([]); setAudit(null); setCompletionReadiness(null);
          return;
        }
        const [accountRes, auditRes, readinessRes] = await Promise.all([
          adminApiClient.get<Account[]>(`${endpoint}/accounts?${queryString({ divisionId: location === 'all' ? '' : location, q: search })}`),
          adminApiClient.get<Paged<AuditItem>>(`${endpoint}/provisioning-history?${queryString({ divisionId: location === 'all' ? '' : location, page: String(page), limit: '10' })}`),
          canCheckReadiness
            ? adminApiClient.get<PickupCompletionReadiness>(`${endpoint}/pickup-completion-readiness?${queryString({ divisionId: location })}`)
            : Promise.resolve(null),
        ]);
        if (!accountRes.success || !accountRes.data) throw new Error(accountRes.error || 'Could not load accounts.');
        setAccounts(accountRes.data); if (auditRes.success && auditRes.data) setAudit(auditRes.data);
        if (readinessRes && !readinessRes.success) throw new Error(readinessRes.error || 'Could not check pickup completion account readiness.');
        setCompletionReadiness(readinessRes?.data || null);
        const mappedLocationId = readinessRes?.data?.financialDivisionId;
        if (mappedLocationId && mappedLocationId !== location) {
          const mappedQuery = queryString({ divisionId: mappedLocationId, q: search });
          const [mappedAccounts, mappedAudit] = await Promise.all([
            adminApiClient.get<Account[]>(`${endpoint}/accounts?${mappedQuery}`),
            adminApiClient.get<Paged<AuditItem>>(`${endpoint}/provisioning-history?${queryString({ divisionId: mappedLocationId, page: String(page), limit: '10' })}`),
          ]);
          if (!mappedAccounts.success || !mappedAccounts.data) throw new Error(mappedAccounts.error || 'Could not load canonical Service Location accounts.');
          setAccounts(mappedAccounts.data);
          if (mappedAudit.success && mappedAudit.data) setAudit(mappedAudit.data);
        }
      } else if (tab === 'ACCOUNT_BALANCES') {
        const response = await adminApiClient.get<{ items: AccountBalance[] }>(`${endpoint}/account-balances${range ? `?${range}` : ''}`);
        if (!response.success || !response.data) throw new Error(response.error || 'Could not load account balances.');
        setBalanceRows(response.data.items || []);
      } else if (tab === 'JOURNALS' || tab === 'AUDIT') {
        const params = queryString({ divisionId: location === 'all' ? '' : location, from, to, q: search, page: String(page), limit: '15' });
        if (tab === 'JOURNALS') {
          const response = await adminApiClient.get<Paged<Journal>>(`${endpoint}/journals?${params}`);
          if (!response.success || !response.data) throw new Error(response.error || 'Could not load journal history.');
          setJournals(response.data);
        } else {
          const [auditRes, reversalRes] = await Promise.all([
            adminApiClient.get<Paged<AuditItem>>(`${endpoint}/audit-history?${params}`),
            adminApiClient.get<Paged<Journal>>(`${endpoint}/reversals?${params}`),
          ]);
          if (!auditRes.success || !auditRes.data) throw new Error(auditRes.error || 'Could not load Finance audit history.');
          if (!reversalRes.success || !reversalRes.data) throw new Error(reversalRes.error || 'Could not load reversals.');
          setAudit(auditRes.data); setReversals(reversalRes.data);
        }
      } else {
        const response = await adminApiClient.get<Trial>(`${endpoint}/trial-balance${range ? `?${range}` : ''}`);
        if (!response.success || !response.data) throw new Error(response.error || 'Could not load trial balance.');
        setTrial(response.data);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Finance data could not be loaded.');
    } finally { setBusy(false); }
  }, [from, location, page, search, tab, to]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const provision = async () => {
    if (!/^[a-f\d]{24}$/i.test(location)) { setError('Select one Service Location in the Admin header before provisioning its accounts.'); return; }
    setBusy(true); setError('');
    const divisionId = completionReadiness?.financialDivisionId || location;
    const result = await adminApiClient.post<Account[]>(`${endpoint}/accounts/provision`, { divisionId });
    if (!result.success) setError(result.error || 'Account provisioning failed.');
    else await load();
    setBusy(false);
  };

  const mapLegacyOwner = async () => {
    if (!mappingSource || !mappingTarget || !mappingReason.trim()) return;
    setBusy(true); setError('');
    const response = await adminApiClient.post<{ canonicalDivisionId: string }>(`/admin/divisions/${mappingSource._id}/operational-owner`, {
      canonicalDivisionId: mappingTarget,
      reason: mappingReason.trim(),
    });
    if (!response.success) setError(response.error || 'Legacy location mapping failed.');
    else { setMappingSource(null); await load(); }
    setBusy(false);
  };

  const toggleAccount = async (account: Account) => {
    if (account.system) { setError('Required system accounts cannot be deactivated.'); return; }
    const divisionId = account.divisionId || (location !== 'all' ? location : '');
    const result = await adminApiClient.patch<Account>(`${endpoint}/accounts/${account._id}/status`, { active: !account.active, divisionId });
    if (!result.success) setError(result.error || 'Account status update failed.'); else await load();
  };

  const openJournal = async (journalId: string) => {
    const locationQuery = location === 'all' ? '' : `?divisionId=${encodeURIComponent(location)}`;
    const result = await adminApiClient.get<Record<string, unknown>>(`${endpoint}/journals/${journalId}${locationQuery}`);
    if (!result.success || !result.data) setError(result.error || 'Journal details are unavailable.'); else setSelected(result.data);
  };
  const openAccountAudit = async (accountId: string) => {
    const locationQuery = location === 'all' ? '' : `?divisionId=${encodeURIComponent(location)}`;
    const result = await adminApiClient.get<Paged<AuditItem>>(`${endpoint}/accounts/${accountId}/audit${locationQuery}`);
    if (!result.success || !result.data) setError(result.error || 'Account audit history is unavailable.');
    else setSelected({ title: 'Account audit history', items: result.data.items });
  };

  const tabs: Array<[Tab, string]> = [['OVERVIEW', 'Overview'], ['ACCOUNTS', 'Chart of Accounts'], ['ACCOUNT_BALANCES', 'Account Balances'], ['JOURNALS', 'Journal History'], ['TRIAL_BALANCE', 'Trial Balance'], ['AUDIT', 'Reversals & Audit']];
  const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm';
  const button = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

  return <section className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-800"><BookOpen /></div><div><h1 className="text-2xl font-bold text-slate-900">Finance Ledger</h1><p className="text-sm text-slate-500">Source-linked balances and immutable journal records.</p></div></div>
      <button className={button} onClick={() => void load()} disabled={busy}><RefreshCw size={16} className="mr-2 inline" />Refresh</button>
    </header>
    <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">{tabs.map(([key, label]) => <button key={key} onClick={() => { setTab(key); setPage(1); }} className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === key ? 'bg-emerald-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}>{label}</button>)}</nav>
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-xs font-semibold text-slate-600">From<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
      <label className="text-xs font-semibold text-slate-600">To<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
      {(tab === 'JOURNALS' || tab === 'AUDIT' || tab === 'ACCOUNTS') && <label className="min-w-52 flex-1 text-xs font-semibold text-slate-600">Search<div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-300 px-3"><Search size={16} className="text-slate-400" /><input className="w-full py-2 text-sm outline-none" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Account, source, journal or action" /></div></label>}
      <span className="text-xs text-slate-500">Service Location: {location === 'all' ? 'All accessible locations' : location}</span>
    </div>
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    {busy && <p className="text-sm text-slate-500">Loading Finance records…</p>}

    {tab === 'OVERVIEW' && overview && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
        ['Accounts', `${overview.activeAccountCount} active / ${overview.accountCount}`], ['Journals in range', String(overview.journalCountInPeriod)], ['Debits', money(overview.debitPaise)], ['Credits', money(overview.creditPaise)],
      ].map(([label, value]) => <div className={card} key={label}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-xl font-bold text-emerald-900">{value}</p></div>)}</div>
      <div className={`${card} flex items-center gap-2 text-sm ${overview.balanced ? 'text-emerald-800' : 'text-rose-700'}`}><ShieldCheck size={18} />Period journal totals {overview.balanced ? 'balance' : 'do not balance'} · historical opening balances: not backfilled.</div>
      <div className={`${card} overflow-x-auto p-0`}><h2 className="p-4 font-bold">Account balances</h2><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Account</th><th className="p-3">Opening</th><th className="p-3">Debits</th><th className="p-3">Credits</th><th className="p-3">Closing</th></tr></thead><tbody>{balanceRows.map((row) => <tr key={row.accountId} className="border-t"><td className="p-3">{row.code} · {row.name}</td><td className="p-3">{money(row.openingBalancePaise)}</td><td className="p-3">{money(row.periodDebitPaise)}</td><td className="p-3">{money(row.periodCreditPaise)}</td><td className="p-3">{money(row.closingBalancePaise)}</td></tr>)}</tbody></table></div>
      {overview.serviceLocationTotals?.length ? <div className={`${card} overflow-x-auto p-0`}><h2 className="p-4 font-bold">Service Location totals</h2><table className="w-full min-w-[500px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Location ID</th><th className="p-3">Journals</th><th className="p-3">Debits</th><th className="p-3">Credits</th></tr></thead><tbody>{overview.serviceLocationTotals.map((row) => <tr key={row.divisionId || 'global'} className="border-t"><td className="p-3">{row.divisionId || 'Global'}</td><td className="p-3">{row.journalCount}</td><td className="p-3">{money(row.debitPaise)}</td><td className="p-3">{money(row.creditPaise)}</td></tr>)}</tbody></table></div> : null}
      <JournalTable rows={overview.recentJournals} onOpen={openJournal} />
    </>}

    {tab === 'ACCOUNTS' && <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-slate-900">Chart of Accounts</h2><div className="flex flex-wrap gap-2">{serviceLocations.find((item) => item._id === location && !item.isActive && !item.operationalOwnerDivisionId) && <button className={button} onClick={() => { const source = serviceLocations.find((item) => item._id === location)!; const target = serviceLocations.find((item) => item.isActive && item.name.trim().toLocaleLowerCase() === 'vijayawada'); setMappingSource(source); setMappingTarget(target?._id || ''); }} disabled={busy}>Map legacy location &amp; provision canonical accounts</button>}<button className={button} onClick={() => void provision()} disabled={busy || !!error || !completionReadiness?.database || completionReadiness.divisionId !== location}>Provision location accounts</button></div></div>
      <div role="status" className={`${card} text-sm ${completionReadiness?.ready ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
        {completionReadiness?.divisionId === location && <p>Database <strong>{completionReadiness.database}</strong> · Selected location <code>{location}</code>{completionReadiness.financialDivisionId && completionReadiness.financialDivisionId !== location && <> · canonical financial owner <code>{completionReadiness.financialDivisionId}</code></>}</p>}
        {completionReadiness?.divisionId === location && !error && !busy
          ? completionReadiness.ready
            ? 'Cash pickup completion accounts are active for this operational owner.'
            : <>Pickup completion is not ready for this Service Location. Missing or inactive: <span className="font-mono font-semibold">{completionReadiness.missingAccountCodes.join(', ')}</span>. Use “Provision location accounts” to create any missing standard accounts.</>
          : 'Select one Service Location to check the accounts required for pickup completion.'}
      </div>
      {!accounts.length && !busy ? <p className={`${card} text-sm text-slate-500`}>No accounts are provisioned for this scope.</p> : <div className={`${card} overflow-x-auto p-0`}><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Code</th><th className="p-3">Account</th><th className="p-3">Classification</th><th className="p-3">Location</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody>{accountPageRows.map((account) => <tr key={account._id} className="border-t border-slate-100"><td className="p-3 font-mono">{account.code}</td><td className="p-3">{account.name}{account.system && <span className="ml-2 text-[10px] font-bold text-emerald-700">SYSTEM</span>}</td><td className="p-3">{account.classification} · {account.normalBalance}</td><td className="p-3">{account.divisionId || 'Global'}</td><td className="p-3">{account.active ? 'Active' : 'Inactive'}</td><td className="space-x-2 p-3"><button className="font-semibold text-emerald-800 underline" onClick={() => void openAccountAudit(account._id)}>Audit</button><button className={button} disabled={account.system || busy} onClick={() => void toggleAccount(account)}>{account.active ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table><div className="flex items-center justify-end gap-3 border-t p-3 text-sm"><button className={button} disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page} / {accountPages}</span><button className={button} disabled={page >= accountPages} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
      <div className={card}><h3 className="mb-2 font-semibold">Provisioning history</h3>{audit?.items?.length ? audit.items.map((item) => <p key={item._id} className="border-t py-2 text-xs text-slate-600">{new Date(item.createdAt).toLocaleString()} · {item.actorRole} · {String(item.metadata?.divisionId || '')} · {item.action}</p>) : <p className="text-sm text-slate-500">No provisioning events in this scope.</p>}</div>
    </div>}

    {tab === 'JOURNALS' && <JournalTable rows={journals?.items || []} onOpen={openJournal} />}
    {tab === 'ACCOUNT_BALANCES' && <div className={`${card} overflow-x-auto p-0`}><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Account</th><th className="p-3">Opening balance</th><th className="p-3">Period debit</th><th className="p-3">Period credit</th><th className="p-3">Closing balance</th></tr></thead><tbody>{balanceRows.map((row) => <tr key={row.accountId} className="border-t"><td className="p-3">{row.code} · {row.name}<span className="block text-xs text-slate-500">{row.classification}</span></td><td className="p-3">{money(row.openingBalancePaise)}</td><td className="p-3">{money(row.periodDebitPaise)}</td><td className="p-3">{money(row.periodCreditPaise)}</td><td className="p-3 font-semibold">{money(row.closingBalancePaise)}</td></tr>)}</tbody></table>{!balanceRows.length && !busy && <p className="p-5 text-sm text-slate-500">No account balances in this scope.</p>}</div>}
    {tab === 'TRIAL_BALANCE' && trial && <div className={`${card} overflow-x-auto p-0`}><div className="p-4 text-sm">{trial.balanced ? 'Debits and credits balance.' : 'Debits and credits do not balance.'} Historical data before ledger introduction is not backfilled.</div><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Code</th><th className="p-3">Account</th><th className="p-3">Type</th><th className="p-3">Debit</th><th className="p-3">Credit</th><th className="p-3">Net</th></tr></thead><tbody>{trial.accounts.map((row) => <tr key={row.accountId} className="border-t"><td className="p-3 font-mono">{row.code}</td><td className="p-3">{row.name}</td><td className="p-3">{row.classification}</td><td className="p-3">{money(row.debitPaise)}</td><td className="p-3">{money(row.creditPaise)}</td><td className="p-3">{money(row.balancePaise)}</td></tr>)}</tbody><tfoot className="bg-slate-50 font-bold"><tr><td colSpan={3} className="p-3">Totals</td><td className="p-3">{money(trial.debitPaise)}</td><td className="p-3">{money(trial.creditPaise)}</td><td className="p-3">—</td></tr></tfoot></table></div>}
    {tab === 'AUDIT' && <div className="space-y-4"><div><h2 className="mb-2 font-bold">Financial reversals</h2><JournalTable rows={reversals?.items || []} onOpen={openJournal} /></div><div className={`${card} divide-y`}><h2 className="pb-3 font-bold">Provisioning and journal audit history</h2>{audit?.items?.length ? audit.items.map((item) => <div key={item._id} className="py-3 text-sm"><strong>{item.action}</strong><p className="text-xs text-slate-500">{item.resource} {item.resourceId || ''} · {item.actorRole} · {new Date(item.createdAt).toLocaleString()}</p><p className="text-xs text-slate-600">{JSON.stringify(item.metadata || {})}</p></div>) : <p className="text-sm text-slate-500">No audit records in this scope.</p>}</div></div>}
    {(tab === 'JOURNALS' || tab === 'AUDIT') && <div className="flex items-center justify-between text-sm"><span>{tab === 'JOURNALS' ? journals?.total || 0 : audit?.total || 0} records</span><div className="flex gap-2"><button className={button} disabled={page <= 1 || busy} onClick={() => setPage((n) => n - 1)}>Previous</button><span className="py-2">Page {page} / {tab === 'JOURNALS' ? journals?.totalPages || 1 : audit?.totalPages || 1}</span><button className={button} disabled={page >= (tab === 'JOURNALS' ? journals?.totalPages || 1 : audit?.totalPages || 1) || busy} onClick={() => setPage((n) => n + 1)}>Next</button></div></div>}
    {selected && <JournalDetailsDialog value={selected} onClose={() => setSelected(null)} onOpen={openJournal} />}
    {mappingSource && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-labelledby="location-map-title"><div className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-5 shadow-xl"><div><h2 id="location-map-title" className="text-lg font-bold">Map archived Service Location</h2><p className="mt-1 text-sm text-slate-600">This creates an audited compatibility mapping for open pickups and provisions standard accounts at the canonical location in the same database transaction. Existing pickup location references are preserved.</p><p className="mt-2 text-sm font-semibold">Source: {mappingSource.name} · inactive</p></div><label className="block text-sm font-semibold">Canonical active location<select className="mt-1 block w-full rounded-lg border border-slate-300 p-2" value={mappingTarget} onChange={(event) => setMappingTarget(event.target.value)}><option value="">Select a location</option>{serviceLocations.filter((item) => item.isActive && item._id !== mappingSource._id).map((item) => <option key={item._id} value={item._id}>{item.name} · {item.state || item.city || 'active'}</option>)}</select></label><label className="block text-sm font-semibold">Audit reason<textarea className="mt-1 block w-full rounded-lg border border-slate-300 p-2 font-normal" maxLength={500} rows={3} value={mappingReason} onChange={(event) => setMappingReason(event.target.value)} /></label><div className="flex justify-end gap-2"><button className={button} disabled={busy} onClick={() => setMappingSource(null)}>Cancel</button><button className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy || !mappingTarget || !mappingReason.trim()} onClick={() => void mapLegacyOwner()}>{busy ? 'Applying…' : 'Confirm mapping and provisioning'}</button></div></div></div>}
  </section>;
}

function JournalTable({ rows, onOpen }: { rows: Journal[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">No journal entries found for this filter.</div>;
  return <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Date</th><th className="p-3">Source</th><th className="p-3">Posting</th><th className="p-3">Debit</th><th className="p-3">Credit</th><th className="p-3">Status</th><th className="p-3"></th></tr></thead><tbody>{rows.map((row) => <tr key={row._id} className="border-t border-slate-100"><td className="p-3">{new Date(row.effectiveAt).toLocaleString()}</td><td className="p-3">{row.sourceType}<span className="block max-w-40 truncate text-xs text-slate-500">{row.sourceId}</span></td><td className="p-3">{row.postingType}{row.reversalOfId && <span className="block text-xs text-amber-700">Reversal</span>}</td><td className="p-3">{money(row.debitTotalPaise)}</td><td className="p-3">{money(row.creditTotalPaise)}</td><td className="p-3">{row.debitTotalPaise === row.creditTotalPaise ? 'Posted' : 'Unbalanced'}</td><td className="p-3"><button className="font-semibold text-emerald-800 underline" onClick={() => onOpen(row._id)}>Details</button></td></tr>)}</tbody></table></div>;
}

function JournalDetailsDialog({ value, onClose, onOpen }: { value: Record<string, unknown>; onClose: () => void; onOpen: (id: string) => void }) {
  const journal = value as Record<string, unknown> & {
    _id?: string; sourceType?: string; sourceId?: string; postingType?: string; effectiveAt?: string; actorId?: string; actorRole?: string;
    reversalOfId?: string | null; reversalReason?: string | null;
    linkedJournal?: { _id?: string; sourceType?: string; postingType?: string } | null;
    lines?: Array<{ accountId?: string | { code?: string; name?: string; classification?: string }; debitPaise?: number; creditPaise?: number; memo?: string | null }>;
  };
  const detailLines = journal.lines || [];
  const isAccountAudit = Boolean(value.title);
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="dialog" aria-modal="true"><div className="max-h-[88vh] w-full max-w-4xl overflow-auto rounded-2xl bg-white p-5 shadow-xl"><div className="mb-4 flex justify-between"><div><h2 className="text-lg font-bold">{isAccountAudit ? String(value.title) : 'Journal Details'}</h2>{journal._id && <p className="font-mono text-xs text-slate-500">{journal._id}</p>}</div><button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold" onClick={onClose}>Close</button></div>
    {isAccountAudit ? <pre className="overflow-auto rounded-lg bg-slate-50 p-4 text-xs">{JSON.stringify(value.items || [], null, 2)}</pre> : <>
      <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2"><div><dt className="text-xs text-slate-500">Source</dt><dd className="font-semibold">{journal.sourceType} · {journal.sourceId}</dd></div><div><dt className="text-xs text-slate-500">Posting type</dt><dd className="font-semibold">{journal.postingType}</dd></div><div><dt className="text-xs text-slate-500">Posted</dt><dd>{journal.effectiveAt ? new Date(journal.effectiveAt).toLocaleString() : '—'}</dd></div><div><dt className="text-xs text-slate-500">Actor</dt><dd>{journal.actorRole} · {journal.actorId}</dd></div>{journal.reversalReason && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Reversal reason</dt><dd>{journal.reversalReason}</dd></div>}</dl>
      {journal.linkedJournal?._id && <p className="my-3 text-sm">Related journal: <button className="font-semibold text-emerald-800 underline" onClick={() => onOpen(journal.linkedJournal!._id!)}>{journal.linkedJournal.sourceType} · {journal.linkedJournal.postingType} · {journal.linkedJournal._id}</button></p>}
      <div className="mt-4 overflow-x-auto rounded-xl border"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Account</th><th className="p-3">Classification</th><th className="p-3">Memo</th><th className="p-3">Debit</th><th className="p-3">Credit</th></tr></thead><tbody>{detailLines.map((line, index) => { const account = typeof line.accountId === 'object' ? line.accountId : null; return <tr key={`${journal._id || 'journal'}-${index}`} className="border-t"><td className="p-3">{account ? `${account.code || ''} · ${account.name || ''}` : String(line.accountId || 'Unknown account')}</td><td className="p-3">{account?.classification || '—'}</td><td className="p-3">{line.memo || '—'}</td><td className="p-3">{money(Number(line.debitPaise || 0))}</td><td className="p-3">{money(Number(line.creditPaise || 0))}</td></tr>; })}</tbody></table>{!detailLines.length && <p className="p-4 text-sm text-slate-500">Journal lines are unavailable.</p>}</div>
    </>}
  </div></div>;
}
