# 0009: Mirror layout zones, widget registration and error isolation

- Status: accepted
- Date: 2026-12-06
- Story: U-02

## Decision
- **Zones.** Named grid areas, top to bottom: `clock` + `weather` (one row, weather on the right), `notices` (reserved V2), `home` (reserved V4, the flexible middle row), `media` (reserved V3), `news`. An `overlay` layer floats above the grid for alerts and takes no space or input. The rows live in `ZONE_ROWS` (`layout/mirror-shell/zones.ts`); the shell builds `grid-template-areas`/`rows` from the zones that have a widget, so a new zone or widget is a data change, never a grid rewrite. Being grid areas, zones cannot overlap.
- **Collapse.** A zone with no enabled, working widget is not rendered and its row is dropped. The flexible middle row always stays (as empty space) so bottom zones keep to the bottom. A zone alone in a two-column row spans both columns.
- **Long content.** Fixed rows use `fit-content(n%)` caps (25/12/12/30 %, 79 % in all, leaving room for gaps), and zones clip (`overflow: hidden`). The same stacked layout serves landscape and other aspect ratios, sized in vmin.
- **Registering widgets.** `provideMirrorWidgets({ id, zone, load, enabled?, order? })`, a multi provider. `load` is a lazy `import()` so widgets stay out of the initial bundle. `enabled(settings)` reads `AppSettings` (no new settings keys: CT-1 stays unchanged); a throwing check hides only that widget.
- **Error isolation.** Angular has no error boundaries and an error thrown while rendering one view stops the rest of that render pass. Each widget therefore runs in a `WidgetHost` that detaches the widget's view from the page's change detection and checks it itself after every render, inside try/catch. A widget that fails to load, construct or render is destroyed, reported once to the app `ErrorHandler` (so F-02's recovery still sees it), and its zone collapses; the rest of the mirror keeps updating.
- **Dimming.** The shell reads `DimApi` through the `DIM_API` token (default: no dimming, no shift; F-03 provides the real one). `level` is the amount of dimming (0 = full brightness) applied as `filter: brightness(1 - level)`; `offset` is a burn-in shift in CSS px applied as `transform: translate(...)`.

## Consequences
- Widget stories (U-01 clock, W-* weather, N-* news, P-05 media, H-* home) register themselves with `provideMirrorWidgets` in `app.config.ts` and need no layout changes.
- A failed widget stays away until the next reload (F-02's nightly reload or the error-storm reload brings it back).
- The initial bundle is now about 245 kB against the 250 kB warning budget, so later stories must keep widgets lazy.
