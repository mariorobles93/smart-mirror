import { TestBed } from '@angular/core/testing';
import type { VoiceIntent } from '@contracts/models';
import { intentToCommand } from './intent-commands';
import {
  IntentParserService,
  NEWS_MEDIA_MATCHERS,
  parseIntent,
  provideNewsMediaIntents,
} from './intent-parser';
import { NEWS_MEDIA_PHRASES } from './news-media-phrases';
import { matchShowName } from './show-match';
import { weatherMatcher } from './weather';
import { WEATHER_PHRASES } from './weather-phrases';

const parse = (text: string) => parseIntent(text, [weatherMatcher, ...NEWS_MEDIA_MATCHERS]);

function hasSlots(intent: VoiceIntent, slots: Record<string, string>): boolean {
  return Object.entries(slots).every(([k, v]) => intent.slots[k] === v);
}

describe('news and media intents', () => {
  it("AC1: 'read the news' is READ_NEWS", () => {
    const intent = parse('read the news');
    expect(intent.name).toBe('READ_NEWS');
    expect(intent.slots['action']).toBe('read');
    expect(intent.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it("AC2: 'play my podcast' is MEDIA_CONTROL, action play, target podcast", () => {
    const intent = parse('play my podcast');
    expect(intent).toEqual(
      expect.objectContaining({
        name: 'MEDIA_CONTROL',
        slots: { action: 'play', target: 'podcast' },
      }),
    );
  });

  it('AC3: at least 90% of 25 news and media phrasings are understood', () => {
    expect(NEWS_MEDIA_PHRASES).toHaveLength(25);
    const misses = NEWS_MEDIA_PHRASES.filter(({ text, name, slots }) => {
      const intent = parse(text);
      return intent.name !== name || !hasSlots(intent, slots);
    }).map(({ text }) => `${text} -> ${JSON.stringify(parse(text))}`);
    const score = (NEWS_MEDIA_PHRASES.length - misses.length) / NEWS_MEDIA_PHRASES.length;
    expect(score, misses.join('\n')).toBeGreaterThanOrEqual(0.9);
  });

  it('does not take weather phrasings away from the weather intent', () => {
    const misses = WEATHER_PHRASES.filter(({ text }) => parse(text).name !== 'GET_WEATHER');
    expect(misses.map((p) => p.text)).toEqual([]);
  });

  it.each(['banana telephone', 'what time is it', 'tell me a joke', 'turn off the lights'])(
    '%j is neither news nor media',
    (text) => {
      expect(['READ_NEWS', 'MEDIA_CONTROL']).not.toContain(parse(text).name);
    },
  );

  it('the service uses the matchers once provided', () => {
    TestBed.configureTestingModule({ providers: [provideNewsMediaIntents()] });
    expect(TestBed.inject(IntentParserService).parse('skip').name).toBe('MEDIA_CONTROL');
    TestBed.resetTestingModule();
  });
});

describe('intentToCommand', () => {
  const command = (text: string, active: 'news' | 'media' | null = null) =>
    intentToCommand(parse(text), active);

  it('maps news intents to news.* commands', () => {
    expect(command('read the sports news')).toEqual({
      cmd: 'news.read',
      args: { topic: 'sports' },
    });
    expect(command('next story')?.cmd).toBe('news.next');
    expect(command('stop reading')?.cmd).toBe('news.stop');
  });

  it('maps media intents to media.* commands with their slots as args', () => {
    expect(command('play my podcast')).toEqual({ cmd: 'media.play', args: { target: 'podcast' } });
    expect(command('turn it up')).toEqual({ cmd: 'media.volume', args: { delta: '0.1' } });
    expect(command('volume 7')).toEqual({ cmd: 'media.volume', args: { level: '0.7' } });
  });

  it('"stop" while the news is read stops the news; while music plays it pauses', () => {
    expect(command('stop', 'news')).toEqual({ cmd: 'news.stop', args: {} });
    expect(command('stop', 'media')).toEqual({ cmd: 'media.pause', args: {} });
    expect(command('stop', null)).toEqual({ cmd: 'media.pause', args: {} });
    expect(command('skip', 'news')?.cmd).toBe('news.next');
    expect(command('skip', 'media')?.cmd).toBe('media.next');
  });

  it('a phrase that names the media goes to the player even while the news is read', () => {
    expect(command('pause the music', 'news')?.cmd).toBe('media.pause');
  });

  it('returns null for other intents', () => {
    expect(command("what's the weather")).toBeNull();
    expect(intentToCommand({ name: 'UNKNOWN', slots: {}, confidence: 0 }, null)).toBeNull();
  });
});

describe('matchShowName', () => {
  const shows = ['The Daily', 'Hard Fork', 'Daily Boost', 'Radiolab', 'Radio Lab Live'];

  it('takes the show name as a slot and finds the known title', () => {
    const intent = parse('play the latest episode of the daily');
    expect(matchShowName(intent.slots['show'], shows).title).toBe('The Daily');
    expect(matchShowName('the hard fork', shows).title).toBe('Hard Fork');
  });

  it('copes with a misheard name', () => {
    expect(matchShowName('hard fort', shows).title).toBe('Hard Fork');
    expect(matchShowName('radio lab', shows).title).toBe('Radiolab');
  });

  it('asks rather than guesses between similar-sounding shows', () => {
    const match = matchShowName('daly', ['Daily', 'Dally']);
    expect(match.title).toBeNull();
    expect(match.candidates).toEqual(expect.arrayContaining(['Daily', 'Dally']));
  });

  it('returns nothing for an unknown show', () => {
    expect(matchShowName('serial', shows)).toEqual({ title: null, score: 0, candidates: [] });
  });
});
