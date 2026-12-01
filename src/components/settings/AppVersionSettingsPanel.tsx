"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApiClient } from "../../lib/api-client";

type AppVersionConfig = {
  appKey: "customer" | "employee";
  latestVersion: string;
  minimumSupportedVersion: string;
  latestVersionCode: number;
  minimumVersionCode: number;
  forceUpdate: boolean;
  updateMessage: string;
  playStoreUrl: string;
  packageId: string;
};

export function AppVersionSettingsPanel() {
  const [configs, setConfigs] = useState<AppVersionConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await adminApiClient.get<{ items: AppVersionConfig[] }>("/admin/settings/app-versions");
    if (res.success && Array.isArray(res.data?.items)) {
      setConfigs(res.data.items);
    } else {
      setError(res.error || "Unable to load application version settings.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function updateField<K extends keyof AppVersionConfig>(
    appKey: "customer" | "employee",
    field: K,
    value: AppVersionConfig[K],
  ) {
    setConfigs((prev) =>
      prev.map((item) => (item.appKey === appKey ? { ...item, [field]: value } : item)),
    );
  }

  async function saveConfig(cfg: AppVersionConfig) {
    setSavingKey(cfg.appKey);
    setMessage("");
    setError("");
    const res = await adminApiClient.patch<AppVersionConfig>(
      `/admin/settings/app-versions/${cfg.appKey}`,
      {
        latestVersion: cfg.latestVersion,
        minimumSupportedVersion: cfg.minimumSupportedVersion,
        latestVersionCode: Number(cfg.latestVersionCode),
        minimumVersionCode: Number(cfg.minimumVersionCode),
        forceUpdate: Boolean(cfg.forceUpdate),
        updateMessage: cfg.updateMessage,
        playStoreUrl: cfg.playStoreUrl,
      },
    );
    setSavingKey(null);
    if (!res.success) {
      setError(res.error || `Failed to save ${cfg.appKey} app version settings.`);
      return;
    }
    setMessage(`Saved ${cfg.appKey === "customer" ? "Customer App" : "Employee App"} update policy.`);
    await load();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Application Updates</h2>
          <p className="text-xs text-slate-500">
            Manage Google Play Store version requirements for Customer and Employee Android apps.
          </p>
        </div>
        <button
          type="button"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          onClick={() => void load()}
        >
          Refresh
        </button>
      </div>

      {error && <p className="mb-3 rounded bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
      {message && <p className="mb-3 rounded bg-emerald-50 p-2.5 text-xs text-emerald-800">{message}</p>}

      {loading ? (
        <p className="text-xs text-slate-500">Loading application update settings…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {configs.map((cfg) => (
            <div key={cfg.appKey} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">
                  {cfg.appKey === "customer" ? "Customer App (Asli Kaata)" : "Employee App (Asli Kaata Partner)"}
                </h3>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                  {cfg.packageId}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block">
                  <span className="font-medium text-slate-700">Latest Version</span>
                  <input
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                    value={cfg.latestVersion}
                    onChange={(e) => updateField(cfg.appKey, "latestVersion", e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Min Supported Version</span>
                  <input
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                    value={cfg.minimumSupportedVersion}
                    onChange={(e) => updateField(cfg.appKey, "minimumSupportedVersion", e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Latest Version Code</span>
                  <input
                    type="number"
                    min={1}
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                    value={cfg.latestVersionCode}
                    onChange={(e) => updateField(cfg.appKey, "latestVersionCode", Number(e.target.value) || 1)}
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Min Version Code</span>
                  <input
                    type="number"
                    min={1}
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                    value={cfg.minimumVersionCode}
                    onChange={(e) => updateField(cfg.appKey, "minimumVersionCode", Number(e.target.value) || 1)}
                  />
                </label>
              </div>
              <label className="block text-xs">
                <span className="font-medium text-slate-700">Play Store URL</span>
                <input
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                  value={cfg.playStoreUrl}
                  onChange={(e) => updateField(cfg.appKey, "playStoreUrl", e.target.value)}
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-700">Update Message</span>
                <textarea
                  rows={2}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                  value={cfg.updateMessage}
                  onChange={(e) => updateField(cfg.appKey, "updateMessage", e.target.value)}
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={cfg.forceUpdate}
                  onChange={(e) => updateField(cfg.appKey, "forceUpdate", e.target.checked)}
                />
                Force Update (blocks app until updated)
              </label>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingKey === cfg.appKey}
                  className="rounded-lg bg-[#1B5E3A] px-4 py-1.5 text-xs font-bold text-white disabled:bg-slate-300"
                  onClick={() => void saveConfig(cfg)}
                >
                  {savingKey === cfg.appKey ? "Saving…" : "Save Policy"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
