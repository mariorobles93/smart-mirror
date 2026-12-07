import { DOCUMENT, InjectionToken, Injectable, inject } from '@angular/core';

/** The wall clock behind an injectable (AGENTS.md), so tests can set the time. */
@Injectable({ providedIn: 'root' })
export class ClockSource {
  now(): Date {
    return new Date();
  }
}

const FALLBACK_LOCALE = 'en-US';

/**
 * The locale for dates and times. Defaults to the kiosk browser's language (set with Chromium's
 * `--lang` flag on the device, decision 0016); an unsupported value falls back to en-US.
 */
export const MIRROR_LOCALE = new InjectionToken<string>('MIRROR_LOCALE', {
  providedIn: 'root',
  factory: () => supportedLocale(inject(DOCUMENT).defaultView?.navigator.language),
});

export function supportedLocale(locale: string | undefined): string {
  if (!locale) return FALLBACK_LOCALE;
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([locale])[0] ?? FALLBACK_LOCALE;
  } catch {
    return FALLBACK_LOCALE; // malformed tag
  }
}
