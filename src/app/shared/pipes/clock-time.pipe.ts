import { DOCUMENT, Pipe, inject, type PipeTransform } from '@angular/core';
import type { AppSettings } from '@contracts/models';
import { SettingsService } from '../../core/config/settings.service';

const FALLBACK_LOCALE = 'en-US';

/** The kiosk browser's language when Intl supports it, else en-US (as decision 0016). */
export function displayLocale(locale: string | undefined): string {
  if (!locale) return FALLBACK_LOCALE;
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([locale])[0] ?? FALLBACK_LOCALE;
  } catch {
    return FALLBACK_LOCALE;
  }
}

export function formatClockTime(
  date: Date,
  format: AppSettings['clockFormat'],
  locale: string,
  timeZone?: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    hour: format === '24h' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hourCycle: format === '24h' ? 'h23' : 'h12',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

/**
 * `{{ iso | clockTime }}` shows an ISO 8601 string (or Date) as "07:05" or "7:05 AM" following
 * `settings().clockFormat`. An optional IANA time zone (`| clockTime: weather.timezone`) shows
 * the time where it happens, such as sunrise at the forecast location. Invalid input gives "--".
 */
@Pipe({ name: 'clockTime', pure: false })
export class ClockTimePipe implements PipeTransform {
  readonly #settings = inject(SettingsService).settings;
  readonly #locale = displayLocale(inject(DOCUMENT).defaultView?.navigator.language);

  transform(value: string | Date | null | undefined, timeZone?: string): string {
    if (value === null || value === undefined || value === '') return '--';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    try {
      return formatClockTime(date, this.#settings().clockFormat, this.#locale, timeZone);
    } catch {
      return formatClockTime(date, this.#settings().clockFormat, this.#locale); // bad time zone
    }
  }
}
