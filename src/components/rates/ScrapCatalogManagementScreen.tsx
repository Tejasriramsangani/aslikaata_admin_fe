'use client';
/* eslint-disable @next/next/no-img-element -- catalog URLs and local blob previews are runtime-managed */

import { ImageIcon, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { Button, DialogSurface, Skeleton, StatusBadge } from '../ui';
import { CrudModal } from '../ui/CrudModal';
import { normalizeExpectedUpdatedAt } from '../../lib/timestamp';
import { ProductTransactionsDialog } from './ProductTransactionsDialog';
import { RatePublishDialog } from './RatePublishDialog';
import { RateHistoryDialog } from './RateHistoryDialog';
import { BulkRateUpdateDialog } from './BulkRateUpdateDialog';
import { ScrapTypesManagementPanel } from './ScrapTypesManagementPanel';

type Category = { id: string; name: string; code: string; description?: string; iconUrl?: string | null; isActive: boolean; archivedAt?: string | null; updatedAt: string; displayOrder: number; productCount?: number };
type Material = {
  id: string; name: string; code: string; description?: string; displayOrder?: number; isActive: boolean; archivedAt?: string | null; categoryId: string; pricingModel: 'FIXED_PER_KG' | 'FIXED_PER_PIECE' | 'RANGE_PER_PIECE'; categoryName: string;
  categoryCode: string; categoryActive: boolean; categoryUpdatedAt: string; categoryIconUrl?: string | null; imageUrl?: string | null; pricingUnit: 'KG' | 'PIECE';
  activeRateId?: string; ratePerKgPaise?: number; indicativeMinPerKgPaise?: number | null; indicativeMaxPerKgPaise?: number | null; ratePerPiecePaise?: number; minimumPerPiecePaise?: number; maximumPerPiecePaise?: number; isSyntheticTestRate?: boolean; rateEffectiveFrom?: string; updatedAt: string;
};
type Directory = {
  items: Material[]; total: number; page: number; limit: number;
  summary: { total: number; active: number; inactive: number; unpriced: number };
  categories: Category[];
};
type CategoryDirectory = { items: Category[]; total: number; page: number; limit: number };
type RateHistory = { items: Array<{ id: string; ratePerKgPaise?: number; ratePerPiecePaise?: number; minimumPerPiecePaise?: number; maximumPerPiecePaise?: number; pricingModel: 'FIXED_PER_KG' | 'FIXED_PER_PIECE' | 'RANGE_PER_PIECE'; changeReason?: string; effectiveFrom: string; effectiveTo?: string | null; actor: { name: string; role: string } }>; total: number; page: number; limit: number };
type ImageConfig = { enabled: boolean; provider: string | null; maxMb: number; acceptedMimeTypes: string[] };
type ImageTarget = { targetType: 'CATEGORY' | 'MATERIAL'; targetId: string; expectedUpdatedAt: string; currentUrl?: string | null };
type SignedUpload = { uploadUrl: string; apiKey: string; timestamp: number; folder: string; publicId: string; allowedFormats: string; signature: string; maxMb: number };
type CloudinaryUploadResponse = { public_id: string; version: number; signature: string; secure_url: string; resource_type: string; format: string; bytes: number; width: number; height: number };

function imageTargetPayload(target: ImageTarget) {
  return {
    targetType: target.targetType,
    targetId: target.targetId,
    expectedUpdatedAt: target.expectedUpdatedAt,
  };
}

const controlClass = 'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
const formatDate = (value?: string) => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Unavailable';
const displayRate = (material: Material) => material.pricingModel === 'RANGE_PER_PIECE'
  ? `${rupees(material.minimumPerPiecePaise)}–${rupees(material.maximumPerPiecePaise)}/pc`
  : material.pricingModel === 'FIXED_PER_PIECE'
    ? `${rupees(material.ratePerPiecePaise)}/pc`
    : `${rupees(material.ratePerKgPaise)}/kg`;
const displayIndicativeRange = (material: Material) => material.pricingModel === 'FIXED_PER_KG' && material.indicativeMinPerKgPaise != null && material.indicativeMaxPerKgPaise != null
  ? `Indicative ${rupees(material.indicativeMinPerKgPaise)}–${rupees(material.indicativeMaxPerKgPaise)}/kg`
  : null;
const rupees = (paise?: number) => paise == null ? 'Not configured' : `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Metric({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return <div className="panel p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="num mt-1.5 text-2xl font-semibold">{value}</p>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>;
}

function cloudinaryUpload(file: File, signed: SignedUpload, onProgress: (value: number) => void): Promise<CloudinaryUploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', signed.uploadUrl);
    xhr.upload.onprogress = (event) => event.lengthComputable && onProgress(Math.round((event.loaded / event.total) * 100));
    xhr.onerror = () => reject(new Error('Image upload failed. Check your connection and try again.'));
    xhr.onload = () => {
      let payload: Record<string, unknown> & { error?: { message?: string } } = {};
      try { payload = JSON.parse(xhr.responseText || '{}'); } catch { reject(new Error('Image storage returned an invalid response.')); return; }
      if (xhr.status < 200 || xhr.status >= 300) reject(new Error(payload?.error?.message || 'Image storage rejected the upload.'));
      else resolve(payload as unknown as CloudinaryUploadResponse);
    };
    const body = new FormData();
    body.append('file', file);
    body.append('api_key', signed.apiKey);
    body.append('timestamp', String(signed.timestamp));
    body.append('folder', signed.folder);
    body.append('public_id', signed.publicId);
    body.append('allowed_formats', signed.allowedFormats);
    body.append('signature', signed.signature);
    xhr.send(body);
  });
}

function CatalogImageEditor({ config, target, label, onComplete, onError }: { config: ImageConfig | null; target: ImageTarget; label: string; onComplete: (message: string) => void; onError: (message: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const selectFile = (next: File | undefined) => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null); setPreview(''); setProgress(0);
    if (!next) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(next.type)) { onError('Choose a PNG, JPEG or WebP image.'); return; }
    if (config && next.size > config.maxMb * 1024 * 1024) { onError(`Image must be ${config.maxMb} MB or smaller.`); return; }
    setFile(next); setPreview(URL.createObjectURL(next));
  };

  const publish = async () => {
    if (!file || !config?.enabled) return;
    setBusy(true); setProgress(1);
    try {
      const signedResult = await adminApiClient.post<SignedUpload>('/admin/catalog/images/sign', imageTargetPayload(target));
      if (!signedResult.success) throw new Error(signedResult.error || 'Image upload could not be authorized.');
      const uploaded = await cloudinaryUpload(file, signedResult.data, setProgress);
      const committed = await adminApiClient.post('/admin/catalog/images/commit', {
        ...imageTargetPayload(target), publicId: uploaded.public_id, version: uploaded.version, signature: uploaded.signature,
        secureUrl: uploaded.secure_url, resourceType: uploaded.resource_type, format: uploaded.format,
        bytes: uploaded.bytes, width: uploaded.width, height: uploaded.height,
      });
      if (!committed.success) throw new Error(committed.error || 'The uploaded image could not be published.');
      if (preview) URL.revokeObjectURL(preview);
      onComplete(`${label} image published successfully.`);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Image upload failed.');
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!target.currentUrl || !window.confirm(`Remove the current ${label.toLowerCase()} image?`)) return;
    setBusy(true);
    try {
      const result = await adminApiClient.post('/admin/catalog/images/remove', imageTargetPayload(target));
      if (!result.success) throw new Error(result.error || 'Image could not be removed.');
      onComplete(`${label} image removed. A text fallback will be shown.`);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Image could not be removed. Check your connection and try again.');
      setBusy(false);
    }
  };

  return <div className="col-span-full rounded-md border bg-muted/30 p-3">
    <p className="text-xs font-semibold">{label} image</p>
    <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-card">{preview || target.currentUrl ? <img src={preview || target.currentUrl || ''} alt={`${label} preview`} className="size-full object-cover" /> : <ImageIcon className="size-6 text-muted-foreground" aria-hidden="true" />}</div>
      <div className="min-w-0 flex-1">
        {!config ? <p className="text-xs text-muted-foreground">Checking image storage…</p> : config.enabled ? <><input aria-label={`Choose ${label.toLowerCase()} image`} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => selectFile(event.target.files?.[0])} className="block w-full text-xs file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-xs file:font-medium" /><p className="mt-1 text-xs text-muted-foreground">PNG, JPEG or WebP · up to {config.maxMb} MB. Changes publish only after server verification.</p></> : <p className="rounded-md bg-cream p-2 text-xs text-warning">Image publishing is disabled until durable storage is configured.</p>}
        {busy && <div className="mt-2" aria-live="polite"><div className="h-1.5 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div><p className="num mt-1 text-xs text-muted-foreground">Uploading {progress}%</p></div>}
      </div>
      <div className="flex shrink-0 gap-2"><Button size="sm" leadingIcon={<Upload />} disabled={!file || !config?.enabled || busy} loading={busy} onClick={() => void publish()}>{target.currentUrl ? 'Replace' : 'Upload'}</Button>{target.currentUrl && <Button size="sm" variant="outline" leadingIcon={<Trash2 />} disabled={busy} onClick={() => void remove()}>Remove</Button>}</div>
    </div>
  </div>;
}

export function ScrapCatalogManagementScreen() {
  const router = useRouter();
  const [managementView, setManagementView] = useState<'categories' | 'products' | 'rates' | 'history' | 'scrap-types'>('categories');
  const [data, setData] = useState<Directory | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [status, setStatus] = useState('ACTIVE');
  const [categoryId, setCategoryId] = useState('');
  const [sort, setSort] = useState('display-order');
  const [page, setPage] = useState(1);
  const [categoryPage, setCategoryPage] = useState(1);
  const [categoryQuery, setCategoryQuery] = useState('');
  const [categoryStatus, setCategoryStatus] = useState('');
  const [categorySort, setCategorySort] = useState('display-order');
  const [categoryDirectory, setCategoryDirectory] = useState<CategoryDirectory | null>(null);
  const [categoryLoading, setCategoryLoading] = useState(true);
  const [categoryError, setCategoryError] = useState('');
  const [reload, setReload] = useState(0);
  const [categoryForm, setCategoryForm] = useState<null | { id?: string; name: string; code: string; description: string; displayOrder: number; iconUrl?: string | null; isActive: boolean; archived: boolean; updatedAt?: string }>(null);
  const [materialForm, setMaterialForm] = useState<null | { id?: string; name: string; code: string; description: string; displayOrder: number; imageUrl?: string | null; categoryId: string; pricingModel: 'FIXED_PER_KG' | 'FIXED_PER_PIECE' | 'RANGE_PER_PIECE'; originalPricingModel?: 'FIXED_PER_KG' | 'FIXED_PER_PIECE' | 'RANGE_PER_PIECE'; expectedRateId?: string; ratePerKg: string; ratePerPiece: string; minimumPerPiece: string; maximumPerPiece: string; pricingChangeReason: string; isActive: boolean; archived: boolean; updatedAt?: string }>(null);
  const [rateForm, setRateForm] = useState<null | { material: Material; rupees: string }>(null);
  const [historyMaterial, setHistoryMaterial] = useState<Material | null>(null);
  const [transactionMaterial, setTransactionMaterial] = useState<Material | null>(null);
  const [detailMaterial, setDetailMaterial] = useState<Material | null>(null);
  const [imagePreview, setImagePreview] = useState<Material | null>(null);
  const [publishMaterial, setPublishMaterial] = useState<Material | null>(null);
  const [history, setHistory] = useState<RateHistory | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [replacingCatalog, setReplacingCatalog] = useState(false);
  const [imageConfig, setImageConfig] = useState<ImageConfig | null>(null);
  const [bulkRatesOpen, setBulkRatesOpen] = useState(false);

  useEffect(() => {
    void adminApiClient.get<ImageConfig>('/admin/catalog/images/config').then((result) => {
      if (result.success) setImageConfig(result.data);
      else setError(result.error || 'Image storage status is unavailable.');
    });
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '15', sort });
    if (deferredQuery.trim()) params.set('q', deferredQuery.trim());
    if (status) params.set('status', status);
    if (categoryId) params.set('categoryId', categoryId);
    void adminApiClient.get<Directory>(`/admin/catalog/materials?${params}`).then((result) => {
      if (!active) return;
      if (result.success) { setData(result.data); setError(''); }
      else { setData(null); setError(result.error || 'Scrap catalog is unavailable.'); }
    });
    return () => { active = false; };
  }, [page, deferredQuery, status, categoryId, sort, reload]);

  useEffect(() => {
    let active = true;
    setCategoryLoading(true);
    setCategoryError('');
    const params = new URLSearchParams({ page: String(categoryPage), limit: '15', sort: categorySort });
    if (categoryQuery.trim()) params.set('q', categoryQuery.trim());
    if (categoryStatus) params.set('status', categoryStatus);
    void adminApiClient.get<CategoryDirectory>(`/admin/catalog/categories?${params}`).then((result) => {
      if (!active) return;
      if (result.success) {
        setCategoryDirectory(result.data);
        setCategoryError('');
      } else {
        setCategoryError(result.error || 'Categories are unavailable.');
      }
      setCategoryLoading(false);
    }).catch(() => {
      if (!active) return;
      setCategoryError('Categories could not be loaded. Check the connection and retry.');
      setCategoryLoading(false);
    });
    return () => { active = false; };
  }, [categoryPage, categoryQuery, categoryStatus, categorySort, reload]);

  useEffect(() => {
    if (!historyMaterial) return;
    let active = true;
    void adminApiClient.get<RateHistory>(`/admin/catalog/materials/${historyMaterial.id}/rate-history?page=${historyPage}&limit=15`).then((result) => {
      if (!active) return;
      if (result.success) setHistory(result.data);
      else setError(result.error || 'Rate history is unavailable.');
    });
    return () => { active = false; };
  }, [historyMaterial, historyPage]);

  const refresh = (message?: string) => {
    if (message) setNotice(message);
    setReload((value) => value + 1);
  };

  const applyFinalCatalog = async () => {
    setReplacingCatalog(true);
    setError('');
    try {
      const result = await adminApiClient.post<string>('/admin/catalog/seed', {});
      if (!result.success) { setError(result.error || 'The catalogue could not be reconciled.'); return; }
      refresh(typeof result.data === 'string' ? result.data : 'Final catalogue applied. Refresh the Customer and Employee apps to load current data.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The catalogue could not be reconciled.');
    } finally {
      setReplacingCatalog(false);
    }
  };

  const setCategoryArchived = async (category: Category, archived: boolean) => {
    if (!window.confirm(`${archived ? 'Archive' : 'Restore'} ${category.name}?`)) return;
    const expectedUpdatedAt = normalizeExpectedUpdatedAt(category.updatedAt);
    const result = await adminApiClient.patch(`/admin/catalog/categories/${category.id}`, { expectedUpdatedAt, archived });
    if (!result.success) { setError(result.error || 'Category status could not be changed.'); return; }
    refresh(`Category ${archived ? 'archived' : 'restored'}.`);
  };

  const deleteEntity = async (path: string, name: string, kind: string) => {
    if (!window.confirm(`Permanently delete ${kind} ?${name}?? This is allowed only when no business history depends on it.`)) return;
    const result = await adminApiClient.delete(path);
    if (!result.success) { setError(result.error || `${kind} cannot be deleted while dependencies exist.`); return; }
    refresh(`${kind} deleted.`);
  };

  const setProductArchived = async (product: Material, archived: boolean) => {
    const expectedUpdatedAt = normalizeExpectedUpdatedAt(product.updatedAt);
    const result = await adminApiClient.patch(`/admin/catalog/products/${product.id}`, { expectedUpdatedAt, archived });
    if (!result.success) { setError(result.error || 'Product status could not be changed.'); return; }
    refresh(`Product ${archived ? 'archived' : 'restored'}.`);
  };

  const saveCategory = async () => {
    if (!categoryForm || !categoryForm.name.trim() || !categoryForm.code.trim()) return;
    setSaving(true);
    const result = categoryForm.id
      ? await adminApiClient.patch(`/admin/catalog/categories/${categoryForm.id}`, { name: categoryForm.name.trim(), description: categoryForm.description.trim(), displayOrder: categoryForm.displayOrder, isActive: categoryForm.isActive, archived: categoryForm.archived, expectedUpdatedAt: normalizeExpectedUpdatedAt(categoryForm.updatedAt) })
      : await adminApiClient.post('/admin/catalog/categories', { name: categoryForm.name.trim(), code: categoryForm.code.trim().toUpperCase(), description: categoryForm.description.trim(), displayOrder: categoryForm.displayOrder });
    setSaving(false);
    if (!result.success) { setError(result.error || 'Category could not be saved.'); return; }
    if (!categoryForm.id) {
      setCategoryPage(1);
      setCategoryQuery('');
      setCategoryStatus('ACTIVE');
    }
    setCategoryForm(null);
    refresh(`Category ${categoryForm.id ? 'updated' : 'created'} successfully.`);
  };

  const saveMaterial = async () => {
    if (!materialForm || !materialForm.name.trim() || !materialForm.code.trim() || !materialForm.categoryId) return;
    const modelChange = Boolean(materialForm.id && materialForm.pricingModel !== materialForm.originalPricingModel);
    const rateValue = (value: string) => Number.isFinite(Number(value)) && Math.round(Number(value) * 100) >= 1 && Math.round(Number(value) * 100) <= 100_000_000;
    if (modelChange) {
      const validRate = materialForm.pricingModel === 'FIXED_PER_KG' ? rateValue(materialForm.ratePerKg)
        : materialForm.pricingModel === 'FIXED_PER_PIECE' ? rateValue(materialForm.ratePerPiece)
          : rateValue(materialForm.minimumPerPiece) && rateValue(materialForm.maximumPerPiece) && Number(materialForm.minimumPerPiece) <= Number(materialForm.maximumPerPiece);
      if (!validRate) { setError('Enter a valid positive rate for the selected pricing model. The minimum must not exceed the maximum.'); return; }
      if (!materialForm.pricingChangeReason.trim()) { setError('Enter a reason for changing the pricing model.'); return; }
      if (!window.confirm(`Change ${materialForm.name} from ${materialForm.originalPricingModel?.replaceAll('_', ' ')} to ${materialForm.pricingModel.replaceAll('_', ' ')} and publish the entered rate as a new revision? Existing purchases remain unchanged.`)) return;
    }
    setSaving(true);
    const result = materialForm.id
      ? await adminApiClient.patch(`/admin/catalog/products/${materialForm.id}`, { name: materialForm.name.trim(), description: materialForm.description.trim(), displayOrder: materialForm.displayOrder, categoryId: materialForm.categoryId, isActive: materialForm.isActive, archived: materialForm.archived, expectedUpdatedAt: normalizeExpectedUpdatedAt(materialForm.updatedAt), ...(materialForm.pricingModel !== materialForm.originalPricingModel ? { pricingModel: materialForm.pricingModel, expectedRateId: materialForm.expectedRateId, ratePerKg: materialForm.ratePerKg.trim() ? Math.round(Number(materialForm.ratePerKg) * 100) : undefined, ratePerPiece: materialForm.ratePerPiece.trim() ? Math.round(Number(materialForm.ratePerPiece) * 100) : undefined, minimumPerPiece: materialForm.minimumPerPiece.trim() ? Math.round(Number(materialForm.minimumPerPiece) * 100) : undefined, maximumPerPiece: materialForm.maximumPerPiece.trim() ? Math.round(Number(materialForm.maximumPerPiece) * 100) : undefined, pricingChangeReason: materialForm.pricingChangeReason.trim() } : {}) })
      : await adminApiClient.post('/admin/catalog/products', { name: materialForm.name.trim(), code: materialForm.code.trim().toUpperCase(), description: materialForm.description.trim(), displayOrder: materialForm.displayOrder, categoryId: materialForm.categoryId, pricingModel: materialForm.pricingModel });
    setSaving(false);
    if (!result.success) { setError(result.error || 'Material could not be saved.'); return; }
    if (!materialForm.id) {
      setPage(1);
      setQuery('');
      setStatus('ACTIVE');
      setCategoryId(materialForm.categoryId);
      const saved = result.data as (Partial<Material> & { _id?: string }) | undefined;
      const savedId = saved?.id || saved?._id;
      if (savedId && saved?.updatedAt) {
        setMaterialForm({ ...materialForm, id: savedId, originalPricingModel: materialForm.pricingModel, updatedAt: saved.updatedAt, imageUrl: saved.imageUrl || null });
        refresh('Product created. Add its image before closing this editor.');
        return;
      }
    }
    setMaterialForm(null);
    refresh(`Material ${materialForm.id ? 'updated' : 'created'} successfully.`);
  };

  const saveRate = async () => {
    if (!rateForm) return;
    const value = Number(rateForm.rupees);
    if (!Number.isFinite(value) || value <= 0 || Math.round(value * 100) > 100_000_000) {
      setError('Enter a valid positive purchase rate in rupees per kilogram.');
      return;
    }
    setSaving(true);
    const result = await adminApiClient.post('/admin/catalog/rates', {
      productId: rateForm.material.id,
      expectedRateId: rateForm.material.activeRateId,
      pricingUnit: 'KG',
      ratePerKg: Math.round(value * 100),
    });
    setSaving(false);
    if (!result.success) { setError(result.error || 'Rate could not be saved.'); return; }
    setRateForm(null);
    refresh('New immutable purchase rate saved successfully.');
  };

  const openHistory = (material: Material) => {
    setHistoryPage(1);
    setHistory(null);
    setHistoryMaterial(material);
  };

  return <div className="flex flex-col gap-4">
    {imagePreview?.imageUrl && <DialogSurface label={`${imagePreview.name} image preview`} onClose={() => setImagePreview(null)} className="w-full max-w-2xl bg-card p-4"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">{imagePreview.name}</h2><p className="text-xs text-muted-foreground">Saved product image</p></div><Button variant="outline" size="sm" onClick={() => setImagePreview(null)}>Close</Button></div><div className="mt-4 flex max-h-[70vh] justify-center overflow-hidden rounded-md border bg-muted"><img src={imagePreview.imageUrl} alt={`${imagePreview.name} catalogue image`} className="max-h-[70vh] max-w-full object-contain" /></div></DialogSurface>}
    {transactionMaterial && <ProductTransactionsDialog productId={transactionMaterial.id} productName={transactionMaterial.name} onClose={() => setTransactionMaterial(null)} />}
      {detailMaterial && (
        <CrudModal
          open={Boolean(detailMaterial)}
          onClose={() => setDetailMaterial(null)}
          title={detailMaterial.name}
          description={`Material code: ${detailMaterial.code} · Category: ${detailMaterial.categoryName || '—'}`}
          size="lg"
          primaryLabel="Edit Material"
          onPrimary={() => {
            const m = detailMaterial;
            setDetailMaterial(null);
            setMaterialForm({ id: m.id, name: m.name, code: m.code, description: m.description || '', displayOrder: m.displayOrder || 0, imageUrl: m.imageUrl, categoryId: m.categoryId, pricingModel: m.pricingModel, originalPricingModel: m.pricingModel, expectedRateId: m.activeRateId, ratePerKg: '', ratePerPiece: '', minimumPerPiece: '', maximumPerPiece: '', pricingChangeReason: '', isActive: m.isActive, archived: Boolean(m.archivedAt), updatedAt: m.updatedAt });
          }}
          cancelLabel="Close"
        >
          <div className="grid gap-4 sm:grid-cols-2 text-sm">
            <div className="space-y-2">
              <p><span className="font-semibold text-[#5B7062]">Pricing Model:</span> {detailMaterial.pricingModel}</p>
              <p><span className="font-semibold text-[#5B7062]">Current Rate:</span> {detailMaterial.ratePerKgPaise ? rupees(detailMaterial.ratePerKgPaise) : '—'}</p>
              <p><span className="font-semibold text-[#5B7062]">Status:</span> {detailMaterial.archivedAt ? 'Archived' : detailMaterial.isActive ? 'Active' : 'Inactive'}</p>
              <p><span className="font-semibold text-[#5B7062]">Display Order:</span> {detailMaterial.displayOrder ?? 0}</p>
              {detailMaterial.description && <p><span className="font-semibold text-[#5B7062]">Description:</span> {detailMaterial.description}</p>}
            </div>
            {detailMaterial.imageUrl && (
              <div className="flex items-center justify-center rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-3">
                <img src={detailMaterial.imageUrl} alt={detailMaterial.name} className="max-h-40 rounded-lg object-contain" />
              </div>
            )}
          </div>
        </CrudModal>
      )}
    {publishMaterial && <RatePublishDialog key={publishMaterial.id} material={publishMaterial} onClose={() => setPublishMaterial(null)} onPublished={() => { setPublishMaterial(null); refresh('New immutable rate published.'); }} />}
    {bulkRatesOpen && <BulkRateUpdateDialog onClose={() => setBulkRatesOpen(false)} onPublished={() => { setBulkRatesOpen(false); refresh('Bulk rate revisions published atomically.'); }} />}
    <div className="order-0 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-xl font-bold tracking-tight">Scrap Catalogue & Rates</h1><p className="mt-1 text-sm text-muted-foreground">Manage categories, products and published buying rates.</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" leadingIcon={<RefreshCw />} onClick={() => refresh()}>Refresh</Button><Button variant="outline" size="sm" loading={replacingCatalog} disabled={replacingCatalog} onClick={() => void applyFinalCatalog()}>Apply finalized catalog</Button><Button variant="outline" size="sm" onClick={() => { setManagementView('rates'); setBulkRatesOpen(true); }}>Update Scrap Rates</Button><Button variant="outline" size="sm" leadingIcon={<Plus />} onClick={() => { setManagementView('categories'); setCategoryForm({ name: '', code: '', description: '', displayOrder: 0, isActive: true, archived: false }); }}>New category</Button><Button size="sm" leadingIcon={<Plus />} onClick={() => { setManagementView('products'); setMaterialForm({ name: '', code: '', description: '', displayOrder: 0, categoryId: data?.categories.find((item) => item.isActive && !item.archivedAt)?.id || '', pricingModel: 'FIXED_PER_KG', ratePerKg: '', ratePerPiece: '', minimumPerPiece: '', maximumPerPiece: '', pricingChangeReason: '', isActive: true, archived: false }); }}>New product</Button></div>
    </div>

    <nav role="tablist" aria-label="Scrap catalogue management" className="order-1 flex flex-wrap gap-1 rounded-lg border bg-card p-2 text-sm">
      {([
        ['categories', 'Categories', categoryDirectory?.total],
        ['products', 'Products', data?.total],
        ['rates', 'Scrap Rates', undefined],
        ['scrap-types', 'Scrap Types', undefined],
        ['history', 'Rate History', undefined],
      ] as const).map(([view, label, count]) => <button key={view} type="button" role="tab" aria-selected={managementView === view} onClick={() => setManagementView(view)} className={`rounded-md px-3 py-2 font-semibold transition-colors ${managementView === view ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'}`}>{label}{count != null && <span className="ml-1.5 text-xs opacity-75">{count}</span>}</button>)}
    </nav>

    <section className="order-2 grid grid-cols-2 gap-3 md:grid-cols-4"><Metric label="Materials" value={data?.summary.total ?? '—'} /><Metric label="Active" value={data?.summary.active ?? '—'} /><Metric label="Inactive" value={data?.summary.inactive ?? '—'} /><Metric label="Rate required" value={data?.summary.unpriced ?? '—'} hint="No active purchase rate" /></section>

    <section hidden={!['products', 'rates', 'history'].includes(managementView)} className="order-2 panel p-3"><div className="flex flex-wrap items-end gap-2">
      <label className="relative w-full max-w-xs text-xs text-muted-foreground">Search<span className="relative mt-1 block"><Search className="absolute left-2.5 top-2.5 size-4" /><input value={query} maxLength={80} onChange={(event) => { setPage(1); setQuery(event.target.value); }} placeholder="Material, code or category" className={`${controlClass} w-full pl-8`} /></span></label>
      <label className="text-xs text-muted-foreground">Category<select value={categoryId} onChange={(event) => { setPage(1); setCategoryId(event.target.value); }} className={`${controlClass} mt-1 block min-w-40`}><option value="">All categories</option>{data?.categories.filter((category) => category.isActive && !category.archivedAt).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="text-xs text-muted-foreground">Status<select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} className={`${controlClass} mt-1 block min-w-32`}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="ARCHIVED">Archived</option></select></label>
      <label className="text-xs text-muted-foreground">Sort<select value={sort} onChange={(event) => { setPage(1); setSort(event.target.value); }} className={`${controlClass} mt-1 block min-w-40`}><option value="display-order">Catalog display order</option><option value="name">Material name</option><option value="rate-high">Highest rate</option><option value="rate-low">Lowest rate</option><option value="updated-newest">Recently updated</option></select></label>
    </div></section>

    {notice && <p role="status" className="panel bg-soft-green p-3 text-sm text-success">{notice}</p>}
    {error && <p role="alert" className="panel border-destructive/30 bg-danger-soft p-3 text-sm text-destructive">{error}</p>}

    <section id="scrap-catalog-products" role="tabpanel" hidden={managementView !== 'products'} className="order-3 scroll-mt-24 panel overflow-hidden" aria-label="Products">
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>{['Material', 'Category', 'Purchase rate', 'Unit', 'Status', 'Last updated', 'Actions'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-2.5 font-semibold">{label}</th>)}</tr></thead><tbody>
        {!data ? Array.from({ length: 5 }, (_, index) => <tr key={index} className="border-t"><td colSpan={7} className="px-3 py-2.5"><Skeleton className="h-8" /></td></tr>) : data.items.length ? data.items.map((material) => <tr key={material.id} className="border-t hover:bg-secondary/60">
          <td className="min-w-44 px-3 py-2.5"><div className="flex items-center gap-2">{material.imageUrl ? <button type="button" aria-label={`Preview ${material.name} image`} onClick={() => setImagePreview(material)} className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><img src={material.imageUrl} alt="" className="size-full object-cover" /></button> : <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted" aria-label={`${material.name} image unavailable`}><ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" /></div>}<div><p className="font-medium">{material.name}</p><p className="num text-xs text-muted-foreground">{material.code}</p></div></div></td>
          <td className="px-3 py-2.5"><p>{material.categoryName}</p><p className="num text-xs text-muted-foreground">{material.categoryCode}</p></td>
          <td className="num whitespace-nowrap px-3 py-2.5 text-right font-semibold">{displayRate(material)}{displayIndicativeRange(material) && <span className="block text-[10px] font-normal text-muted-foreground">{displayIndicativeRange(material)}</span>}</td><td className="num px-3 py-2.5">{material.pricingModel === 'FIXED_PER_KG' ? 'KG' : 'PIECE'}</td>
          <td className="px-3 py-2.5"><StatusBadge status={material.archivedAt ? 'ARCHIVED' : material.isActive && material.categoryActive ? 'ACTIVE' : 'INACTIVE'}>{material.archivedAt ? 'Archived' : material.isActive && material.categoryActive ? 'Active' : 'Inactive'}</StatusBadge>{!material.categoryActive && <p className="mt-1 text-xs text-muted-foreground">Category inactive</p>}</td>
          <td className="num whitespace-nowrap px-3 py-2.5 text-xs">{formatDate(material.rateEffectiveFrom || material.updatedAt)}</td>
          <td className="px-3 py-2.5"><div className="flex flex-wrap items-center gap-1"><Button variant="ghost" size="sm" onClick={() => setDetailMaterial(material)}>Details</Button><Button variant="ghost" size="sm" onClick={() => setMaterialForm({ id: material.id, name: material.name, code: material.code, description: material.description || '', displayOrder: material.displayOrder || 0, imageUrl: material.imageUrl, categoryId: material.categoryId, pricingModel: material.pricingModel, originalPricingModel: material.pricingModel, expectedRateId: material.activeRateId, ratePerKg: '', ratePerPiece: '', minimumPerPiece: '', maximumPerPiece: '', pricingChangeReason: '', isActive: material.isActive, archived: Boolean(material.archivedAt), updatedAt: material.updatedAt })}>Edit</Button><Button variant="ghost" size="sm" onClick={() => setTransactionMaterial(material)}>Transactions</Button><Button variant="ghost" size="sm" onClick={() => void setProductArchived(material, !material.archivedAt)}>{material.archivedAt ? 'Restore' : 'Archive'}</Button><Button variant="ghost" size="sm" onClick={() => void deleteEntity(`/admin/catalog/products/${material.id}`, material.name, 'product')}>Delete</Button></div></td>
        </tr>) : <tr><td colSpan={7} className="p-10 text-center text-sm text-muted-foreground">No materials match the selected filters.</td></tr>}
      </tbody></table></div>
      <footer className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground"><span>{data?.total ?? '—'} materials</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="num">Page {page}{data ? ` / ${Math.max(1, Math.ceil(data.total / data.limit))}` : ''}</span><Button variant="outline" size="sm" disabled={!data || page * data.limit >= data.total} onClick={() => setPage((value) => value + 1)}>Next</Button></div></footer>
    </section>

    <section role="tabpanel" hidden={managementView !== 'scrap-types'} className="order-3" aria-label="Scrap Types">
      <ScrapTypesManagementPanel categories={data?.categories || []} products={data?.items || []} />
    </section>

    <section role="tabpanel" hidden={managementView !== 'rates'} className="order-3 panel overflow-hidden" aria-label="Published scrap rates">
      <div className="border-b p-4"><h2 className="font-semibold">Published Scrap Rates</h2><p className="mt-1 text-sm text-muted-foreground">Buying prices returned by the catalogue API. Publishing creates an immutable rate revision.</p></div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Product</th><th className="p-3">Category</th><th className="p-3">Current buying price</th><th className="p-3">Last updated</th><th className="p-3">Actions</th></tr></thead><tbody>{!data ? <tr><td colSpan={5} className="p-3"><Skeleton className="h-9" /></td></tr> : data.items.map((material) => <tr key={material.id} className="border-t"><td className="p-3"><span className="font-medium">{material.name}</span><span className="block text-xs text-muted-foreground">{material.code}</span></td><td className="p-3">{material.categoryName}</td><td className="p-3"><span className="font-semibold">{displayRate(material)}</span><span className="ml-2 text-xs text-muted-foreground">{material.isSyntheticTestRate ? 'Test rate · not used operationally' : material.activeRateId ? 'Published' : 'No published rate'}</span></td><td className="p-3 text-xs">{formatDate(material.rateEffectiveFrom || material.updatedAt)}</td><td className="p-3"><div className="flex gap-2"><Button size="sm" onClick={() => setPublishMaterial(material)}>{material.activeRateId ? 'Update rate' : 'Publish rate'}</Button><Button size="sm" variant="outline" onClick={() => openHistory(material)}>History</Button></div></td></tr>)}</tbody></table>{data && data.items.length === 0 && <p className="p-4 text-sm text-muted-foreground">No products match the current filters.</p>}</div>
      <footer className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground"><span>{data?.total ?? '—'} products</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span>Page {page}{data ? ` / ${Math.max(1, Math.ceil(data.total / data.limit))}` : ''}</span><Button variant="outline" size="sm" disabled={!data || page * data.limit >= data.total} onClick={() => setPage((value) => value + 1)}>Next</Button></div></footer>
    </section>

    <section role="tabpanel" hidden={managementView !== 'history'} className="order-3 panel overflow-hidden" aria-label="Rate revision history">
      <div className="border-b p-4"><h2 className="font-semibold">Rate History</h2><p className="mt-1 text-sm text-muted-foreground">Open a product?s saved, effective-dated revisions and change details.</p></div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Product</th><th className="p-3">Category</th><th className="p-3">Current published price</th><th className="p-3">History</th></tr></thead><tbody>{!data ? <tr><td colSpan={4} className="p-3"><Skeleton className="h-9" /></td></tr> : data.items.map((material) => <tr key={material.id} className="border-t"><td className="p-3"><span className="font-medium">{material.name}</span><span className="block text-xs text-muted-foreground">{material.code}</span></td><td className="p-3">{material.categoryName}</td><td className="p-3">{displayRate(material)}</td><td className="p-3"><Button size="sm" variant="outline" onClick={() => openHistory(material)}>View revisions</Button></td></tr>)}</tbody></table>{data && data.items.length === 0 && <p className="p-4 text-sm text-muted-foreground">No products match the current filters.</p>}</div>
      <footer className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground"><span>{data?.total ?? '—'} products</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span>Page {page}{data ? ` / ${Math.max(1, Math.ceil(data.total / data.limit))}` : ''}</span><Button variant="outline" size="sm" disabled={!data || page * data.limit >= data.total} onClick={() => setPage((value) => value + 1)}>Next</Button></div></footer>
    </section>
    <section id="scrap-catalog-categories" role="tabpanel" hidden={managementView !== 'categories'} className="order-3 scroll-mt-24 panel overflow-hidden"><div className="border-b p-3"><h2 className="text-sm font-semibold">Categories</h2><p className="mt-1 text-xs text-muted-foreground">Categories and linked product counts.</p><div className="mt-3 flex flex-wrap items-end gap-2"><label className="text-xs">Search<input className={`${controlClass} mt-1 block w-52`} value={categoryQuery} onChange={(event) => { setCategoryPage(1); setCategoryQuery(event.target.value); }} placeholder="Name, code or description" /></label><label className="text-xs">Status<select className={`${controlClass} mt-1 block`} value={categoryStatus} onChange={(event) => { setCategoryPage(1); setCategoryStatus(event.target.value); }}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="ARCHIVED">Archived</option></select></label><label className="text-xs">Sort<select className={`${controlClass} mt-1 block`} value={categorySort} onChange={(event) => { setCategoryPage(1); setCategorySort(event.target.value); }}><option value="display-order">Display order</option><option value="name">Name</option><option value="updated-newest">Recently updated</option></select></label></div></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/60 text-left text-xs uppercase text-muted-foreground"><tr><th className="p-2">Category</th><th className="p-2">Products</th><th className="p-2">Status</th><th className="p-2">Updated</th><th className="p-2">Actions</th></tr></thead><tbody>{categoryDirectory?.items.map((category) => <tr key={category.id} className="border-t"><td className="p-2"><div className="flex items-center gap-2">{category.iconUrl ? <img src={category.iconUrl} alt="" className="size-8 rounded object-cover" /> : <ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />}<span><strong>{category.name}</strong><small className="block text-muted-foreground">{category.code}</small></span></div></td><td className="p-2">{category.productCount ?? 0}</td><td className="p-2"><StatusBadge status={category.archivedAt ? 'ARCHIVED' : category.isActive ? 'ACTIVE' : 'INACTIVE'}>{category.archivedAt ? 'Archived' : category.isActive ? 'Active' : 'Inactive'}</StatusBadge></td><td className="p-2 text-xs">{formatDate(category.updatedAt)}</td><td className="p-2"><Button size="sm" variant="ghost" onClick={() => setCategoryForm({ id: category.id, name: category.name, code: category.code, description: category.description || '', displayOrder: category.displayOrder, iconUrl: category.iconUrl, isActive: category.isActive, archived: Boolean(category.archivedAt), updatedAt: category.updatedAt })}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void setCategoryArchived(category, !category.archivedAt)}>{category.archivedAt ? 'Restore' : 'Archive'}</Button><Button size="sm" variant="ghost" onClick={() => void deleteEntity(`/admin/catalog/categories/${category.id}`, category.name, 'category')}>Delete</Button></td></tr>)}</tbody></table>{categoryLoading ? <p className="p-3 text-xs text-muted-foreground">Loading categories…</p> : categoryError ? <p role="alert" className="p-3 text-xs text-destructive">{categoryError}</p> : categoryDirectory?.items.length === 0 && <p className="p-3 text-xs text-muted-foreground">{categoryDirectory.total === 0 && !categoryQuery.trim() && !categoryStatus ? 'No categories configured.' : 'No categories match these filters.'}</p>}</div><footer className="flex items-center justify-between border-t p-3 text-xs text-muted-foreground"><span>{categoryDirectory?.total ?? '—'} categories</span><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={categoryPage <= 1} onClick={() => setCategoryPage((value) => value - 1)}>Previous</Button><span>Page {categoryPage} / {Math.max(1, Math.ceil((categoryDirectory?.total ?? 0) / (categoryDirectory?.limit ?? 15)))}</span><Button size="sm" variant="outline" disabled={!categoryDirectory || categoryPage * categoryDirectory.limit >= categoryDirectory.total} onClick={() => setCategoryPage((value) => value + 1)}>Next</Button></div></footer></section>

    {categoryForm && <DialogSurface label="Category editor" onClose={() => setCategoryForm(null)} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto bg-card p-4"><h2 className="text-lg font-bold">{categoryForm.id ? 'Edit category' : 'Create category'}</h2><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs">Name<input className={`${controlClass} mt-1 w-full`} value={categoryForm.name} maxLength={80} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} /></label><label className="text-xs">Code<input disabled={Boolean(categoryForm.id)} className={`${controlClass} mt-1 w-full uppercase`} value={categoryForm.code} maxLength={40} onChange={(event) => setCategoryForm({ ...categoryForm, code: event.target.value })} /></label><label className="col-span-full text-xs">Description<textarea className={`${controlClass} mt-1 w-full`} maxLength={500} value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} /></label><label className="text-xs">Display order<input type="number" min="0" className={`${controlClass} mt-1 w-full`} value={categoryForm.displayOrder} onChange={(event) => setCategoryForm({ ...categoryForm, displayOrder: Number(event.target.value) })} /></label>{categoryForm.id && categoryForm.updatedAt ? <CatalogImageEditor config={imageConfig} label="Category" target={{ targetType: 'CATEGORY', targetId: categoryForm.id, expectedUpdatedAt: categoryForm.updatedAt, currentUrl: categoryForm.iconUrl }} onError={setError} onComplete={(message) => { setCategoryForm(null); refresh(message); }} /> : <p className="col-span-full rounded-md bg-muted p-3 text-xs text-muted-foreground">Save the category before adding its image.</p>}{categoryForm.id && <><label className="col-span-full flex items-center gap-2 text-sm"><input type="checkbox" checked={categoryForm.isActive} onChange={(event) => setCategoryForm({ ...categoryForm, isActive: event.target.checked })} />Available for new pickup selection</label><label className="col-span-full flex items-center gap-2 text-sm"><input type="checkbox" checked={categoryForm.archived} onChange={(event) => setCategoryForm({ ...categoryForm, archived: event.target.checked })} />Archived (restore by clearing)</label></>}</div><div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setCategoryForm(null)}>Cancel</Button><Button loading={saving} onClick={() => void saveCategory()}>Save category</Button></div></DialogSurface>}
    {materialForm && <DialogSurface label="Product editor" onClose={() => setMaterialForm(null)} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto bg-card p-4"><h2 className="text-lg font-bold">{materialForm.id ? 'Edit product' : 'Create product'}</h2><p className="col-span-full -mt-2 text-xs text-muted-foreground">Pricing unit: {materialForm.pricingModel === 'FIXED_PER_KG' ? 'KG' : 'piece'} (follows the pricing model)</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs">Name<input className={`${controlClass} mt-1 w-full`} value={materialForm.name} maxLength={80} onChange={(event) => setMaterialForm({ ...materialForm, name: event.target.value })} /></label><label className="text-xs">SKU / code<input disabled={Boolean(materialForm.id)} className={`${controlClass} mt-1 w-full uppercase`} value={materialForm.code} maxLength={40} onChange={(event) => setMaterialForm({ ...materialForm, code: event.target.value })} /></label><label className="col-span-full text-xs">Description<textarea className={`${controlClass} mt-1 w-full`} maxLength={1000} value={materialForm.description} onChange={(event) => setMaterialForm({ ...materialForm, description: event.target.value })} /></label><label className="text-xs">Category<select className={`${controlClass} mt-1 w-full`} value={materialForm.categoryId} onChange={(event) => setMaterialForm({ ...materialForm, categoryId: event.target.value })}>{data?.categories.filter((item) => (item.isActive && !item.archivedAt) || item.id === materialForm.categoryId).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="text-xs">Display order<input type="number" min="0" className={`${controlClass} mt-1 w-full`} value={materialForm.displayOrder} onChange={(event) => setMaterialForm({ ...materialForm, displayOrder: Number(event.target.value) })} /></label><div className="col-span-full rounded-lg border border-border bg-muted/20 p-3"><h3 className="text-sm font-semibold">Pricing Configuration</h3><label className="mt-2 block text-xs">Pricing Model<select aria-label="Pricing model" className={`${controlClass} mt-1 w-full`} value={materialForm.pricingModel} onChange={(event) => setMaterialForm({ ...materialForm, pricingModel: event.target.value as typeof materialForm.pricingModel, ratePerKg: '', ratePerPiece: '', minimumPerPiece: '', maximumPerPiece: '', pricingChangeReason: '' })}><option value="FIXED_PER_KG">Fixed per kg</option><option value="FIXED_PER_PIECE">Fixed per piece</option><option value="RANGE_PER_PIECE">Range per piece</option></select></label>{materialForm.id && materialForm.pricingModel === materialForm.originalPricingModel && <p className="mt-2 text-xs text-muted-foreground">Current published pricing: {(() => { const current = data?.items.find((item) => item.id === materialForm.id); return current ? displayRate(current) : 'Loading current rate'; })()}. To change the model, select a different option; a new rate revision will be required.</p>}{materialForm.id && materialForm.pricingModel !== materialForm.originalPricingModel && <div className="mt-3 grid gap-3 sm:grid-cols-2">{materialForm.pricingModel === 'FIXED_PER_KG' && <label className="text-xs">Purchase rate (₹ per kg)<input aria-label="Purchase rate per kg" type="number" min="0.01" max="1000000" step="0.01" className={`${controlClass} mt-1 w-full`} value={materialForm.ratePerKg} onChange={(event) => setMaterialForm({ ...materialForm, ratePerKg: event.target.value })} /></label>}{materialForm.pricingModel === 'FIXED_PER_PIECE' && <label className="text-xs">Purchase rate (₹ per piece)<input aria-label="Purchase rate per piece" type="number" min="0.01" max="1000000" step="0.01" className={`${controlClass} mt-1 w-full`} value={materialForm.ratePerPiece} onChange={(event) => setMaterialForm({ ...materialForm, ratePerPiece: event.target.value })} /></label>}{materialForm.pricingModel === 'RANGE_PER_PIECE' && <><label className="text-xs">Minimum (₹ per piece)<input aria-label="Minimum rate per piece" type="number" min="0.01" max="1000000" step="0.01" className={`${controlClass} mt-1 w-full`} value={materialForm.minimumPerPiece} onChange={(event) => setMaterialForm({ ...materialForm, minimumPerPiece: event.target.value })} /></label><label className="text-xs">Maximum (₹ per piece)<input aria-label="Maximum rate per piece" type="number" min="0.01" max="1000000" step="0.01" className={`${controlClass} mt-1 w-full`} value={materialForm.maximumPerPiece} onChange={(event) => setMaterialForm({ ...materialForm, maximumPerPiece: event.target.value })} />{Number(materialForm.minimumPerPiece) > Number(materialForm.maximumPerPiece) && <span className="text-destructive">Maximum must be at least the minimum.</span>}</label></> }<label className="col-span-full text-xs">Reason for pricing change<input aria-label="Pricing change reason" className={`${controlClass} mt-1 w-full`} maxLength={300} value={materialForm.pricingChangeReason} onChange={(event) => setMaterialForm({ ...materialForm, pricingChangeReason: event.target.value })} /></label><p className="col-span-full rounded-md bg-cream p-2 text-xs text-muted-foreground">The new rate is published as an immutable revision. Active pickups using this product must finish or be cancelled first. Existing purchase records keep their original model and rate.</p></div>}</div>{materialForm.id && <><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={materialForm.isActive} onChange={(event) => setMaterialForm({ ...materialForm, isActive: event.target.checked })} />Available for new pickups</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={materialForm.archived} onChange={(event) => setMaterialForm({ ...materialForm, archived: event.target.checked })} />Archived</label></>}{materialForm.id && materialForm.updatedAt ? <CatalogImageEditor config={imageConfig} label="Product" target={{ targetType: 'MATERIAL', targetId: materialForm.id, expectedUpdatedAt: materialForm.updatedAt, currentUrl: materialForm.imageUrl }} onError={setError} onComplete={(message) => { setMaterialForm(null); refresh(message); }} /> : <p className="col-span-full rounded-md bg-muted p-3 text-xs text-muted-foreground">Save the product before adding its image.</p>}</div><div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setMaterialForm(null)}>Cancel</Button><Button loading={saving} onClick={() => void saveMaterial()}>Save product</Button></div></DialogSurface>}
    {rateForm && <DialogSurface label="Purchase rate editor" onClose={() => setRateForm(null)} className="w-full max-w-md bg-card p-4"><h2 className="text-lg font-bold">Edit purchase rate</h2><p className="mt-1 text-sm text-muted-foreground">{rateForm.material.name} · current {rupees(rateForm.material.ratePerKgPaise)}/kg</p><label className="mt-4 block text-xs">Rate (₹ per kg)<input type="number" min="0.01" step="0.01" className={`${controlClass} mt-1 w-full`} value={rateForm.rupees} onChange={(event) => setRateForm({ ...rateForm, rupees: event.target.value })} /></label><label className="mt-3 block text-xs">Pricing unit<input disabled className={`${controlClass} mt-1 w-full`} value="KG" /></label><p className="mt-3 rounded-md bg-cream p-3 text-xs text-muted-foreground">Saving creates a new immutable rate version. Existing pickup measurements and completed settlements retain their stored rate snapshots.</p><div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setRateForm(null)}>Cancel</Button><Button loading={saving} onClick={() => void saveRate()}>Save new rate</Button></div></DialogSurface>}
    {historyMaterial && <RateHistoryDialog materialName={historyMaterial.name} history={history} onPageChange={(nextPage) => { setHistory(null); setHistoryPage(nextPage); }} onClose={() => { setHistoryMaterial(null); setHistory(null); }} />}
  </div>;
}
