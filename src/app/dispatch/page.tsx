import { redirect } from 'next/navigation';

export default async function DispatchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const incoming = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(incoming)) {
    if (typeof value === 'string') query.set(key, value);
    else value?.forEach((item) => query.append(key, item));
  }
  query.set('dispatchTools', '1');
  if (!query.has('quick') && !query.has('pickup')) query.set('quick', 'unassigned');
  redirect(`/pickups?${query.toString()}`);
}
