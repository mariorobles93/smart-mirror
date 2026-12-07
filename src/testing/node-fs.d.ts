/**
 * Minimal typing for the Node APIs specs use to read stylesheets (avoids pulling in @types/node).
 * Paths are relative to the repo root, where `ng test` runs.
 */
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function readdirSync(path: string, options: { recursive: true }): string[];
}
