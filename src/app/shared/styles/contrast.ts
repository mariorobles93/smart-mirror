/** WCAG 2 colour contrast helpers, used to check mirror text colours against the black background. */

/** Minimum contrast for any text on the mirror (WCAG AAA). */
export const MIN_MIRROR_CONTRAST = 7;

/** Parses `#rgb` or `#rrggbb` into 0-255 channels; returns null for anything else. */
export function parseHexColor(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const digits = m[1].length === 3 ? [...m[1]].map((d) => d + d) : m[1].match(/../g);
  if (!digits) return null;
  const [r, g, b] = digits.map((d) => parseInt(d, 16));
  return [r, g, b];
}

/** Relative luminance of an sRGB colour, 0 (black) to 1 (white). */
export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Contrast ratio between two hex colours, from 1 to 21. Throws on an unparseable colour. */
export function contrastRatio(a: string, b: string): number {
  const ca = parseHexColor(a);
  const cb = parseHexColor(b);
  if (!ca || !cb) throw new Error(`Not a hex colour: ${ca ? b : a}`);
  const [hi, lo] = [relativeLuminance(ca), relativeLuminance(cb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
