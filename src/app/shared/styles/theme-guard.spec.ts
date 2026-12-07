import { contrastRatio, MIN_MIRROR_CONTRAST } from './contrast';
import { allStylesheets, declarations } from '../../../testing/css';

/**
 * Guards F-01 for every stylesheet in the app, including widgets added later: no filled panels
 * (only black or transparent backgrounds) and no text colour below 7:1 on black.
 */
const sheets = allStylesheets();

const ALLOWED_BACKGROUNDS = new Set(['transparent', 'none', 'var(--mirror-bg)', '#000', '#000000']);
const ALLOWED_COLOR_KEYWORDS = new Set([
  'inherit',
  'currentcolor',
  'var(--mirror-text)',
  'var(--mirror-text-dim)',
]);

describe('theme guard (F-01)', () => {
  it('finds the app stylesheets', () => {
    expect(sheets.map((s) => s.file)).toEqual(
      expect.arrayContaining(['src/styles.css', 'src/app/layout/mirror-shell/mirror-shell.css']),
    );
  });

  it('never fills a background with anything but black or transparent', () => {
    for (const { file, css } of sheets) {
      for (const value of [
        ...declarations(css, 'background'),
        ...declarations(css, 'background-color'),
      ]) {
        expect(ALLOWED_BACKGROUNDS.has(value.toLowerCase()), `${file}: background ${value}`).toBe(
          true,
        );
      }
    }
  });

  it('only uses text colours with at least 7:1 contrast on black', () => {
    for (const { file, css } of sheets) {
      for (const value of declarations(css, 'color')) {
        if (ALLOWED_COLOR_KEYWORDS.has(value.toLowerCase())) continue;
        expect(value, `${file}: color ${value} must be a theme token or hex`).toMatch(
          /^#[0-9a-f]{3,6}$/i,
        );
        expect(contrastRatio(value, '#000'), `${file}: color ${value}`).toBeGreaterThanOrEqual(
          MIN_MIRROR_CONTRAST,
        );
      }
    }
  });
});
