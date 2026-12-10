/**
 * Normalizes an authoritative backend `updatedAt` timestamp to a strict ISO 8601 string
 * for `expectedUpdatedAt` concurrency checks. Never substitutes `new Date()`.
 */
export function normalizeExpectedUpdatedAt(value?: string | Date | null): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

/**
 * Enforces a mandatory concurrency token before submitting an update.
 */
export function requireExpectedUpdatedAt(value?: string | Date | null, label = 'record'): string {
  const normalized = normalizeExpectedUpdatedAt(value);
  if (!normalized) {
    throw new Error(`Missing or invalid ${label} version timestamp. Refresh and try again.`);
  }
  return normalized;
}
