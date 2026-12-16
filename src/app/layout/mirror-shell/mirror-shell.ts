import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SettingsService } from '../../core/config/settings.service';
import { SignalState } from '../../core/state/signal-state';
import { DIM_API } from './dim';
import { WidgetHost } from './widget-host';
import { MIRROR_WIDGETS, gridTemplate, type MirrorWidget, type MirrorZone } from './zones';

interface MirrorShellState {
  /** Widgets that failed and were removed; their zones collapse if nothing else is left. */
  failed: readonly string[];
}

/**
 * The mirror screen (U-02): a black, full-viewport grid of named zones, filled by the widgets
 * registered with `provideMirrorWidgets`, plus an overlay layer for alerts. Widgets switched off
 * in settings, or that fail, leave their zone, and an empty zone collapses. Each widget runs in
 * its own `WidgetHost`, so one failing widget cannot stop the others.
 */
@Component({
  selector: 'app-mirror-shell',
  imports: [WidgetHost],
  templateUrl: './mirror-shell.html',
  styleUrl: './mirror-shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MirrorShell {
  readonly #settings = inject(SettingsService).settings;
  readonly #dim = inject(DIM_API);
  readonly #all = (inject(MIRROR_WIDGETS, { optional: true }) ?? [])
    .flat()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  readonly #store = new SignalState<MirrorShellState>({ failed: [] });

  /** Enabled, working widgets. */
  readonly #widgets = computed(() => {
    const settings = this.#settings();
    const failed = this.#store.state().failed;
    return this.#all.filter(
      (w) => !failed.includes(w.id) && (w.enabled ? safely(() => w.enabled?.(settings)) : true),
    );
  });

  /** Zones that have at least one widget to show, with their widgets (placed by grid area). */
  protected readonly zones = computed(() => {
    const byZone = new Map<MirrorZone, MirrorWidget[]>();
    for (const w of this.#widgets()) {
      if (w.zone === 'overlay') continue;
      byZone.set(w.zone, [...(byZone.get(w.zone) ?? []), w]);
    }
    return [...byZone].map(([zone, widgets]) => ({ zone, widgets }));
  });

  protected readonly overlay = computed(() => this.#widgets().filter((w) => w.zone === 'overlay'));

  protected readonly template = computed(() =>
    gridTemplate(new Set(this.zones().map((z) => z.zone))),
  );

  protected readonly brightness = computed(() => 1 - clamp01(this.#dim.level()));
  protected readonly shift = computed(() => {
    const { x, y } = this.#dim.offset();
    return x === 0 && y === 0 ? null : `translate(${x}px, ${y}px)`;
  });

  protected onFailed(widget: MirrorWidget): void {
    this.#store.update((s) => ({ failed: [...s.failed, widget.id] }));
  }
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** A broken `enabled` check hides that widget only. */
function safely(check: () => boolean | undefined): boolean {
  try {
    return check() !== false;
  } catch {
    return false;
  }
}
