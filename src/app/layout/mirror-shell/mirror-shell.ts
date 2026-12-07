import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SignalState } from '../../core/state/signal-state';

/** Screen regions of the portrait mirror. U-02 gives them their real layout and widgets. */
export type MirrorRegion = 'top-left' | 'top-right' | 'middle' | 'bottom';

interface MirrorShellState {
  regions: readonly MirrorRegion[];
}

const REGIONS: readonly MirrorRegion[] = ['top-left', 'top-right', 'middle', 'bottom'];

/** The empty mirror screen: a black, full-viewport frame with named regions for widgets. */
@Component({
  selector: 'app-mirror-shell',
  templateUrl: './mirror-shell.html',
  styleUrl: './mirror-shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MirrorShell {
  readonly #store = new SignalState<MirrorShellState>({ regions: REGIONS });

  protected readonly regions = this.#store.select((s) => s.regions);
}
