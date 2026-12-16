import { Injectable, InjectionToken, inject, type Provider } from '@angular/core';
import type { VoiceIntent } from '@contracts/models';
import type { IntentParser } from '@contracts/services';
import type { IntentMatcher } from './matcher';
import { homeMatcher } from './home';
import { mediaMatcher } from './media';
import { newsMatcher } from './news';
import { normalize } from './normalize';
import { weatherMatcher } from './weather';

/** Below this the phrase is UNKNOWN. */
export const MIN_CONFIDENCE = 0.4;
/** Below this (and above MIN_CONFIDENCE) the caller should confirm before acting. */
export const CONFIRM_CONFIDENCE = 0.75;

const UNKNOWN = (): VoiceIntent => ({ name: 'UNKNOWN', slots: {}, confidence: 0 });

/** Pure parse: runs every matcher on the normalised text and keeps the most confident reading. */
export function parseIntent(text: string, matchers: readonly IntentMatcher[]): VoiceIntent {
  const normalized = normalize(text);
  if (!normalized) return UNKNOWN();
  let best: VoiceIntent | null = null;
  for (const match of matchers) {
    const result = match(normalized);
    if (result && (!best || result.confidence > best.confidence)) best = result;
  }
  if (!best || best.confidence < MIN_CONFIDENCE) return UNKNOWN();
  return { ...best, confidence: Math.min(1, best.confidence) };
}

/** True when the intent is a guess the mirror should confirm ("Did you mean the weather?"). */
export function needsConfirmation(intent: VoiceIntent): boolean {
  return intent.name !== 'UNKNOWN' && intent.confidence < CONFIRM_CONFIDENCE;
}

/** Extra intent matchers (V-03b news and media). The weather matcher is always included. */
export const INTENT_MATCHERS = new InjectionToken<readonly IntentMatcher[]>('INTENT_MATCHERS', {
  providedIn: 'root',
  factory: () => [],
});

/** The mirror's intent parser (CT-2 `IntentParser`). English only. */
@Injectable({ providedIn: 'root' })
export class IntentParserService implements IntentParser {
  readonly #matchers = [weatherMatcher, ...inject(INTENT_MATCHERS)];

  parse(text: string): VoiceIntent {
    return parseIntent(text, this.#matchers);
  }
}

/** The news and media matchers (V-03b). */
export const NEWS_MEDIA_MATCHERS: readonly IntentMatcher[] = [newsMatcher, mediaMatcher];

/** Adds the news and media matchers to the parser (V-03b). */
export function provideNewsMediaIntents(): Provider {
  return { provide: INTENT_MATCHERS, useValue: NEWS_MEDIA_MATCHERS };
}

/** Every V-03 matcher beyond weather: news, media (V-03b) and home (V-03c). */
export const VOICE_MATCHERS: readonly IntentMatcher[] = [...NEWS_MEDIA_MATCHERS, homeMatcher];

/** Adds the news, media and smart home matchers to the parser (V-03b, V-03c). */
export function provideVoiceIntents(): Provider {
  return { provide: INTENT_MATCHERS, useValue: VOICE_MATCHERS };
}
