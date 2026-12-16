import type { IntentMatcher } from './matcher';

/*
 * MEDIA_CONTROL (V-03b). Works on normalised text (see normalize.ts). Slots:
 *   action   play | pause | stop | next | previous | volume
 *   target   podcast | music | video (only when the phrase says which)
 *   show     podcast show name as spoken ("play the daily" -> "the daily"), see show-match.ts
 *   query    anything else to play ("play some jazz" -> "jazz")
 *   level    volume 0..1 as a decimal string ("volume 40" -> "0.4")
 *   delta    volume step, "0.1" or "-0.1"
 *   context  "active" when the phrase names no domain ("stop", "next"): the command goes to
 *            whatever is active, news reading or media (see intent-commands.ts)
 */

export const VOLUME_STEP = 0.1;

const PODCAST = /\b(podcasts?|episodes?|show)\b/;
const VIDEO = /\b(videos?|youtube|clip)\b/;
const MUSIC = /\b(music|songs?|tracks?|playlist|album|radio|tunes)\b/;
const NEWS_WORDS = /\b(news|headlines?|story|article|reading)\b/;

const PLAY =
  /^(play|put on|start|listen to|i want to (hear|listen to|watch)|watch|resume|continue|unpause|keep playing)\b/;
const PAUSE = /\b(pause|hold on|wait)\b/;
const STOP = /^(stop|stop it|stop that|stop playing|enough|be quiet|quiet|silence|shut up)\b/;
const NEXT = /\b(next|skip)\b/;
const PREVIOUS = /\b(previous|go back|back|last (song|track|episode|one))\b/;
const UP = /\b(louder|turn it up|turn up|volume up|raise the volume|increase the volume)\b/;
const DOWN =
  /\b(quieter|softer|turn it down|turn down|volume down|lower the volume|decrease the volume)\b/;

/** Words that point at another intent: a media reading is then unlikely. */
const OTHER_DOMAIN =
  /\b(weather|forecast|lights?|lamps?|thermostat|heating|door|lock|unlock|temperature|scene|mode|fan|heater|plug|turn (it|them) (on|off))\b/;

function target(t: string): string | null {
  if (PODCAST.test(t)) return 'podcast';
  if (VIDEO.test(t)) return 'video';
  if (MUSIC.test(t)) return 'music';
  return null;
}

/** What follows the play verb, with possessives and "latest episode of" style filler removed. */
function what(t: string): string {
  return t
    .replace(PLAY, '')
    .replace(/\b(the )?(latest|newest|new|last|most recent) (episode|one)( of)?\b/g, ' ')
    .replace(/\b(an |the )?episode of\b/g, ' ')
    .replace(/\b(some|a little|a bit of|my|me|on youtube|on spotify)\b/g, ' ')
    .replace(/\b(podcasts?|music|videos?|songs?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(a|an) /, '')
    .replace(/^(a|an|the)$/, '');
}

function volume(t: string): Record<string, string> | null {
  const n = /\bvolume (?:to |at )?(\d{1,3})(?: percent)?\b|\b(\d{1,3}) percent\b/.exec(t);
  if (n) {
    const value = Number(n[1] ?? n[2]);
    // "volume 7" reads as 7 out of 10, "volume 40" as a percentage.
    const level = Math.min(1, value > 10 ? value / 100 : value / 10);
    return { level: String(level) };
  }
  if (UP.test(t)) return { delta: String(VOLUME_STEP) };
  if (DOWN.test(t)) return { delta: String(-VOLUME_STEP) };
  if (/\bmax(imum)? volume\b|\bfull volume\b/.test(t)) return { level: '1' };
  return null;
}

export const mediaMatcher: IntentMatcher = (t) => {
  if (OTHER_DOMAIN.test(t)) return null;
  const kind = target(t);
  const named = kind !== null;
  const withTarget = (slots: Record<string, string>) =>
    named ? { ...slots, target: kind } : slots;
  const result = (slots: Record<string, string>, confidence: number) => ({
    name: 'MEDIA_CONTROL' as const,
    slots,
    confidence,
  });

  const vol = /\b(volume|louder|quieter|softer|turn it (up|down)|turn (up|down))\b/.test(t)
    ? volume(t)
    : null;
  if (vol) return result({ action: 'volume', ...vol }, 0.9);

  if (STOP.test(t)) {
    if (NEWS_WORDS.test(t)) return null; // "stop reading the news" is READ_NEWS
    return result(
      named ? withTarget({ action: 'stop' }) : { action: 'stop', context: 'active' },
      0.85,
    );
  }
  if (PAUSE.test(t) && !NEWS_WORDS.test(t)) {
    return result(
      named ? withTarget({ action: 'pause' }) : { action: 'pause', context: 'active' },
      0.85,
    );
  }
  // Before play: "play the next song" skips; after play: "play the last episode of x" plays.
  if (NEXT.test(t) && !NEWS_WORDS.test(t)) {
    return result(
      named ? withTarget({ action: 'next' }) : { action: 'next', context: 'active' },
      0.85,
    );
  }
  if (PLAY.test(t)) {
    if (NEWS_WORDS.test(t)) return null; // "play the news" is READ_NEWS
    const rest = what(t);
    const slots = withTarget({ action: 'play' });
    if (rest) {
      if (kind === 'podcast' || (kind === null && /\bepisode\b/.test(t))) slots['show'] = rest;
      else slots['query'] = rest;
    }
    return result(slots, rest || named ? 0.9 : 0.85);
  }
  if (PREVIOUS.test(t) && !NEWS_WORDS.test(t)) {
    return result(
      named ? withTarget({ action: 'previous' }) : { action: 'previous', context: 'active' },
      0.85,
    );
  }
  return null;
};
