import type { IntentMatcher } from './matcher';

/*
 * READ_NEWS (V-03b). Works on normalised text (see normalize.ts). Slots:
 *   action   read | next | previous | stop
 *   topic    business | entertainment | health | politics | science | sports | technology | world
 */

const NEWS = /\b(news|headlines?|top stories|stories|articles?|story)\b/;
const READ =
  /\b(read|play|put on|what is|what are|any|latest|catch me up|brief me|briefing|give me|hear)\b/;
const ITEM = /\b(story|article|headline|item)\b/;

const TOPICS: readonly [string, RegExp][] = [
  ['sports', /\b(sports?|football|soccer|cricket|tennis|basketball)\b/],
  ['technology', /\b(tech|technology|computers?|gadgets?)\b/],
  ['business', /\b(business|markets?|economy|finance|stocks?)\b/],
  ['science', /\bscience\b/],
  ['health', /\bhealth\b/],
  ['entertainment', /\b(entertainment|celebrity|movies?|films?)\b/],
  ['politics', /\b(politics|political|election)\b/],
  ['world', /\b(world|international)\b/],
];

function topic(t: string): string | null {
  return TOPICS.find(([, re]) => re.test(t))?.[0] ?? null;
}

export const newsMatcher: IntentMatcher = (t) => {
  // "stop reading", "stop the news", "that is enough news"
  if (/\b(stop|enough|quiet)\b/.test(t) && (/\breading\b/.test(t) || NEWS.test(t))) {
    return { name: 'READ_NEWS', slots: { action: 'stop' }, confidence: 0.9 };
  }
  if (/\b(next|skip|another)\b/.test(t) && ITEM.test(t)) {
    return { name: 'READ_NEWS', slots: { action: 'next' }, confidence: 0.9 };
  }
  if (/\b(previous|last|go back|back)\b/.test(t) && ITEM.test(t)) {
    return { name: 'READ_NEWS', slots: { action: 'previous' }, confidence: 0.9 };
  }

  const slots: Record<string, string> = { action: 'read' };
  const about = topic(t);
  if (about) slots['topic'] = about;

  if (NEWS.test(t)) {
    // "news" on its own, or with a reading verb, is clear; inside a longer phrase less so.
    const confidence = READ.test(t) || /^(the )?news\b/.test(t) || about ? 0.9 : 0.7;
    return { name: 'READ_NEWS', slots, confidence };
  }
  if (/\b(what is|what has been) (happening|going on)\b/.test(t)) {
    return { name: 'READ_NEWS', slots, confidence: 0.6 };
  }
  return null;
};
