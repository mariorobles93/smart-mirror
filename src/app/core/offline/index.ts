import {
  ErrorHandler,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import { ConnectivityService } from './connectivity.service';
import { RecoveringErrorHandler, RecoveryService } from './recovery.service';

export { BrowserRuntime } from './browser-runtime';
export { reloadAfterBootstrapFailure } from './bootstrap-recovery';
export { ConnectivityService, OFFLINE_RETRY_MS } from './connectivity.service';
export { OfflineIndicator } from './offline-indicator';
export { FatalError, RecoveryService, RecoveringErrorHandler } from './recovery.service';

/**
 * Kiosk self-recovery (F-02): reload on unrecoverable errors and nightly, and track connectivity
 * from boot. Pair with `provideBrowserGlobalErrorListeners()` so window errors reach the handler.
 */
export function provideKioskRecovery(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ErrorHandler, useClass: RecoveringErrorHandler },
    provideAppInitializer(() => {
      inject(RecoveryService).start();
      inject(ConnectivityService).start();
    }),
  ]);
}
