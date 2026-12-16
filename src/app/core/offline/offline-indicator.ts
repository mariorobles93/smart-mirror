import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConnectivityService } from './connectivity.service';

/** A quiet "offline" note in the corner while the mirror has no network (F-02 AC3). */
@Component({
  selector: 'app-offline-indicator',
  template: `
    @if (!online()) {
      <p class="offline" role="status" data-testid="offline-indicator">
        Offline · retrying every minute
      </p>
    }
  `,
  styles: `
    .offline {
      position: fixed;
      inset-block-end: var(--mirror-space-2);
      inset-inline-end: var(--mirror-space-2);
      margin: 0;
      background: transparent;
      color: var(--mirror-text-dim);
      font-family: var(--mirror-font-family);
      font-size: var(--mirror-font-size-min);
      font-weight: var(--mirror-font-weight);
      pointer-events: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfflineIndicator {
  protected readonly online = inject(ConnectivityService).online;
}
