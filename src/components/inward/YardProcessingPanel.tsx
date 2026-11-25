'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Plus, RefreshCw } from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';

type Product = { id?: string; _id?: string; name: string };
type Bin = { _id: string; code: string; name: string; isActive: boolean };
type Employee = { _id?: string; id?: string; fullName: string; employeeCode?: string };
type Line = { productId: string; binId: string; stage: string; quantityKg: string };
type ProcessingLine = { productName: string; quantityKg: number; stage: string; yardCode: string; binCode: string; inventoryValuePaise?: number; acquisitionCostPaise?: number };
type Batch = { _id: string; batchCode: string; processType: string; responsibleEmployeeName: string; inputKg: number; outputKg: number; processingLossKg: number; inputAcquisitionCostPaise: number; processingExpensePaise: number; outputInventoryValuePaise: number; lossValuePaise: number; inputs: ProcessingLine[]; outputs: ProcessingLine[]; createdAt: string };
type ValuationRow = { _id: string; label: string; quantityKg: number; acquisitionValuePaise: number };
type Valuation = { summary: { quantityKg: number; acquisitionValuePaise: number }; breakdowns: { byLocation: ValuationRow[]; byYard: ValuationRow[]; byBin: ValuationRow[]; byProduct: ValuationRow[]; byClassification: ValuationRow[] } };
type ApiResult<T> = { success: boolean; data: T; error?: string | null };
const stages = ['RAW_UNSORTED', 'SEGREGATED', 'PROCESSED_GRADED', 'REJECTED_DAMAGED', 'REUSABLE_RESALE_READY', 'SORTING_IN_PROGRESS', 'BALED_READY_FOR_SALE'];
const inputClass = 'min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm';
const cardClass = 'rounded-lg border border-slate-200 bg-white p-4';
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

export function YardProcessingPanel({ divisionId, products, bins, onChanged }: { divisionId: string; products: Product[]; bins: Bin[]; onChanged: () => void }) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [valuation, setValuation] = useState<Valuation | null>(null);
  const [inputs, setInputs] = useState<Line[]>([{ productId: '', binId: '', stage: 'RAW_UNSORTED', quantityKg: '' }]);
  const [outputs, setOutputs] = useState<Line[]>([{ productId: '', binId: '', stage: 'PROCESSED_GRADED', quantityKg: '' }]);
  const [responsibleEmployeeId, setResponsibleEmployeeId] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [processType, setProcessType] = useState('SORTING');
  const [reason, setReason] = useState('');
  const [lossKg, setLossKg] = useState('0');
  const [lossReason, setLossReason] = useState('');
  const [expense, setExpense] = useState('0');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const retryRef = useRef<{ fingerprint: string; requestId: string } | null>(null);

  const reload = useCallback(async () => {
    const query = new URLSearchParams({ divisionId, limit: '10' });
    const [staffResult, batchResult, valuationResult] = await Promise.all([
      adminApiClient.get<{ items: Employee[] }>(`/admin/employees/directory?employeeStatus=APPROVED&role=EMPLOYEE&divisionId=${encodeURIComponent(divisionId)}&page=1&limit=100`),
      adminApiClient.get<{ items: Batch[] }>(`/admin/operations/yard-processing-batches?${query}`),
      adminApiClient.get<Valuation>(`/admin/operations/inventory-valuation?${query}`),
    ]);
    setEmployees(staffResult.success && Array.isArray(staffResult.data?.items) ? staffResult.data.items : []);
    setBatches(batchResult.success ? batchResult.data.items ?? [] : []);
    setValuation(valuationResult.success ? valuationResult.data : null);
  }, [divisionId]);

  useEffect(() => { if (divisionId !== 'all') void Promise.resolve().then(() => reload()); }, [divisionId, reload]);

  const updateLine = (setter: (lines: Line[]) => void, lines: Line[], index: number, key: keyof Line, value: string) => setter(lines.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line));
  const lineEditor = (title: string, lines: Line[], setter: (lines: Line[]) => void) => <div className="space-y-2"><div className="flex items-center justify-between"><h4 className="text-sm font-semibold">{title}</h4><button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800" onClick={() => setter([...lines, { productId: '', binId: '', stage: title === 'Inputs' ? 'RAW_UNSORTED' : 'PROCESSED_GRADED', quantityKg: '' }])}><Plus size={14} /> Add line</button></div>{lines.map((line, index) => <div key={`${title}-${index}`} className="grid gap-2 sm:grid-cols-4"><select className={inputClass} aria-label={`${title} product ${index + 1}`} value={line.productId} onChange={(event) => updateLine(setter, lines, index, 'productId', event.target.value)}><option value="">KG product</option>{products.map((product) => { const id = String(product.id ?? product._id ?? ''); return <option key={id} value={id}>{product.name}</option>; })}</select><select className={inputClass} aria-label={`${title} bin ${index + 1}`} value={line.binId} onChange={(event) => updateLine(setter, lines, index, 'binId', event.target.value)}><option value="">Yard bin</option>{bins.filter((bin) => bin.isActive).map((bin) => <option key={bin._id} value={bin._id}>{bin.code} · {bin.name}</option>)}</select><select className={inputClass} aria-label={`${title} classification ${index + 1}`} value={line.stage} onChange={(event) => updateLine(setter, lines, index, 'stage', event.target.value)}>{stages.map((stage) => <option key={stage} value={stage}>{label(stage)}</option>)}</select><div className="flex gap-2"><input className={`${inputClass} w-full`} aria-label={`${title} quantity kg ${index + 1}`} type="number" min="0.001" step="0.001" placeholder="Quantity kg" value={line.quantityKg} onChange={(event) => updateLine(setter, lines, index, 'quantityKg', event.target.value)} />{lines.length > 1 && <button type="button" aria-label={`Remove ${title.toLowerCase()} line ${index + 1}`} className="rounded border px-2 text-slate-600" onClick={() => setter(lines.filter((_, lineIndex) => lineIndex !== index))}>×</button>}</div></div>)}</div>;

  const submit = async () => {
    setBusy(true); setError(''); setMessage('');
    const body = { divisionId, batchCode, processType, reason, lossKg: Number(lossKg), lossReason: lossReason || undefined, processingExpensePaise: Math.round(Number(expense) * 100), responsibleEmployeeId, inputs: inputs.map((line) => ({ ...line, quantityKg: Number(line.quantityKg) })), outputs: outputs.map((line) => ({ ...line, quantityKg: Number(line.quantityKg) })) };
    const fingerprint = JSON.stringify(body);
    if (!retryRef.current || retryRef.current.fingerprint !== fingerprint) retryRef.current = { fingerprint, requestId: crypto.randomUUID() };
    const payload = { ...body, requestId: retryRef.current.requestId };
    try {
      const result = await adminApiClient.post('/admin/operations/yard-processing-batches', payload) as ApiResult<Batch>;
      if (!result.success) { setError(result.error || 'Processing batch was not saved.'); return; }
      setMessage(`Batch ${result.data.batchCode} completed. Stock and cost balances were updated atomically.`);
      retryRef.current = null;
      setBatchCode(''); setReason(''); setLossKg('0'); setLossReason(''); setExpense('0');
      setInputs([{ productId: '', binId: '', stage: 'RAW_UNSORTED', quantityKg: '' }]); setOutputs([{ productId: '', binId: '', stage: 'PROCESSED_GRADED', quantityKg: '' }]);
      await reload(); onChanged();
    } catch { setError('Processing failed. Check the connection and retry with the same batch details.'); }
    finally { setBusy(false); }
  };

  if (divisionId === 'all') return null;
  return <section className={cardClass}>
    <header className="mb-3 flex items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 font-bold"><ArrowRightLeft size={17} /> Stock processing &amp; valuation</h3><p className="mt-1 text-xs text-slate-600">KG-only transformation. Product stock, processing cost and documented loss are recorded together in one database transaction.</p></div><button type="button" className="rounded border p-2" aria-label="Refresh processing and valuation" onClick={() => void reload()}><RefreshCw size={15} /></button></header>
    {error && <p role="alert" className="mb-3 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">{error}</p>}{message && <p role="status" className="mb-3 rounded border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-800">{message}</p>}
    <div className="mb-4 grid gap-3 sm:grid-cols-3"><div className="rounded-md bg-slate-50 p-3"><p className="text-xs text-slate-500">Valued stock</p><strong>{valuation ? `${valuation.summary.quantityKg.toLocaleString('en-IN')} kg` : '—'}</strong></div><div className="rounded-md bg-slate-50 p-3"><p className="text-xs text-slate-500">Acquisition value</p><strong>{valuation ? `₹${(valuation.summary.acquisitionValuePaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}</strong></div><div className="rounded-md bg-slate-50 p-3"><p className="text-xs text-slate-500">Classification balances</p><div className="text-xs">{valuation?.breakdowns.byClassification.map((row) => <span key={row._id} className="mr-2">{label(row._id)}: {row.quantityKg} kg · ₹{(row.acquisitionValuePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>) ?? 'Loading…'}</div></div></div>
    <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{valuation && <>{[['Service Location', valuation.breakdowns.byLocation], ['Yard', valuation.breakdowns.byYard], ['Bin', valuation.breakdowns.byBin], ['Product', valuation.breakdowns.byProduct], ['Classification', valuation.breakdowns.byClassification]].map(([title, rows]) => <div key={String(title)} className="rounded-md border border-slate-100 p-3"><h4 className="mb-2 text-xs font-bold">{String(title)}</h4><div className="max-h-28 space-y-1 overflow-y-auto text-xs">{(rows as ValuationRow[]).map((row) => <div key={String(row._id)} className="flex justify-between gap-2"><span className="truncate" title={row.label}>{row.label || label(String(row._id))}</span><span className="shrink-0">{row.quantityKg} kg · ₹{(row.acquisitionValuePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span></div>)}{!(rows as ValuationRow[]).length && <span className="text-slate-500">No balances</span>}</div></div>)}</>}</div>
<div className="grid gap-3 md:grid-cols-2"><div className="space-y-3">{lineEditor('Inputs', inputs, setInputs)}{lineEditor('Outputs', outputs, setOutputs)}</div><div className="grid content-start gap-2 sm:grid-cols-2"><input className={inputClass} aria-label="Batch code" placeholder="Batch code" value={batchCode} onChange={(event) => setBatchCode(event.target.value)} /><select className={inputClass} aria-label="Process type" value={processType} onChange={(event) => setProcessType(event.target.value)}>{["SORTING", "SEGREGATION", "GRADING", "RAW_TO_PROCESSED", "PROCESSING"].map((type) => <option key={type} value={type}>{label(type)}</option>)}</select><select className={inputClass} aria-label="Responsible employee" value={responsibleEmployeeId} onChange={(event) => setResponsibleEmployeeId(event.target.value)}><option value="">Responsible employee</option>{employees.map((employee) => { const id = String(employee.id ?? employee._id ?? ''); return <option key={id} value={id}>{employee.fullName}{employee.employeeCode ? ` · ${employee.employeeCode}` : ''}</option>; })}</select><input className={inputClass} aria-label="Processing expense rupees" type="number" min="0" step="0.01" placeholder="Processing expense ₹" value={expense} onChange={(event) => setExpense(event.target.value)} /><input className="sm:col-span-2 rounded-md border border-slate-300 px-3 py-2 text-sm" aria-label="Processing reason" placeholder="Required processing reason" value={reason} onChange={(event) => setReason(event.target.value)} /><input className={inputClass} aria-label="Processing loss kilograms" type="number" min="0" step="0.001" placeholder="Loss kg (0 if none)" value={lossKg} onChange={(event) => setLossKg(event.target.value)} /><input className={inputClass} aria-label="Processing loss reason" placeholder="Required when loss is above zero" value={lossReason} onChange={(event) => setLossReason(event.target.value)} /><p className="sm:col-span-2 text-xs text-slate-500">Inputs must equal outputs plus documented loss. PCS products are not available for processing.</p><button type="button" disabled={busy || !responsibleEmployeeId || !batchCode || !reason} onClick={() => void submit()} className="sm:col-span-2 rounded-md bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Recording…' : 'Complete processing batch'}</button></div></div>
    <div className="mt-5"><h4 className="mb-2 text-sm font-bold">Recent processing batches</h4><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="border-b uppercase text-slate-500"><tr><th className="p-2">Batch</th><th className="p-2">Process / employee</th><th className="p-2">Input</th><th className="p-2">Output</th><th className="p-2">Loss</th><th className="p-2">Output inventory value</th><th className="p-2">Recorded</th></tr></thead><tbody>{batches.map((batch) => <tr key={batch._id} className="border-b"><td className="p-2 font-semibold">{batch.batchCode}</td><td className="p-2">{label(batch.processType)} · {batch.responsibleEmployeeName}</td><td className="p-2">{batch.inputKg} kg</td><td className="p-2">{batch.outputKg} kg</td><td className="p-2">{batch.processingLossKg} kg</td><td className="p-2">₹{(batch.outputInventoryValuePaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td><td className="p-2">{new Date(batch.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div><div className="mt-2 space-y-1">{batches.map((batch) => <details key={`${batch._id}-details`} className="rounded border border-slate-100 px-2 py-1"><summary className="cursor-pointer text-xs font-semibold">{batch.batchCode} · input/output trace</summary><div className="grid gap-2 py-2 text-xs sm:grid-cols-2"><div><strong>Inputs</strong>{batch.inputs.map((line, index) => <p key={`input-${index}`}>{line.productName} · {line.quantityKg} kg · {label(line.stage)} · {line.yardCode}/{line.binCode} · ₹{((line.acquisitionCostPaise ?? 0) / 100).toFixed(2)}</p>)}</div><div><strong>Outputs</strong>{batch.outputs.map((line, index) => <p key={`output-${index}`}>{line.productName} · {line.quantityKg} kg · {label(line.stage)} · {line.yardCode}/{line.binCode} · ₹{((line.inventoryValuePaise ?? 0) / 100).toFixed(2)}</p>)}</div></div>{batch.processingLossKg > 0 && <p className="pb-2 text-xs text-amber-800">Documented loss value: ₹{(batch.lossValuePaise / 100).toFixed(2)}</p>}</details>)}</div>{!batches.length && <p className="py-3 text-sm text-slate-500">No processing batches have been recorded.</p>}</div>
  </section>;
}
