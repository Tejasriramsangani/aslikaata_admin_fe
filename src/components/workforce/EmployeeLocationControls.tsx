"use client";
import { useState } from "react";
import { Button, DialogSurface } from "../ui";
import { adminApiClient } from "../../lib/api-client";
import { useAdminNav } from "../../context/AdminNavContext";
import { useAdminAuth } from "../../context/AdminAuthContext";
type Person = {
  _id: string;
  fullName: string;
  employeeCode: string;
  divisionId?: string;
};
export function EmployeeLocationControls() {
  const { admin } = useAdminAuth();
  const { selectedDivisionId } = useAdminNav();
  const [mode, setMode] = useState<"create" | "edit" | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [places, setPlaces] = useState<{ _id: string; name: string }[]>([]);
  const [person, setPerson] = useState("");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!["SUPER_ADMIN", "DISPATCHER"].includes(admin?.role || "")) return null;
  async function open(next: "create" | "edit") {
    setMode(next);
    setError("");
    setPerson("");
    setName("");
    setMobile("");
    setLocation(selectedDivisionId === "all" ? "" : selectedDivisionId);
    setBusy(true);
    const [p, l] = await Promise.all([
      adminApiClient.get<Person[]>(
        "/admin/employee-allocations" +
          (selectedDivisionId === "all"
            ? ""
            : "?location=" + selectedDivisionId),
      ),
      adminApiClient.get<{ items: { _id: string; name: string }[] }>(
        "/admin/dashboard/locations",
      ),
    ]);
    if (p.success && l.success) {
      setPeople(p.data);
      setPlaces(l.data.items);
    } else
      setError(p.error || l.error || "Could not load employee allocations.");
    setBusy(false);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!location || (mode === "edit" && !person)) {
      setError("Select an employee and Service Location.");
      return;
    }
    setBusy(true);
    setError("");
    const body = {
      divisionId: location,
      fullName: name.trim(),
      ...(mode === "create" ? { mobile } : {}),
    };
    const r =
      mode === "create"
        ? await adminApiClient.post("/admin/employee-allocations", body)
        : await adminApiClient.patch(
            "/admin/employee-allocations/" + person,
            body,
          );
    if (r.success) {
      setMode(null);
      window.dispatchEvent(new Event("aslikaata:employee-allocation-changed"));
    } else setError(r.error || "Employee could not be saved.");
    setBusy(false);
  }
  return (
    <>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" onClick={() => void open("create")}>
          Create Employee
        </Button>
        <Button size="sm" variant="outline" onClick={() => void open("edit")}>
          Edit Employee
        </Button>
      </div>
      {mode && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <DialogSurface
            label={mode === "create" ? "Create Employee" : "Edit Employee"}
            onClose={() => {
              if (!busy) setMode(null);
            }}
            className="w-full max-w-md rounded-xl bg-white p-5"
          >
            <h2 className="font-bold">
              {mode === "create" ? "Create Employee" : "Edit Employee"}
            </h2>
            <form
              onSubmit={(e) => void save(e)}
              className="mt-4 space-y-3 text-sm"
            >
              {mode === "edit" && (
                <label className="block">
                  Employee
                  <select
                    required
                    className="mt-1 w-full rounded border p-2"
                    aria-label="Employee"
                    value={person}
                    onChange={(e) => {
                      const p = people.find((p) => p._id === e.target.value);
                      setPerson(e.target.value);
                      setName(p?.fullName || "");
                      setLocation(p?.divisionId || "");
                    }}
                  >
                    <option value="">Select employee</option>
                    {people.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.fullName} · {p.employeeCode}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block">
                Full name
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  className="mt-1 w-full rounded border p-2"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              {mode === "create" && (
                <label className="block">
                  Mobile number
                  <input
                    required
                    inputMode="tel"
                    pattern="[6-9][0-9]{9}"
                    className="mt-1 w-full rounded border p-2"
                    value={mobile}
                    onChange={(e) =>
                      setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))
                    }
                  />
                </label>
              )}
              <label className="block">
                Primary Service Location
                <select
                  required
                  className="mt-1 w-full rounded border p-2"
                  aria-label="Primary Service Location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                >
                  <option value="">Select Service Location</option>
                  {places.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-slate-500">
                Historical pickup ownership remains unchanged. New employees
                follow the existing onboarding and approval process.
              </p>
              {error && (
                <p role="alert" className="text-sm text-red-800">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => setMode(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Saving…" : "Save Employee"}
                </Button>
              </div>
            </form>
          </DialogSurface>
        </div>
      )}
    </>
  );
}
