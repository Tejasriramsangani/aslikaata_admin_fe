"use client";
import { useState } from "react";
import { adminApiClient } from "../../lib/api-client";
export function StaffLocationAccess() {
  const [staff, setStaff] = useState<
    { id: string; name: string; role: string }[]
  >([]);
  const [places, setPlaces] = useState<{ _id: string; name: string }[]>([]);
  const [id, setId] = useState("");
  const [location, setLocation] = useState("");
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setOpen(true);
    const [a, b] = await Promise.all([
      adminApiClient.get<typeof staff>("/admin/users"),
      adminApiClient.get<{ items: typeof places }>(
        "/admin/dashboard/locations",
      ),
    ]);
    if (a.success && b.success) {
      setStaff(a.data);
      setPlaces(b.data.items);
    } else
      setMessage(
        a.error || b.error || "Staff location access could not be loaded.",
      );
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const r = await adminApiClient.patch(
      "/admin/dashboard/staff-location/" + id,
      { divisionId: location },
    );
    setMessage(
      r.success
        ? "Staff location access saved. It applies to the next API request."
        : r.error || "Could not save staff access.",
    );
    setBusy(false);
  }
  return (
    <section className="rounded-xl border bg-white p-3">
      <button
        className="text-sm font-semibold text-emerald-900 underline"
        onClick={() => void load()}
      >
        Manage staff Service Location access
      </button>
      {open && (
        <form
          onSubmit={(e) => void save(e)}
          className="mt-3 flex flex-wrap items-end gap-3 text-xs"
        >
          <label>
            Staff account
            <select
              required
              aria-label="Staff account"
              className="mt-1 block rounded border p-2"
              value={id}
              onChange={(e) => setId(e.target.value)}
            >
              <option value="">Select staff</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.role}
                </option>
              ))}
            </select>
          </label>
          <label>
            Service Location
            <select
              required
              aria-label="Staff Service Location"
              className="mt-1 block rounded border p-2"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            >
              <option value="">Select location</option>
              {places.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy}
            className="rounded bg-[#1B5E3A] px-3 py-2 text-white"
          >
            Save location access
          </button>
        </form>
      )}
      {message && (
        <p role="status" className="mt-2 text-xs">
          {message}
        </p>
      )}
    </section>
  );
}
