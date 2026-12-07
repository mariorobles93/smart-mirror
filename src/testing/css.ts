import { readdirSync, readFileSync } from 'node:fs';

/** Test-only helpers for reading the app's stylesheets. Paths are relative to the repo root. */

/** Custom properties declared in a stylesheet, name to raw value. */
export function readTokens(path: string): Map<string, string> {
  const css = stripComments(readFileSync(path, 'utf8'));
  const tokens = new Map<string, string>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(m[1], m[2].trim());
  return tokens;
}

/** Every stylesheet under src/: .css files plus inline `styles:` blocks in components. */
export function allStylesheets(): { file: string; css: string }[] {
  const files = readdirSync('src', { recursive: true }).map((f) => `src/${f.replace(/\\/g, '/')}`);
  const sheets = files
    .filter((f) => f.endsWith('.css'))
    .map((file) => ({ file, css: readFileSync(file, 'utf8') }));
  for (const file of files.filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))) {
    for (const m of readFileSync(file, 'utf8').matchAll(/styles:\s*`([^`]*)`/g)) {
      sheets.push({ file, css: m[1] });
    }
  }
  return sheets.map(({ file, css }) => ({ file, css: stripComments(css) }));
}

/** Declarations of one property (exact name, not as part of a custom property). */
export function declarations(css: string, property: string): string[] {
  const re = new RegExp(`(?<![\\w-])${property}\\s*:\\s*([^;}]+)`, 'g');
  return [...css.matchAll(re)].map((m) => m[1].trim());
}

export function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}
