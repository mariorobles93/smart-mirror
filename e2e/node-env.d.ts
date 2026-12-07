/** Minimal typing for the one Node global the Playwright config reads (avoids @types/node). */
declare const process: { env: Record<string, string | undefined> };
