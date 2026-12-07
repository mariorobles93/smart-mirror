/** Reload delay when Angular itself fails to start (F-02 AC2: under 30 s). */
export const BOOTSTRAP_RELOAD_MS = 10_000;

/**
 * Used by main.ts when bootstrap fails, so there is no injector and no BrowserRuntime yet. Logs the
 * error and reloads the page later; the kiosk then recovers by itself once the cause is gone.
 */
export function reloadAfterBootstrapFailure(
  error: unknown,
  target: Pick<Window, 'setTimeout'> & { location: Pick<Location, 'reload'> } = window,
): void {
  console.error(error);
  console.error(`[recovery] app failed to start; reloading in ${BOOTSTRAP_RELOAD_MS / 1000} s`);
  target.setTimeout(() => target.location.reload(), BOOTSTRAP_RELOAD_MS);
}
