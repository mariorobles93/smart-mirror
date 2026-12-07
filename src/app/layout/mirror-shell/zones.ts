import { InjectionToken, type Provider, type Type } from '@angular/core';
import type { AppSettings } from '@contracts/models';

/**
 * Named zones of the mirror (U-02). V1: clock, weather, news. Reserved for later releases:
 * notices (V2), media (V3), home (V4). `overlay` floats above everything (alerts).
 */
export type MirrorZone = 'clock' | 'weather' | 'notices' | 'home' | 'media' | 'news' | 'overlay';

/** A widget placed on the mirror. Widgets register with `provideMirrorWidgets`. */
export interface MirrorWidget {
  /** Unique id, also the `data-widget` attribute. */
  id: string;
  zone: MirrorZone;
  /** Lazy import of the widget component, so widgets stay out of the initial bundle. */
  load: () => Promise<Type<unknown>>;
  /** Whether settings switch the widget on. Default: always on. */
  enabled?: (settings: AppSettings) => boolean;
  /** Order inside a zone that holds several widgets (lower first). Default 0. */
  order?: number;
}

interface ZoneRow {
  zones: readonly Exclude<MirrorZone, 'overlay'>[];
  /** Grid track size. `fit-content(x%)` caps a zone so long content clips instead of crowding. */
  size: string;
}

/**
 * Portrait layout, top to bottom. Weather and clock share the top row; home takes the flexible
 * middle; media and news sit at the bottom. A row whose zones are all empty is dropped, so a
 * disabled widget's zone collapses; the flexible row always stays (as empty space if unused)
 * so the bottom zones stay at the bottom. Add a zone here, never by rewriting the grid.
 */
export const ZONE_ROWS: readonly ZoneRow[] = [
  { zones: ['clock', 'weather'], size: 'fit-content(25%)' },
  { zones: ['notices'], size: 'fit-content(12%)' },
  { zones: ['home'], size: 'minmax(0, 1fr)' },
  { zones: ['media'], size: 'fit-content(12%)' },
  { zones: ['news'], size: 'fit-content(30%)' },
];

const FLEX_SIZE = 'minmax(0, 1fr)';

/** CSS grid template for the zones that have something to show. Empty cells become `.`. */
export function gridTemplate(active: ReadonlySet<MirrorZone>): { areas: string; rows: string } {
  const areas: string[] = [];
  const rows: string[] = [];
  for (const row of ZONE_ROWS) {
    const shown = row.zones.filter((z) => active.has(z));
    if (shown.length === 0 && row.size !== FLEX_SIZE) continue;
    // Two columns. A zone alone in its row spans both; two zones split it.
    const cells =
      shown.length === 0 ? ['.', '.'] : shown.length === 1 ? [shown[0], shown[0]] : shown;
    areas.push(`"${cells.join(' ')}"`);
    rows.push(row.size);
  }
  return { areas: areas.join(' '), rows: rows.join(' ') };
}

/** Widgets on the mirror, from every `provideMirrorWidgets` call. */
export const MIRROR_WIDGETS = new InjectionToken<readonly MirrorWidget[][]>('MIRROR_WIDGETS');

export function provideMirrorWidgets(...widgets: MirrorWidget[]): Provider {
  return { provide: MIRROR_WIDGETS, useValue: widgets, multi: true };
}
