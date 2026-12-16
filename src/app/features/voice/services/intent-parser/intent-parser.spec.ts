import { TestBed } from '@angular/core/testing';
import type { IntentMatcher } from './matcher';
import {
  CONFIRM_CONFIDENCE,
  INTENT_MATCHERS,
  IntentParserService,
  needsConfirmation,
  parseIntent,
} from './intent-parser';
import { normalize } from './normalize';
import { weatherMatcher } from './weather';
import { UNKNOWN_PHRASES, WEATHER_PHRASES } from './weather-phrases';

const parse = (text: string) => parseIntent(text, [weatherMatcher]);

describe('normalize', () => {
  it('drops fillers, wake words and punctuation and expands contractions', () => {
    expect(normalize("Hey Mirror, uh, could you please tell me what's the weather?")).toBe(
      'what is the weather',
    );
    expect(normalize('What’s it like at 3.30 PM?')).toBe('what is it at 3:30 pm');
  });
});

describe('intent parser', () => {
  it("AC1: 'what's the weather tomorrow' is GET_WEATHER, day tomorrow, confidence >= 0.8", () => {
    const intent = parse("what's the weather tomorrow");
    expect(intent.name).toBe('GET_WEATHER');
    expect(intent.slots['day']).toBe('tomorrow');
    expect(intent.confidence).toBeGreaterThanOrEqual(0.8);
    expect(needsConfirmation(intent)).toBe(false);
  });

  it.each(UNKNOWN_PHRASES)('AC2: %j is UNKNOWN', (text) => {
    expect(parse(text)).toEqual({ name: 'UNKNOWN', slots: {}, confidence: 0 });
  });

  it('AC3: at least 90% of 25 weather phrasings give the right intent and slots', () => {
    expect(WEATHER_PHRASES).toHaveLength(25);
    const misses = WEATHER_PHRASES.filter(({ text, slots }) => {
      const intent = parse(text);
      return (
        intent.name !== 'GET_WEATHER' ||
        JSON.stringify(sorted(intent.slots)) !== JSON.stringify(sorted(slots))
      );
    }).map(({ text }) => `${text} -> ${JSON.stringify(parse(text))}`);
    const score = (WEATHER_PHRASES.length - misses.length) / WEATHER_PHRASES.length;
    expect(score, misses.join('\n')).toBeGreaterThanOrEqual(0.9);
  });

  it('asks to confirm vague or bare phrases instead of acting on them', () => {
    const vague = parse("what's it like outside");
    expect(vague.name).toBe('GET_WEATHER');
    expect(vague.confidence).toBeLessThan(CONFIRM_CONFIDENCE);
    expect(needsConfirmation(vague)).toBe(true);
    expect(needsConfirmation(parse('rain'))).toBe(true);
    expect(needsConfirmation(parse('will it rain'))).toBe(false);
  });

  it('keeps confidence between 0 and 1 and never confirms UNKNOWN', () => {
    for (const { text } of WEATHER_PHRASES) {
      const { confidence } = parse(text);
      expect(confidence).toBeGreaterThan(0);
      expect(confidence).toBeLessThanOrEqual(1);
    }
    expect(needsConfirmation(parse('banana telephone'))).toBe(false);
  });

  it('reads 12-hour, 24-hour and named times', () => {
    expect(parse('weather at 7 am').slots['time']).toBe('07:00');
    expect(parse('weather at 12 am').slots['time']).toBe('00:00');
    expect(parse('weather at 18:45').slots['time']).toBe('18:45');
    expect(parse('weather at noon').slots['time']).toBe('12:00');
    expect(parse('weather in the morning').slots).toEqual({ time: 'morning' });
  });

  it('keeps the best of several matchers, so new intents plug in (V-03b)', () => {
    const news: IntentMatcher = (t) =>
      /\bnews\b/.test(t) ? { name: 'READ_NEWS', slots: {}, confidence: 0.9 } : null;
    expect(parseIntent('read the news', [weatherMatcher, news]).name).toBe('READ_NEWS');
    expect(parseIntent('weather tomorrow', [weatherMatcher, news]).name).toBe('GET_WEATHER');
  });
});

describe('IntentParserService', () => {
  it('parses weather and includes matchers from INTENT_MATCHERS', () => {
    const media: IntentMatcher = (t) =>
      t.startsWith('play') ? { name: 'MEDIA_CONTROL', slots: {}, confidence: 0.85 } : null;
    TestBed.configureTestingModule({
      providers: [{ provide: INTENT_MATCHERS, useValue: [media] }],
    });
    const parser = TestBed.inject(IntentParserService);
    expect(parser.parse('will it snow tomorrow').name).toBe('GET_WEATHER');
    expect(parser.parse('play some jazz').name).toBe('MEDIA_CONTROL');
  });
});

function sorted(slots: Record<string, string>): [string, string][] {
  return Object.entries(slots).sort(([a], [b]) => a.localeCompare(b));
}
