import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { declarations, stripComments } from '../../../testing/css';
import { MirrorShell } from './mirror-shell';

const shellCss = stripComments(
  readFileSync('src/app/layout/mirror-shell/mirror-shell.css', 'utf8'),
);

/** The body of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|})\\s*${escaped}\\s*{([^}]*)}`).exec(shellCss)?.[1] ?? '';
}

describe('MirrorShell', () => {
  it('renders the empty mirror with its four regions', async () => {
    const fixture = TestBed.createComponent(MirrorShell);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const regions = Array.from(el.querySelectorAll('[data-region]')).map((r) =>
      r.getAttribute('data-region'),
    );
    expect(regions).toEqual(['top-left', 'top-right', 'middle', 'bottom']);
    // Empty shell: no widget content yet.
    expect(el.textContent?.trim()).toBe('');
  });

  it('paints the mirror black with transparent regions (F-01 AC1)', () => {
    expect(declarations(rule('.mirror'), 'background')).toEqual(['var(--mirror-bg)']);
    expect(declarations(rule('.region'), 'background')).toEqual(['transparent']);
  });

  it('fills exactly one viewport and never scrolls (F-01 AC2)', () => {
    const host = rule(':host');
    expect(declarations(host, 'inline-size')).toEqual(['100vw']);
    expect(declarations(host, 'block-size')).toEqual(['100vh']);
    for (const selector of [':host', '.mirror', '.region']) {
      expect(declarations(rule(selector), 'overflow'), selector).toEqual(['hidden']);
    }
    // Flexible tracks are clamped so content cannot push the grid past the screen.
    expect(declarations(rule('.mirror'), 'grid-template-rows')).toEqual([
      'auto minmax(0, 1fr) auto',
    ]);
    expect(declarations(rule('.mirror'), 'grid-template-columns')).toEqual([
      'minmax(0, 1fr) minmax(0, 1fr)',
    ]);
  });
});
