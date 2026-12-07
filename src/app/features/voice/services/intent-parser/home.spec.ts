import { TestBed } from '@angular/core/testing';
import type { VoiceIntent } from '@contracts/models';
import { HOME_PHRASES } from './home-phrases';
import { intentToCommand } from './intent-commands';
import {
  IntentParserService,
  VOICE_MATCHERS,
  needsConfirmation,
  parseIntent,
  provideVoiceIntents,
} from './intent-parser';
import { NEWS_MEDIA_PHRASES } from './news-media-phrases';
import { weatherMatcher } from './weather';
import { WEATHER_PHRASES } from './weather-phrases';

const parse = (text: string) => parseIntent(text, [weatherMatcher, ...VOICE_MATCHERS]);

function hasSlots(intent: VoiceIntent, slots: Record<string, string>): boolean {
  return Object.entries(slots).every(([k, v]) => intent.slots[k] === v);
}

describe('smart home intents', () => {
  it("AC1: 'turn off the living room lights' is HOME_CONTROL, off, living room lights", () => {
    const intent = parse('turn off the living room lights');
    expect(intent.name).toBe('HOME_CONTROL');
    expect(intent.slots['action']).toBe('off');
    expect(intent.slots['device']).toBe('living room lights');
    expect(needsConfirmation(intent)).toBe(false);
  });

  it("AC2: 'dim the bedroom lamp to 30 percent' extracts brightness 30", () => {
    const intent = parse('dim the bedroom lamp to 30 percent');
    expect(intent.name).toBe('HOME_CONTROL');
    expect(intent.slots['brightness']).toBe('30');
  });

  it('AC3: at least 90% of 25 home phrasings are understood', () => {
    expect(HOME_PHRASES).toHaveLength(25);
    const misses = HOME_PHRASES.filter(({ text, slots }) => {
      const intent = parse(text);
      return intent.name !== 'HOME_CONTROL' || !hasSlots(intent, slots);
    }).map(({ text }) => `${text} -> ${JSON.stringify(parse(text))}`);
    const score = (HOME_PHRASES.length - misses.length) / HOME_PHRASES.length;
    expect(score, misses.join('\n')).toBeGreaterThanOrEqual(0.9);
  });

  it('leaves the weather, news and media phrasings where they were', () => {
    const weather = WEATHER_PHRASES.filter(({ text }) => parse(text).name !== 'GET_WEATHER');
    const other = NEWS_MEDIA_PHRASES.filter(({ text, name }) => parse(text).name !== name);
    expect([...weather, ...other].map((p) => p.text)).toEqual([]);
  });

  it('maps room aliases and keeps plurals as spoken', () => {
    expect(parse('turn on the lounge lights').slots['room']).toBe('living room');
    expect(parse('switch off the loo light').slots['device']).toBe('bathroom light');
    expect(parse('turn off the bedroom lamps').slots['device']).toBe('bedroom lamps');
  });

  it('asks which device for "turn it off" instead of guessing', () => {
    const intent = parse('turn it off');
    expect(intent.slots).toEqual({ action: 'off', needs: 'device' });
    expect(needsConfirmation(intent)).toBe(true);
    expect(intentToCommand(intent, 'media')).toBeNull();
  });

  it('always flags unlock (and lock) for confirmation', () => {
    for (const text of ['unlock the front door', 'unlock it', 'lock the back door']) {
      const intent = parse(text);
      expect(intent.name).toBe('HOME_CONTROL');
      expect(intent.slots['confirm']).toBe('required');
      expect(needsConfirmation(intent)).toBe(true);
    }
  });

  it('"turn it up" stays a volume command', () => {
    expect(parse('turn it up').name).toBe('MEDIA_CONTROL');
  });

  it('the service uses every matcher once provided', () => {
    TestBed.configureTestingModule({ providers: [provideVoiceIntents()] });
    const parser = TestBed.inject(IntentParserService);
    expect(parser.parse('lights off').name).toBe('HOME_CONTROL');
    expect(parser.parse('skip').name).toBe('MEDIA_CONTROL');
    TestBed.resetTestingModule();
  });
});

describe('intentToCommand for the home', () => {
  const command = (text: string) => intentToCommand(parse(text), null);

  it('maps on/off and brightness to home.set', () => {
    expect(command('turn off the living room lights')).toEqual({
      cmd: 'home.set',
      args: { device: 'living room lights', room: 'living room', domain: 'light', state: 'off' },
    });
    expect(command('dim the bedroom lamp to 30 percent')).toEqual({
      cmd: 'home.set',
      args: { device: 'bedroom lamp', room: 'bedroom', domain: 'light', brightness: '30' },
    });
  });

  it('maps toggle, scenes, lock and unlock', () => {
    expect(command('toggle the garage light')?.cmd).toBe('home.toggle');
    expect(command('movie mode')).toEqual({ cmd: 'home.scene', args: { scene: 'movie' } });
    expect(command('lock the front door')?.cmd).toBe('home.lock');
    expect(command('unlock the front door')).toEqual({
      cmd: 'home.unlock.request',
      args: { device: 'front door', domain: 'lock' },
    });
  });
});
