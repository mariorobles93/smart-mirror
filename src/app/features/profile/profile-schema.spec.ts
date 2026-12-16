import type { NewsArticle } from '@contracts/models';
import {
  DEFAULT_PROFILE,
  MAX_ENTRY_LENGTH,
  MAX_LIST_ENTRIES,
  mergeProfile,
  normalizeProfile,
  validateProfile,
  withoutBlockedSources,
} from './profile-schema';

function article(id: string, source: string): NewsArticle {
  return { id, title: id, source, publishedAt: '2026-12-07T08:00:00Z', link: `https://x/${id}` };
}

describe('profile schema', () => {
  it('accepts the default (empty) profile', () => {
    expect(validateProfile(DEFAULT_PROFILE)).toEqual([]);
  });

  it('AC2: articles from a blocked source are not shown, whatever the case', () => {
    const news = [article('a', 'BBC News'), article('b', 'Daily Rumour'), article('c', 'Reuters')];
    const kept = withoutBlockedSources(news, { blockedSources: ['daily rumour'] });
    expect(kept.map((a) => a.id)).toEqual(['a', 'c']);
  });

  it('an empty profile blocks nothing, like V1', () => {
    const news = [article('a', 'BBC News'), article('b', 'Reuters')];
    expect(withoutBlockedSources(news, DEFAULT_PROFILE)).toEqual(news);
  });

  it('AC3: empty and duplicate entries are reported per list', () => {
    const errors = validateProfile({
      ...DEFAULT_PROFILE,
      topics: ['Formula 1', 'FORMULA 1'],
      keywords: [''],
      youtubeChannels: ['A', 'B', 'a'],
    });
    expect(errors).toEqual([
      'Topics already contains “FORMULA 1”.',
      'Keywords must not contain an empty entry.',
      'YouTube channels already contains “a”.',
    ]);
  });

  it('accepts very long lists up to the limit and refuses longer ones with one message', () => {
    const full = Array.from({ length: MAX_LIST_ENTRIES }, (_, i) => `topic ${i}`);
    expect(validateProfile({ ...DEFAULT_PROFILE, topics: full })).toEqual([]);
    expect(validateProfile({ ...DEFAULT_PROFILE, topics: [...full, 'one more'] })).toEqual([
      `Topics can hold at most ${MAX_LIST_ENTRIES} entries.`,
    ]);
    const long = ['x'.repeat(MAX_ENTRY_LENGTH + 1), 'y'.repeat(MAX_ENTRY_LENGTH + 1)];
    expect(validateProfile({ ...DEFAULT_PROFILE, keywords: long })).toEqual([
      `Keywords entries must be at most ${MAX_ENTRY_LENGTH} characters.`,
    ]);
  });

  it('checks speech settings and topic weights', () => {
    const errors = validateProfile({
      ...DEFAULT_PROFILE,
      topicWeights: { f1: 2 },
      ttsSettings: {
        voice: '',
        rate: 3,
        autoBriefing: true,
        briefingTime: '7am',
        briefingDays: [1, 1],
      },
    });
    expect(errors).toEqual([
      'Topic weights must be numbers from -1 to 1.',
      'Speech rate must be between 0.5 and 2.',
      'Briefing time must be HH:MM (24-hour).',
      'Briefing days must be distinct weekdays from 0 (Sunday) to 6.',
    ]);
  });

  it('merge replaces top-level keys whole and trims list entries', () => {
    const merged = mergeProfile(DEFAULT_PROFILE, { topics: ['  Space '], keywords: ['ai'] });
    expect(merged.topics).toEqual(['Space']);
    expect(merged.keywords).toEqual(['ai']);
    expect(DEFAULT_PROFILE.topics).toEqual([]);
  });

  it('normalise keeps valid fields, defaults the rest and drops unknown keys', () => {
    expect(normalizeProfile({ topics: ['Space'], keywords: [''], legacy: 1 })).toEqual({
      ...DEFAULT_PROFILE,
      topics: ['Space'],
    });
    expect(normalizeProfile(null)).toEqual(DEFAULT_PROFILE);
  });
});
