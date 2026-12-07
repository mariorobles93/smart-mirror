import type { NewsArticle, UserProfile } from '@contracts/models';

/*
 * Preference profile defaults and validation (C-01), shared by the app and the proxy's
 * /api/profile route. Keep this file free of runtime imports and non-erasable TypeScript (no enums,
 * no parameter properties): the Node proxy loads it directly with Node's type stripping.
 */

/** Most entries one list may hold; generous, but keeps the stored profile small. */
export const MAX_LIST_ENTRIES = 500;
/** Longest single entry (a topic, keyword, source, show or channel), in characters. */
export const MAX_ENTRY_LENGTH = 200;
export const MIN_TTS_RATE = 0.5;
export const MAX_TTS_RATE = 2;

/** An empty profile: no topics, nothing blocked, so the mirror behaves as in V1. */
export const DEFAULT_PROFILE: UserProfile = {
  topics: [],
  keywords: [],
  blockedSources: [],
  topicWeights: {},
  podcastShows: [],
  youtubeChannels: [],
  ttsSettings: {
    voice: '',
    rate: 1,
    autoBriefing: false,
    briefingTime: '07:00',
    briefingDays: [1, 2, 3, 4, 5],
  },
};

type ListKey = 'topics' | 'keywords' | 'blockedSources' | 'podcastShows' | 'youtubeChannels';

/** The free-text lists, with the name used in messages. */
const LISTS: Record<ListKey, string> = {
  topics: 'Topics',
  keywords: 'Keywords',
  blockedSources: 'Blocked sources',
  podcastShows: 'Podcast shows',
  youtubeChannels: 'YouTube channels',
};
const LIST_KEYS = Object.keys(LISTS) as ListKey[];

type Check = (value: unknown) => string[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Case-insensitive key,so "Formula 1" and "formula 1" count as the same entry. */
function entryKey(entry: string): string {
  return entry.trim().normalize('NFKC').toLocaleLowerCase();
}

function listCheck(label: string): Check {
  return (v) => {
    if (!Array.isArray(v) || !v.every((e) => typeof e === 'string')) {
      return [`${label} must be a list of names.`];
    }
    const list = v as string[];
    const errors: string[] = [];
    if (list.length > MAX_LIST_ENTRIES) {
      errors.push(`${label} can hold at most ${MAX_LIST_ENTRIES} entries.`);
    }
    if (list.some((e) => entryKey(e) === '')) {
      errors.push(`${label} must not contain an empty entry.`);
    }
    const seen = new Set<string>();
    for (const entry of list) {
      const key = entryKey(entry);
      if (key === '') continue;
      if (entry.trim().length > MAX_ENTRY_LENGTH) {
        errors.push(`${label} entries must be at most ${MAX_ENTRY_LENGTH} characters.`);
      } else if (seen.has(key)) {
        errors.push(`${label} already contains “${entry.trim()}”.`);
      }
      seen.add(key);
    }
    return [...new Set(errors)];
  };
}

const CHECKS: Record<keyof UserProfile, Check> = {
  topics: listCheck(LISTS.topics),
  keywords: listCheck(LISTS.keywords),
  blockedSources: listCheck(LISTS.blockedSources),
  podcastShows: listCheck(LISTS.podcastShows),
  youtubeChannels: listCheck(LISTS.youtubeChannels),
  topicWeights: (v) =>
    isRecord(v) && Object.values(v).every((w) => inRange(w, -1, 1))
      ? []
      : ['Topic weights must be numbers from -1 to 1.'],
  ttsSettings: (v) => {
    if (!isRecord(v)) return ['Speech settings must have a voice, rate and briefing schedule.'];
    const errors: string[] = [];
    if (typeof v['voice'] !== 'string') errors.push('Voice must be a name (empty for default).');
    if (!inRange(v['rate'], MIN_TTS_RATE, MAX_TTS_RATE)) {
      errors.push(`Speech rate must be between ${MIN_TTS_RATE} and ${MAX_TTS_RATE}.`);
    }
    if (typeof v['autoBriefing'] !== 'boolean') errors.push('Auto briefing must be on or off.');
    if (typeof v['briefingTime'] !== 'string' || !TIME.test(v['briefingTime'])) {
      errors.push('Briefing time must be HH:MM (24-hour).');
    }
    const days = v['briefingDays'];
    const daysOk =
      Array.isArray(days) &&
      days.every((d) => Number.isInteger(d) && inRange(d, 0, 6)) &&
      new Set(days).size === days.length;
    if (!daysOk) errors.push('Briefing days must be distinct weekdays from 0 (Sunday) to 6.');
    return errors;
  },
};

const KEYS = Object.keys(CHECKS) as (keyof UserProfile)[];

/** Every problem with a full profile, as messages for the owner. Empty means valid. */
export function validateProfile(candidate: unknown): string[] {
  if (!isRecord(candidate)) return ['Profile must be an object.'];
  return KEYS.flatMap((key) => CHECKS[key](candidate[key]));
}

/**
 * Turns whatever was stored (cleared or corrupted storage, an older version) into a usable
 * profile: each top-level field that is missing or invalid takes its default; unknown keys go.
 */
export function normalizeProfile(raw: unknown): UserProfile {
  const source = isRecord(raw) ? raw : {};
  const result: Record<string, unknown> = { ...structuredClone(DEFAULT_PROFILE) };
  for (const key of KEYS) {
    const value = source[key];
    if (value !== undefined && CHECKS[key](value).length === 0) {
      result[key] = structuredClone(value);
    }
  }
  return result as unknown as UserProfile;
}

/**
 * Applies a partial change: top-level keys are replaced whole, as `ProfileApi.update` says.
 * List entries are trimmed, so " Formula 1 " is stored as "Formula 1" and "  " counts as empty.
 */
export function mergeProfile(current: UserProfile, patch: Partial<UserProfile>): UserProfile {
  const next: UserProfile = { ...current, ...structuredClone(patch) };
  for (const key of LIST_KEYS) {
    const list: unknown = next[key];
    if (Array.isArray(list)) {
      next[key] = list.map((e: unknown) => (typeof e === 'string' ? e.trim() : e)) as string[];
    }
  }
  return next;
}

/** News without articles from blocked sources (matched case-insensitively). Order is kept. */
export function withoutBlockedSources(
  articles: readonly NewsArticle[],
  profile: Pick<UserProfile, 'blockedSources'>,
): NewsArticle[] {
  if (profile.blockedSources.length === 0) return [...articles];
  const blocked = new Set(profile.blockedSources.map(entryKey));
  return articles.filter((a) => !blocked.has(entryKey(a.source)));
}
