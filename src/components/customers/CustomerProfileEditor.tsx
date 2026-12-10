'use client';

import { useState } from 'react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApiClient } from '../../lib/api-client';
import { normalizeExpectedUpdatedAt } from '../../lib/timestamp';
import { Button } from '../ui';

type CustomerProfile = { id: string; fullName: string | null; email?: string | null; mobile: string; profileUpdatedAt?: string; status: string };
const inputClass = 'mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function CustomerProfileEditor({ customer, onSaved }: { customer: CustomerProfile; onSaved: () => Promise<void> }) {
  const { admin } = useAdminAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(customer.fullName ?? '');
  const [email, setEmail] = useState(customer.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (admin?.role !== 'SUPER_ADMIN' || customer.status === 'DELETED') return null;

  return (
    <div>
      <Button variant="outline" size="sm" onClick={() => { setName(customer.fullName ?? ''); setEmail(customer.email ?? ''); setError(''); setOpen((value) => !value); }}>
        {open ? 'Close editor' : 'Edit customer'}
      </Button>
      {open && (
        <form className="panel mt-3 grid grid-cols-2 gap-3 p-4" onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !customer.profileUpdatedAt) return;
          setBusy(true); setError('');
          try {
            const result = await adminApiClient.patch(`/admin/customer-profiles/${customer.id}`, { fullName: name.trim(), ...(email.trim() ? { email: email.trim() } : {}), expectedUpdatedAt: normalizeExpectedUpdatedAt(customer.profileUpdatedAt) });
            if (!result.success) { setError(result.error || 'Unable to save customer.'); return; }
            await onSaved(); setOpen(false);
          } catch { setError('Unable to save customer. Reload before retrying.'); }
          finally { setBusy(false); }
        }}>
          <div className="col-span-2"><h3 className="text-sm font-semibold">Edit customer profile</h3><p className="mt-1 text-xs text-muted-foreground">Update customer contact information.</p></div>
          <label className="col-span-2 text-xs sm:col-span-1">Name<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></label>
          <label className="col-span-2 text-xs sm:col-span-1">Email<input type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></label>
          <p className="col-span-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">Verified mobile: <span className="num text-foreground">{customer.mobile}</span>. Mobile, account status and saved addresses retain their existing verification workflows.</p>
          {!customer.profileUpdatedAt && <p className="col-span-2 text-xs text-warning">Profile editing is unavailable until registration is completed.</p>}
          {error && <p role="alert" className="col-span-2 rounded-md bg-danger-soft p-3 text-sm text-destructive">{error}</p>}
          <footer className="col-span-2 flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" loading={busy} disabled={!name.trim() || !customer.profileUpdatedAt} type="submit">Save customer</Button>
          </footer>
        </form>
      )}
    </div>
  );
}
