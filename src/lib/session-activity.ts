const MINIMUM_ACTIVITY_WRITE_MS = 5 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 30 * 1000;

/** Persists only foreground human input; socket traffic and automatic API refresh do not count. */
export function installSessionActivityTracking(
  enabled: boolean,
  recordActivity: () => Promise<void>,
): () => void {
  if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') return () => undefined;

  let lastRecordedAt = 0;
  let lastAttemptAt = 0;
  let requestInFlight = false;
  let lastInputAt = 0;

  const requestIfDue = () => {
    if (document.visibilityState !== 'visible' || navigator.onLine === false || requestInFlight) return;
    const now = Date.now();
    const dueAt = Math.max(lastRecordedAt + MINIMUM_ACTIVITY_WRITE_MS, lastAttemptAt + RETRY_AFTER_FAILURE_MS);
    if (now < dueAt) return;
    lastAttemptAt = now;
    requestInFlight = true;
    void recordActivity().then(() => {
      lastRecordedAt = Date.now();
    }).catch(() => {
      // Keep the local session intact during outages; the next foreground input retries.
    }).finally(() => {
      requestInFlight = false;
    });
  };

  const onHumanInput = (event?: Event) => {
    if (event && !event.isTrusted) return;
    lastInputAt = Date.now();
    requestIfDue();
  };
  const onOnline = () => {
    if (Date.now() - lastInputAt <= RETRY_AFTER_FAILURE_MS) requestIfDue();
  };

  window.addEventListener('pointerdown', onHumanInput, { passive: true });
  window.addEventListener('keydown', onHumanInput);
  window.addEventListener('touchstart', onHumanInput, { passive: true });
  window.addEventListener('wheel', onHumanInput, { passive: true });
  window.addEventListener('input', onHumanInput);
  window.addEventListener('online', onOnline);

  return () => {
    window.removeEventListener('pointerdown', onHumanInput);
    window.removeEventListener('keydown', onHumanInput);
    window.removeEventListener('touchstart', onHumanInput);
    window.removeEventListener('wheel', onHumanInput);
    window.removeEventListener('input', onHumanInput);
    window.removeEventListener('online', onOnline);
  };
}
