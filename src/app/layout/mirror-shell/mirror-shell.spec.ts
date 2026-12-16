import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ChangeDetectionStrategy,
  Component,
  ErrorHandler,
  computed,
  signal,
  type Provider,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { declarations, stripComments } from '../../../testing/css';
import { SettingsService } from '../../core/config/settings.service';
import { LocalStore, MemoryStore } from '../../core/storage/local-store';
import { MAX_SHIFT_PX } from '../../core/dim';
import { DIM_API } from './dim';
import { MirrorShell } from './mirror-shell';
import { ZONE_ROWS, gridTemplate, provideMirrorWidgets, type MirrorZone } from './zones';

const shellCss = stripComments(
  readFileSync('src/app/layout/mirror-shell/mirror-shell.css', 'utf8'),
);

/** The body of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|})\\s*${escaped}\\s*{([^}]*)}`).exec(shellCss)?.[1] ?? '';
}

const counter = signal(0);
const broken = signal(false);

@Component({
  selector: 'app-test-counter',
  template: `<p>count {{ counter() }}</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CounterWidget {
  protected readonly counter = counter;
}

@Component({
  selector: 'app-test-fragile',
  template: `<p>{{ text() }}</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FragileWidget {
  protected readonly text = computed(() => {
    if (broken()) throw new Error('widget broke');
    return 'fragile ok';
  });
}

@Component({
  selector: 'app-test-text',
  template: `<p>text widget</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TextWidget {}

const errors: unknown[] = [];

async function render(...providers: Provider[]) {
  counter.set(0);
  broken.set(false);
  errors.length = 0;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: LocalStore, useValue: new MemoryStore() },
      { provide: ErrorHandler, useValue: { handleError: (e: unknown) => errors.push(e) } },
      ...providers,
    ],
  });
  const fixture = TestBed.createComponent(MirrorShell);
  await settle(fixture);
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

async function settle(fixture: { whenStable(): Promise<unknown> }) {
  await fixture.whenStable();
  await new Promise((r) => setTimeout(r, 0));
  await fixture.whenStable();
}

const zoneOf = (el: HTMLElement, zone: string) =>
  el.querySelector<HTMLElement>(`[data-zone="${zone}"]`);

describe('gridTemplate', () => {
  it('gives every zone its own named area, so zones cannot overlap', () => {
    const all = new Set<MirrorZone>(ZONE_ROWS.flatMap((r) => r.zones));
    const { areas, rows } = gridTemplate(all);
    expect(areas).toBe('"clock weather" "notices notices" "home home" "media media" "news news"');
    expect(rows.split(' fit').length + rows.split('minmax').length - 1).toBe(5);
  });

  it('drops empty rows but keeps the flexible middle, so bottom zones stay at the bottom', () => {
    expect(gridTemplate(new Set(['news']))).toEqual({
      areas: '". ." "news news"',
      rows: 'minmax(0, 1fr) fit-content(30%)',
    });
  });

  it('lets a zone alone in a shared row span both columns', () => {
    expect(gridTemplate(new Set(['weather'])).areas).toBe('"weather weather" ". ."');
  });

  it('caps the fixed rows so they fit 1080x1920 with room to spare', () => {
    const caps = ZONE_ROWS.map((r) => /fit-content\((\d+)%\)/.exec(r.size)?.[1])
      .filter((v): v is string => v !== undefined)
      .reduce((sum, v) => sum + Number(v), 0);
    expect(caps).toBeLessThanOrEqual(80);
  });
});

describe('MirrorShell', () => {
  it('renders an empty mirror when no widgets are registered', async () => {
    const { el } = await render();
    expect(el.querySelector('main[aria-label="Mirror"]')).not.toBeNull();
    expect(el.querySelectorAll('section[data-zone]')).toHaveLength(0);
    expect(el.textContent?.trim()).toBe('');
  });

  it('AC1: puts each V1 widget in its own zone and grid area', async () => {
    const { el } = await render(
      provideMirrorWidgets(
        { id: 'clock', zone: 'clock', load: async () => TextWidget },
        { id: 'weather', zone: 'weather', load: async () => TextWidget },
        { id: 'news', zone: 'news', load: async () => CounterWidget },
      ),
    );
    for (const zone of ['clock', 'weather', 'news']) {
      const section = zoneOf(el, zone);
      expect(section?.style.gridArea, zone).toBe(zone);
      expect(section?.querySelector(`[data-widget="${zone}"]`)).not.toBeNull();
    }
    const main = el.querySelector<HTMLElement>('main');
    expect(main?.style.gridTemplateAreas).toBe('"clock weather" ". ." "news news"');
    expect(zoneOf(el, 'news')?.textContent).toContain('count 0');
  });

  it('AC2: a widget switched off in settings leaves, and its zone collapses', async () => {
    const { fixture, el } = await render(
      provideMirrorWidgets(
        { id: 'clock', zone: 'clock', load: async () => TextWidget },
        {
          id: 'weather',
          zone: 'weather',
          load: async () => TextWidget,
          enabled: (s) => s.units === 'metric',
        },
      ),
    );
    expect(zoneOf(el, 'weather')).not.toBeNull();

    TestBed.inject(SettingsService).update({ units: 'imperial' });
    await settle(fixture);
    expect(zoneOf(el, 'weather')).toBeNull();
    expect(el.querySelector('main')?.style.gridTemplateAreas).toBe('"clock clock" ". ."');
  });

  it('AC3: a widget that throws while rendering is removed; the others keep updating', async () => {
    const { fixture, el } = await render(
      provideMirrorWidgets(
        { id: 'fragile', zone: 'clock', load: async () => FragileWidget },
        { id: 'counter', zone: 'news', load: async () => CounterWidget },
      ),
    );
    expect(zoneOf(el, 'clock')?.textContent).toContain('fragile ok');

    broken.set(true);
    counter.set(1);
    await settle(fixture);
    expect(zoneOf(el, 'clock')).toBeNull();
    expect(errors).toHaveLength(1);
    expect(zoneOf(el, 'news')?.textContent).toContain('count 1');

    counter.set(2);
    await settle(fixture);
    expect(zoneOf(el, 'news')?.textContent).toContain('count 2');
    expect(errors).toHaveLength(1);
  });

  it('AC3: a widget that fails to load only takes out its own zone', async () => {
    const { el } = await render(
      provideMirrorWidgets(
        { id: 'broken', zone: 'weather', load: () => Promise.reject(new Error('chunk 404')) },
        { id: 'clock', zone: 'clock', load: async () => TextWidget },
      ),
    );
    expect(zoneOf(el, 'weather')).toBeNull();
    expect(zoneOf(el, 'clock')?.textContent).toContain('text widget');
    expect(errors).toHaveLength(1);
  });

  it('a broken enabled check hides only that widget', async () => {
    const { el } = await render(
      provideMirrorWidgets(
        {
          id: 'odd',
          zone: 'media',
          load: async () => TextWidget,
          enabled: () => {
            throw new Error('bad check');
          },
        },
        { id: 'clock', zone: 'clock', load: async () => TextWidget },
      ),
    );
    expect(zoneOf(el, 'media')).toBeNull();
    expect(zoneOf(el, 'clock')).not.toBeNull();
  });

  it('stacks several widgets in one zone by order, and hosts overlay widgets', async () => {
    const { el } = await render(
      provideMirrorWidgets(
        { id: 'second', zone: 'news', order: 2, load: async () => TextWidget },
        { id: 'first', zone: 'news', order: 1, load: async () => CounterWidget },
      ),
      provideMirrorWidgets({ id: 'alert', zone: 'overlay', load: async () => TextWidget }),
    );
    const ids = Array.from(zoneOf(el, 'news')?.querySelectorAll('[data-widget]') ?? []).map((w) =>
      w.getAttribute('data-widget'),
    );
    expect(ids).toEqual(['first', 'second']);
    expect(zoneOf(el, 'overlay')?.querySelector('[data-widget="alert"]')).not.toBeNull();
  });

  it('applies the dim level and burn-in shift from DimApi', async () => {
    const level = signal(0.4);
    const offset = signal({ x: 3, y: -2 });
    const { el } = await render({
      provide: DIM_API,
      useValue: { level: level.asReadonly(), offset: offset.asReadonly() },
    });
    const main = el.querySelector<HTMLElement>('main');
    expect(main?.style.filter).toBe('brightness(0.6)');
    expect(main?.style.transform).toBe('translate(3px, -2px)');
  });

  it('animates the shift and dimming, and its padding is wider than the shift (F-03)', () => {
    const mirror = rule('.mirror');
    const transition = declarations(mirror, 'transition').join(' ');
    expect(transition).toMatch(/transform \d+s/);
    expect(transition).toMatch(/filter \d+s/);
    expect(declarations(mirror, 'padding')).toEqual(['var(--mirror-space-5)']);
    // --mirror-space-5 is 5vmin: 54 px on the 1080x1920 portrait screen, 36 px even at 720 px.
    expect((5 / 100) * 720).toBeGreaterThan(MAX_SHIFT_PX);
  });

  it('paints the mirror black with transparent zones and overlay (F-01 AC1)', () => {
    expect(declarations(rule('.mirror'), 'background')).toEqual(['var(--mirror-bg)']);
    expect(declarations(rule('.zone'), 'background')).toEqual(['transparent']);
    expect(declarations(rule('.overlay'), 'background')).toEqual(['transparent']);
  });

  it('fills exactly one viewport and never scrolls (F-01 AC2)', () => {
    const host = rule(':host');
    expect(declarations(host, 'inline-size')).toEqual(['100vw']);
    expect(declarations(host, 'block-size')).toEqual(['100vh']);
    for (const selector of [':host', '.mirror', '.zone', '.overlay', 'app-widget-host']) {
      expect(declarations(rule(selector), 'overflow'), selector).toEqual(['hidden']);
    }
    expect(declarations(rule('.mirror'), 'grid-template-columns')).toEqual([
      'minmax(0, 1fr) minmax(0, 1fr)',
    ]);
    for (const row of ZONE_ROWS)
      expect(row.size).toMatch(/^(fit-content\(\d+%\)|minmax\(0, 1fr\))$/);
  });
});
