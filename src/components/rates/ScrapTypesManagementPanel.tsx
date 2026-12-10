'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Layers3,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { adminApiClient } from '../../lib/api-client';
import { Button, DialogSurface, StatusBadge } from '../ui';

type ImageSource = 'CUSTOM_UPLOAD' | 'CATALOG_PRODUCT' | 'CATALOG_CATEGORY' | 'DEFAULT';
type MappingMode = 'CATEGORIES' | 'PRODUCTS' | 'HYBRID' | 'INDEPENDENT';

interface CatalogCategoryOption {
  id: string;
  name: string;
  code: string;
  iconUrl?: string | null;
  isActive: boolean;
  archivedAt?: string | null;
}

interface CatalogProductOption {
  id: string;
  name: string;
  code: string;
  categoryId: string;
  imageUrl?: string | null;
  isActive: boolean;
  archivedAt?: string | null;
}

export interface AdminScrapTypeItem {
  id: string;
  code: string;
  name: string;
  description: string;
  imageUrl: string | null;
  imageSource: ImageSource;
  fallbackEmoji: string;
  mappingMode: MappingMode;
  mappedCategoryIds: string[];
  mappedProductIds: string[];
  mappedCategories: Array<{ id: string; name: string; code: string; isActive: boolean }>;
  mappedProducts: Array<{ id: string; name: string; code: string; categoryId: string; isActive: boolean }>;
  resolvedProductIds: string[];
  resolvedProducts: Array<{ id: string; name: string; code: string; categoryId: string; isActive: boolean }>;
  displayOrder: number;
  isActive: boolean;
  archivedAt: string | null;
  version: number;
  updatedAt: string | null;
}

interface ScrapTypesResponse {
  items: AdminScrapTypeItem[];
  summary: { total: number; active: number; inactive: number };
}

const inputCls =
  'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export function ScrapTypesManagementPanel({
  categories,
  products,
}: {
  categories: CatalogCategoryOption[];
  products: CatalogProductOption[];
}) {
  const [items, setItems] = useState<AdminScrapTypeItem[]>([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('');
  const [previewItem, setPreviewItem] = useState<AdminScrapTypeItem | null>(null);
  const [editing, setEditing] = useState<Partial<AdminScrapTypeItem> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadScrapTypes = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (statusFilter) params.set('status', statusFilter);
    const res = await adminApiClient.get<ScrapTypesResponse>(
      `/admin/catalog/scrap-types${params.toString() ? `?${params}` : ''}`,
    );
    setLoading(false);
    if (!res.success) {
      setError(res.error || 'Could not load scrap types.');
      return;
    }
    setItems(res.data.items);
    setSummary(res.data.summary);
  }, [query, statusFilter]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (statusFilter) params.set('status', statusFilter);
    void adminApiClient
      .get<ScrapTypesResponse>(`/admin/catalog/scrap-types${params.toString() ? `?${params}` : ''}`)
      .then((res) => {
        if (!active) return;
        setLoading(false);
        if (!res.success) {
          setError(res.error || 'Could not load scrap types.');
          return;
        }
        setItems(res.data.items);
        setSummary(res.data.summary);
        setError('');
      });
    return () => {
      active = false;
    };
  }, [query, statusFilter]);

  const toggleStatus = async (item: AdminScrapTypeItem) => {
    setBusyId(item.id);
    setError('');
    const res = await adminApiClient.patch<AdminScrapTypeItem>(
      `/admin/catalog/scrap-types/${item.id}/status`,
      { isActive: !item.isActive, expectedVersion: item.version },
    );
    setBusyId(null);
    if (!res.success) {
      setError(res.error || 'Could not update scrap type status.');
      return;
    }
    setNotice(`"${item.name}" is now ${!item.isActive ? 'Active' : 'Inactive'}.`);
    await loadScrapTypes();
  };

  const toggleArchive = async (item: AdminScrapTypeItem) => {
    const nextArchived = !item.archivedAt;
    if (
      nextArchived &&
      !window.confirm(`Archive "${item.name}"? Historical pickups will keep their saved snapshot, and customers will no longer see it for new bookings.`)
    ) {
      return;
    }
    setBusyId(item.id);
    setError('');
    const res = await adminApiClient.patch<AdminScrapTypeItem>(
      `/admin/catalog/scrap-types/${item.id}/archive`,
      { archived: nextArchived },
    );
    setBusyId(null);
    if (!res.success) {
      setError(res.error || 'Could not update archive status.');
      return;
    }
    setNotice(nextArchived ? `"${item.name}" archived.` : `"${item.name}" restored.`);
    await loadScrapTypes();
  };

  const moveOrder = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const reordered = [...items];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setItems(reordered);
    const res = await adminApiClient.post<ScrapTypesResponse>('/admin/catalog/scrap-types/reorder', {
      orderedIds: reordered.map((x) => x.id),
    });
    if (!res.success) {
      setError(res.error || 'Could not save display order.');
      await loadScrapTypes();
      return;
    }
    setItems(res.data.items);
    setSummary(res.data.summary);
    setNotice('Display order updated.');
  };

  return (
    <section className="panel overflow-hidden">
      {/* Header */}
      <div className="border-b p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">Scrap Type Management</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Manage the scrap selection options available to customers.
            </p>
          </div>
          <Button
            size="sm"
            leadingIcon={<Plus className="size-4" />}
            onClick={() =>
              setEditing({
                name: '',
                code: '',
                description: '',
                imageUrl: null,
                imageSource: 'DEFAULT',
                fallbackEmoji: '♻️',
                mappingMode: 'INDEPENDENT',
                mappedCategoryIds: [],
                mappedProductIds: [],
                displayOrder: items.length + 1,
                isActive: true,
              })
            }
          >
            Add Scrap Type
          </Button>
        </div>

        {/* Summary counts */}
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-md border bg-muted/40 px-2.5 py-1 font-semibold">
            Total: {summary.total}
          </span>
          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
            Active: {summary.active}
          </span>
          <span className="rounded-md border bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
            Inactive: {summary.inactive}
          </span>
        </div>

        {/* Search & Status filter */}
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs">
            Search
            <span className="relative mt-1 block">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, code or description"
                className={`${inputCls} w-60 pl-8`}
              />
            </span>
          </label>
          <label className="text-xs">
            Status
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className={`${inputCls} mt-1 block`}
            >
              <option value="">All active & inactive</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </label>
        </div>
      </div>

      {notice && (
        <p className="mx-4 mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-md border border-destructive/30 bg-danger-soft px-3 py-2 text-xs text-destructive">
          {error}
        </p>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-2.5">Order</th>
              <th className="p-2.5">Illustration</th>
              <th className="p-2.5">Scrap type name</th>
              <th className="p-2.5">Mapped categories</th>
              <th className="p-2.5">Mapped products</th>
              <th className="p-2.5">Status</th>
              <th className="p-2.5">Last updated</th>
              <th className="p-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => (
              <tr key={item.id} className="border-t">
                <td className="p-2.5 whitespace-nowrap">
                  <div className="flex items-center gap-1">
                    <span className="num w-6 text-xs font-semibold">{item.displayOrder}</span>
                    {!statusFilter && !query && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void moveOrder(idx, -1)}
                          aria-label={`Move ${item.name} up`}
                          className="rounded p-1 hover:bg-muted disabled:opacity-30"
                        >
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === items.length - 1}
                          onClick={() => void moveOrder(idx, 1)}
                          aria-label={`Move ${item.name} down`}
                          className="rounded p-1 hover:bg-muted disabled:opacity-30"
                        >
                          <ArrowDown className="size-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </td>
                <td className="p-2.5">
                  <div className="size-9 rounded-lg border bg-muted/30 flex items-center justify-center overflow-hidden">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} className="size-8 object-contain" />
                    ) : (
                      <span className="text-lg">{item.fallbackEmoji || '♻️'}</span>
                    )}
                  </div>
                </td>
                <td className="p-2.5">
                  <strong className="block text-sm">{item.name}</strong>
                  <small className="text-xs text-muted-foreground">{item.code}</small>
                </td>
                <td className="p-2.5 text-xs">
                  {item.mappedCategories.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {item.mappedCategories.map((c) => (
                        <span key={c.id} className="rounded bg-muted px-1.5 py-0.5 font-medium">
                          {c.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">
                      {item.mappingMode === 'INDEPENDENT' ? 'Independent' : '—'}
                    </span>
                  )}
                </td>
                <td className="p-2.5 text-xs">
                  {item.resolvedProducts.length > 0 ? (
                    <span title={item.resolvedProducts.map((p) => p.name).join(', ')}>
                      {item.resolvedProducts.length} active product{item.resolvedProducts.length === 1 ? '' : 's'}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </td>
                <td className="p-2.5">
                  <StatusBadge
                    status={item.archivedAt ? 'ARCHIVED' : item.isActive ? 'ACTIVE' : 'INACTIVE'}
                  >
                    {item.archivedAt ? 'Archived' : item.isActive ? 'Active' : 'Inactive'}
                  </StatusBadge>
                </td>
                <td className="p-2.5 text-xs whitespace-nowrap">{formatDate(item.updatedAt)}</td>
                <td className="p-2.5 whitespace-nowrap">
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setPreviewItem(item)}>
                      <Eye className="size-3.5 mr-1" /> Preview
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(item)}>
                      Edit
                    </Button>
                    {!item.archivedAt && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId === item.id}
                        onClick={() => void toggleStatus(item)}
                      >
                        {item.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === item.id}
                      onClick={() => void toggleArchive(item)}
                    >
                      {item.archivedAt ? 'Restore' : 'Archive'}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && items.length === 0 && (
          <p className="p-6 text-center text-xs text-muted-foreground">
            No scrap types match these filters.
          </p>
        )}
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <DialogSurface label="Customer Chip Preview" onClose={() => setPreviewItem(null)} className="w-full max-w-md bg-card p-5">
          <div className="flex items-center justify-between border-b pb-3">
            <h3 className="text-base font-bold">Customer Chip Preview</h3>
            <Button size="sm" variant="ghost" onClick={() => setPreviewItem(null)}>Close</Button>
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1.5">Unselected state</p>
              <span className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#E4E8E5] bg-[#FEFEFE] text-[13px] font-semibold text-[#202B24]">
                {previewItem.imageUrl ? (
                  <img src={previewItem.imageUrl} alt="" className="w-5 h-5 object-contain" />
                ) : (
                  <span className="text-base leading-none">{previewItem.fallbackEmoji || '♻️'}</span>
                )}
                <span>{previewItem.name}</span>
              </span>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1.5">Selected state</p>
              <span className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#1B5E3A] bg-[#E8F3EC] text-[13px] font-semibold text-[#1B5E3A]">
                {previewItem.imageUrl ? (
                  <img src={previewItem.imageUrl} alt="" className="w-5 h-5 object-contain" />
                ) : (
                  <span className="text-base leading-none">{previewItem.fallbackEmoji || '♻️'}</span>
                )}
                <span>{previewItem.name}</span>
              </span>
            </div>
          </div>
        </DialogSurface>
      )}

      {/* Add / Edit Modal */}
      {editing && (
        <ScrapTypeFormModal
          initial={editing}
          categories={categories.filter((c) => !c.archivedAt)}
          products={products.filter((p) => !p.archivedAt)}
          onClose={() => setEditing(null)}
          onSaved={async (msg) => {
            setEditing(null);
            setNotice(msg);
            await loadScrapTypes();
          }}
        />
      )}
    </section>
  );
}

function ScrapTypeFormModal({
  initial,
  categories,
  products,
  onClose,
  onSaved,
}: {
  initial: Partial<AdminScrapTypeItem>;
  categories: CatalogCategoryOption[];
  products: CatalogProductOption[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isEdit = Boolean(initial.id);
  const [name, setName] = useState(initial.name || '');
  const [code, setCode] = useState(initial.code || '');
  const [description, setDescription] = useState(initial.description || '');
  const [displayOrder, setDisplayOrder] = useState(String(initial.displayOrder ?? 1));
  const [isActive, setIsActive] = useState(initial.isActive ?? true);

  const [imageUrl, setImageUrl] = useState<string | null>(initial.imageUrl ?? null);
  const [imageSource, setImageSource] = useState<ImageSource>(initial.imageSource || 'DEFAULT');
  const [fallbackEmoji, setFallbackEmoji] = useState(initial.fallbackEmoji || '♻️');
  const [uploading, setUploading] = useState(false);

  const [mappingMode, setMappingMode] = useState<MappingMode>(initial.mappingMode || 'INDEPENDENT');
  const [mappedCategoryIds, setMappedCategoryIds] = useState<string[]>(initial.mappedCategoryIds || []);
  const [mappedProductIds, setMappedProductIds] = useState<string[]>(() => Array.from(new Set(initial.mappedProductIds || [])));
  const [catalogSearch, setCatalogSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const generatedCode = useMemo(
    () =>
      (code || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 64),
    [code, name],
  );

  const resolvedSummary = useMemo(() => {
    if (mappingMode === 'INDEPENDENT') return [];
    const seen = new Map<string, CatalogProductOption>();
    if (mappingMode === 'CATEGORIES' || mappingMode === 'HYBRID') {
      for (const p of products) {
        if (p.isActive && mappedCategoryIds.includes(p.categoryId)) seen.set(p.id, p);
      }
    }
    if (mappingMode === 'PRODUCTS' || mappingMode === 'HYBRID') {
      for (const p of products) {
        if (p.isActive && mappedProductIds.includes(p.id)) seen.set(p.id, p);
      }
    }
    return Array.from(seen.values());
  }, [mappingMode, mappedCategoryIds, mappedProductIds, products]);

  const handleUploadCustomImage = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const signRes = await adminApiClient.post<{
        uploadUrl: string;
        apiKey: string;
        timestamp: number;
        signature: string;
        folder: string;
        publicId: string;
      }>('/admin/catalog/images/sign', {
        targetType: 'CATEGORY',
        targetId: initial.id || 'scrap-type',
      });
      if (!signRes.success) {
        setError(signRes.error || 'Could not prepare image upload.');
        return;
      }
      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', signRes.data.apiKey);
      formData.append('timestamp', String(signRes.data.timestamp));
      formData.append('signature', signRes.data.signature);
      formData.append('folder', signRes.data.folder);
      formData.append('public_id', signRes.data.publicId);

      const uploadResp = await fetch(signRes.data.uploadUrl, { method: 'POST', body: formData });
      if (!uploadResp.ok) {
        setError('Image upload failed. Please try another PNG, WebP, or JPG image.');
        return;
      }
      const json = (await uploadResp.json()) as { secure_url?: string };
      if (!json.secure_url) {
        setError('Upload completed without a valid image URL.');
        return;
      }
      setImageUrl(json.secure_url);
      setImageSource('CUSTOM_UPLOAD');
    } catch {
      setError('Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setError('Display name is required.');
      return;
    }
    setSaving(true);
    setError('');
    const payload = {
      name: name.trim(),
      ...(!isEdit ? { code: generatedCode } : {}),
      description: description.trim(),
      imageUrl,
      imageSource: imageUrl ? imageSource : 'DEFAULT',
      fallbackEmoji: fallbackEmoji.trim() || '♻️',
      mappingMode,
      mappedCategoryIds: mappingMode === 'CATEGORIES' || mappingMode === 'HYBRID' ? Array.from(new Set(mappedCategoryIds)) : [],
      mappedProductIds: mappingMode === 'PRODUCTS' || mappingMode === 'HYBRID' ? Array.from(new Set(mappedProductIds)) : [],
      displayOrder: Math.max(0, Number(displayOrder) || 0),
      isActive,
      ...(isEdit && initial.version ? { expectedVersion: initial.version } : {}),
    };

    const res = isEdit
      ? await adminApiClient.patch<AdminScrapTypeItem>(`/admin/catalog/scrap-types/${initial.id}`, payload)
      : await adminApiClient.post<AdminScrapTypeItem>('/admin/catalog/scrap-types', payload);

    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Could not save scrap type.');
      return;
    }
    await onSaved(isEdit ? `"${name.trim()}" updated.` : `"${name.trim()}" created.`);
  };

  const q = catalogSearch.trim().toLowerCase();

  return (
    <DialogSurface
      label={isEdit ? 'Edit Scrap Type' : 'Add Scrap Type'}
      onClose={onClose}
      className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto bg-card p-5"
    >
      <div className="flex items-center justify-between border-b pb-3">
        <div>
          <h3 className="text-lg font-bold">{isEdit ? 'Edit Scrap Type' : 'Add Scrap Type'}</h3>
          <p className="text-xs text-muted-foreground">
            Configure customer-facing chip label, illustration, and optional catalogue associations.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
      </div>

      <div className="mt-4 space-y-5">
        {/* Basic Information */}
        <section className="space-y-3 rounded-lg border p-3.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Basic Information</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs">
              Customer-facing display name *
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Paper / Cardboard / Plastic"
                className={`${inputCls} mt-1 w-full`}
              />
            </label>
            <label className="text-xs">
              Stable identifier
              <input
                value={isEdit ? initial.code || '' : generatedCode}
                readOnly={isEdit}
                onChange={(e) => !isEdit && setCode(e.target.value)}
                className={`${inputCls} mt-1 w-full ${isEdit ? 'bg-muted text-muted-foreground' : ''}`}
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs sm:col-span-2">
              Internal description (optional)
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Operational guidance for pickup teams"
                className={`${inputCls} mt-1 w-full`}
              />
            </label>
            <label className="text-xs">
              Display order
              <input
                type="number"
                min={0}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                className={`${inputCls} mt-1 w-full`}
              />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Active for new customer bookings
          </label>
        </section>

        {/* Illustration Management */}
        <section className="space-y-3 rounded-lg border p-3.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Illustration</h4>
          <div className="flex flex-wrap items-center gap-4">
            <div className="size-16 rounded-xl border bg-muted/30 flex items-center justify-center overflow-hidden">
              {imageUrl ? (
                <img src={imageUrl} alt="Preview" className="size-14 object-contain" />
              ) : (
                <span className="text-2xl">{fallbackEmoji || '♻️'}</span>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold hover:bg-muted">
                  <Upload className="size-3.5" />
                  {uploading ? 'Uploading…' : 'Upload custom illustration'}
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadCustomImage(f);
                    }}
                  />
                </label>
                {imageUrl && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setImageUrl(null);
                      setImageSource('DEFAULT');
                    }}
                  >
                    Remove image
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span>Fallback icon:</span>
                <input
                  value={fallbackEmoji}
                  maxLength={8}
                  onChange={(e) => setFallbackEmoji(e.target.value)}
                  className={`${inputCls} w-16 text-center`}
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs">
              Pick from existing catalogue category image
              <select
                value={imageSource === 'CATALOG_CATEGORY' && imageUrl ? imageUrl : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    setImageUrl(e.target.value);
                    setImageSource('CATALOG_CATEGORY');
                  }
                }}
                className={`${inputCls} mt-1 w-full`}
              >
                <option value="">Select category image…</option>
                {categories
                  .filter((c) => c.iconUrl)
                  .map((c) => (
                    <option key={c.id} value={c.iconUrl || ''}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="text-xs">
              Pick from existing catalogue product image
              <select
                value={imageSource === 'CATALOG_PRODUCT' && imageUrl ? imageUrl : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    setImageUrl(e.target.value);
                    setImageSource('CATALOG_PRODUCT');
                  }
                }}
                className={`${inputCls} mt-1 w-full`}
              >
                <option value="">Select product image…</option>
                {products
                  .filter((p) => p.imageUrl)
                  .map((p) => (
                    <option key={p.id} value={p.imageUrl || ''}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </section>

        {/* Catalogue Mapping */}
        <section className="space-y-3 rounded-lg border p-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Catalogue Mapping (Optional)
            </h4>
            <span className="text-xs font-semibold text-emerald-800">
              {resolvedSummary.length} deduplicated active product{resolvedSummary.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            {(
              [
                ['INDEPENDENT', 'Independent (no catalogue mapping)'],
                ['CATEGORIES', 'Entire catalogue categories'],
                ['PRODUCTS', 'Individual catalogue products'],
                ['HYBRID', 'Combination of categories & products'],
              ] as const
            ).map(([mode, label]) => (
              <label key={mode} className="flex items-center gap-2 rounded-md border p-2 cursor-pointer">
                <input
                  type="radio"
                  name="mappingMode"
                  checked={mappingMode === mode}
                  onChange={() => setMappingMode(mode)}
                />
                <span className="font-medium">{label}</span>
              </label>
            ))}
          </div>

          {mappingMode !== 'INDEPENDENT' && (
            <div className="space-y-3">
              <input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search categories or products…"
                className={`${inputCls} w-full`}
              />

              {(mappingMode === 'CATEGORIES' || mappingMode === 'HYBRID') && (
                <div>
                  <p className="text-xs font-semibold mb-1.5">Official Categories (resolved dynamically)</p>
                  <div className="flex flex-wrap gap-2">
                    {categories
                      .filter((c) => !q || c.name.toLowerCase().includes(q))
                      .map((c) => {
                        const checked = mappedCategoryIds.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs cursor-pointer ${
                              checked ? 'border-[#1B5E3A] bg-[#E8F3EC] text-[#1B5E3A] font-semibold' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setMappedCategoryIds((prev) =>
                                  e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                                )
                              }
                            />
                            {c.name}
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              {(mappingMode === 'PRODUCTS' || mappingMode === 'HYBRID') && (
                <div className="max-h-52 overflow-y-auto rounded-md border p-2.5 space-y-3">
                  {categories.map((cat) => {
                    const catProducts = products.filter(
                      (p) => p.categoryId === cat.id && (!q || p.name.toLowerCase().includes(q)),
                    );
                    if (catProducts.length === 0) return null;
                    return (
                      <div key={cat.id}>
                        <p className="text-xs font-bold text-muted-foreground mb-1 flex items-center gap-1">
                          <Layers3 className="size-3" /> {cat.name}
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {catProducts.map((p) => {
                            const checked = mappedProductIds.includes(p.id);
                            return (
                              <label
                                key={p.id}
                                className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs cursor-pointer ${
                                  checked ? 'border-[#1B5E3A] bg-[#E8F3EC] text-[#1B5E3A] font-medium' : ''
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setMappedProductIds((prev) =>
                                      e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                                    )
                                  }
                                />
                                <span className="truncate">{p.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Live Customer Chip Preview */}
        <section className="rounded-lg border bg-[#F5F6F5] p-3.5 space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Customer Chip Preview
          </h4>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#E4E8E5] bg-[#FEFEFE] text-[13px] font-semibold text-[#202B24]">
              {imageUrl ? (
                <img src={imageUrl} alt="" className="w-5 h-5 object-contain" />
              ) : (
                <span className="text-base leading-none">{fallbackEmoji || '♻️'}</span>
              )}
              <span>{name.trim() || 'Scrap Type Name'}</span>
            </span>
            <span className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#1B5E3A] bg-[#E8F3EC] text-[13px] font-semibold text-[#1B5E3A]">
              {imageUrl ? (
                <img src={imageUrl} alt="" className="w-5 h-5 object-contain" />
              ) : (
                <span className="text-base leading-none">{fallbackEmoji || '♻️'}</span>
              )}
              <span>{name.trim() || 'Scrap Type Name'}</span>
            </span>
          </div>
        </section>

        {error && (
          <p role="alert" className="rounded-md border border-destructive/30 bg-danger-soft p-2.5 text-xs text-destructive">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button loading={saving} disabled={saving} onClick={() => void handleSave()}>
            {isEdit ? 'Save Scrap Type' : 'Create Scrap Type'}
          </Button>
        </div>
      </div>
    </DialogSurface>
  );
}
