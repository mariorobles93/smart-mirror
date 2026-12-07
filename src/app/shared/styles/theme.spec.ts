import { readFileSync } from 'node:fs';
import { contrastRatio, MIN_MIRROR_CONTRAST } from './contrast';
import { readTokens } from '../../../testing/css';

const tokens = readTokens('src/app/shared/styles/theme.css');
const globalCss = readFileSync('src/styles.css', 'utf8');

describe('mirror theme tokens (F-01)', () => {
  it('uses a pure black background', () => {
    expect(['#000', '#000000']).toContain(tokens.get('--mirror-bg'));
  });

  it('keeps every text colour at 7:1 or more against black', () => {
    const textTokens = [...tokens].filter(([name]) => name.startsWith('--mirror-text'));
    expect(textTokens.length).toBeGreaterThanOrEqual(2);
    for (const [name, value] of textTokens) {
      expect(contrastRatio(value, '#000'), name).toBeGreaterThanOrEqual(MIN_MIRROR_CONTRAST);
    }
  });

  it('sizes text in viewport units with a legible pixel floor', () => {
    const sizes = [...tokens].filter(([name]) => name.startsWith('--mirror-font-size-'));
    expect(sizes.map(([n]) => n)).toEqual(
      expect.arrayContaining(['--mirror-font-size-min', '--mirror-font-size-body']),
    );
    for (const [name, value] of sizes) {
      const m = /^max\(([\d.]+)vmin,\s*(\d+)px\)$/.exec(value);
      expect(m, `${name}: ${value}`).not.toBeNull();
      expect(Number(m?.[2]), name).toBeGreaterThanOrEqual(16);
    }
  });

  it('dims images through a brightness token below 1', () => {
    const brightness = Number(tokens.get('--mirror-media-brightness'));
    expect(brightness).toBeGreaterThan(0);
    expect(brightness).toBeLessThan(1);
    expect(globalCss).toMatch(
      /img,[\s\S]*?filter:\s*brightness\(var\(--mirror-media-brightness\)\)/,
    );
  });
});

describe('global styles (F-01)', () => {
  it('loads the theme and paints the page black with light text', () => {
    expect(globalCss).toContain("@import './app/shared/styles/theme.css'");
    expect(globalCss).toMatch(/background:\s*var\(--mirror-bg\)/);
    expect(globalCss).toMatch(/color:\s*var\(--mirror-text\)/);
  });

  it('hides browser scrollbars', () => {
    expect(globalCss).toMatch(/scrollbar-width:\s*none/);
    expect(globalCss).toMatch(/::-webkit-scrollbar\s*{\s*display:\s*none/);
  });
});
