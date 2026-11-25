'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { Button, Skeleton, StatusBadge } from '../ui';

type Summary = {
  total: number;
  completed: number;
  cancelled: number;
  scheduled: number;
  collectedKg: number | null;
  paidPaise: number | null;
  pendingPaise: number | null;
  firstRequest: string | null;
  lastRequest: string | null;
};

type ActivityEvent = {
  _id: string;
  source?: string;
  eventType: string;
  occurredAt: string;
  actor?: { name?: string; role?: string };
  fromStatus?: string;
  toStatus?: string;
  pickupCode?: string;
  ticketId?: string;
  changes?: Record<string, unknown>;
};

type EventPage = { items: ActivityEvent[]; total: number; coverage: string[] };

const selectClass =
  'h-9 rounded-md border border-input bg-background px-3 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function CustomerMetric({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="panel min-w-0 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="num mt-1.5 break-words text-xl font-semibold">{value ?? 'Unavailable'}</p>
    </div>
  );
}

export function CustomerInsights({ id }: { id: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [events, setEvents] = useState<EventPage | null>(null);
  const [page, setPage] = useState(1);
  const [type, setType] = useState('all');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void adminApiClient.get<Summary>(`/admin/customer-reports/${id}/summary`).then((result) => {
      if (!active) return;
      setSummary(result.success ? result.data : null);
      if (!result.success) setError(result.error || 'Summary unavailable.');
    }).catch(() => {
      if (active) setError('Summary unavailable.');
    });
    return () => { active = false; };
  }, [id, retry]);

  useEffect(() => {
    let active = true;
    void adminApiClient.get<EventPage>(`/admin/customer-reports/${id}/activity?page=${page}&limit=15&type=${type}`).then((result) => {
      if (!active) return;
      setEvents(result.success ? result.data : null);
      if (!result.success) setError(result.error || 'Activity unavailable.');
    }).catch(() => {
      if (active) setError('Activity unavailable.');
    });
    return () => { active = false; };
  }, [id, page, type, retry]);

  const rupees = (value: number | null | undefined) => value == null
    ? null
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
  const date = (value: string | null | undefined) => value
    ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    : 'Not recorded';

  return (
    <div className="mt-5 space-y-4">
      {error && (
        <div role="alert" className="panel flex flex-wrap items-center justify-between gap-3 border-destructive/30 bg-danger-soft p-3 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => { setError(''); setRetry((value) => value + 1); }}>Retry</Button>
        </div>
      )}

      <section aria-labelledby="customer-lifetime-heading">
        <div className="mb-2">
          <h3 id="customer-lifetime-heading" className="text-sm font-semibold">Customer lifetime summary</h3>
          <p className="mt-1 text-xs text-muted-foreground">Weight uses completed pickups; settlement values require finance access.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <CustomerMetric label="Total pickups" value={summary?.total} />
          <CustomerMetric label="Completed pickups" value={summary?.completed} />
          <CustomerMetric label="Scrap sold (kg)" value={summary?.collectedKg} />
          <CustomerMetric label="Paid to customer" value={rupees(summary?.paidPaise)} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
          <CustomerMetric label="Scheduled / assigned" value={summary?.scheduled} />
          <CustomerMetric label="Cancelled" value={summary?.cancelled} />
          <CustomerMetric label="Recorded pending payments" value={rupees(summary?.pendingPaise)} />
        </div>
        {summary && <p className="mt-2 text-xs text-muted-foreground">First request: {date(summary.firstRequest)} · Latest request: {date(summary.lastRequest)}</p>}
      </section>

      <section className="panel overflow-hidden" aria-labelledby="customer-activity-heading">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b p-3">
          <div className="min-w-0">
            <h3 id="customer-activity-heading" className="text-sm font-semibold">Unified customer activity</h3>
            <p className="mt-1 text-xs text-muted-foreground">Persisted profile, pickup and support events. Payment events are unavailable in the current settlement model.</p>
          </div>
          <label className="text-xs text-muted-foreground">
            Activity type
            <select aria-label="Activity filter" value={type} onChange={(event) => { setPage(1); setType(event.target.value); }} className={`${selectClass} mt-1 block min-w-40`}>
              <option value="all">All activity</option><option value="pickups">Pickups</option><option value="payments">Payments</option><option value="support">Support</option><option value="profile">Profile updates</option>
            </select>
          </label>
        </div>

        {!events ? (
          <div className="space-y-2 p-3" aria-label="Loading customer activity"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
        ) : events.items.length ? (
          <ol className="divide-y">
            {events.items.map((event) => (
              <li key={`${event.source}-${event._id}`} className="p-3 text-sm hover:bg-secondary/40">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{event.eventType.replaceAll('_', ' ')}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{event.actor?.name || 'Actor name not recorded'} · {event.actor?.role || 'Role unavailable'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {event.source && <StatusBadge status="neutral">{event.source}</StatusBadge>}
                    <time className="num whitespace-nowrap text-xs text-muted-foreground">{date(event.occurredAt)}</time>
                  </div>
                </div>
                {(event.pickupCode || event.ticketId) && <p className="mt-2 text-xs text-muted-foreground">{event.pickupCode ? `Pickup ${event.pickupCode}` : ''}{event.pickupCode && event.ticketId ? ' · ' : ''}{event.ticketId ? `Ticket ${event.ticketId}` : ''}</p>}
                {event.fromStatus && <p className="mt-1 text-xs text-muted-foreground">{event.fromStatus} → {event.toStatus || 'Status unavailable'}</p>}
                {event.pickupCode && <Link className="mt-2 inline-block text-xs font-medium text-primary underline-offset-4 hover:underline" href={`/pickups?pickup=${encodeURIComponent(event.pickupCode)}`}>Open pickup</Link>}
              </li>
            ))}
          </ol>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center text-sm text-muted-foreground"><p>No recorded activity for this filter.</p><p className="text-xs">Try another activity type or refresh the customer profile.</p></div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
          <span>{events?.total ?? 'Unavailable'} recorded events</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <span className="num">Page {page}</span>
            <Button size="sm" variant="outline" disabled={!events || page * 15 >= events.total} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </footer>
        {events?.coverage?.length ? <p className="border-t bg-muted/30 p-3 text-xs text-muted-foreground">{events.coverage.join(' ')}</p> : null}
      </section>
    </div>
  );
}
