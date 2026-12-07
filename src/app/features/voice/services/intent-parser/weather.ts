import type { IntentMatcher } from './matcher';

/*
 * GET_WEATHER (V-03a). Works on normalised text (see normalize.ts). Slots:
 *   day      today | tomorrow | day-after-tomorrow | monday..sunday | weekend | week
 *   time     now | morning | afternoon | evening | night | HH:MM (24 h)
 *   aspect   rain | snow | wind | storm | sky | temperature
 *   location free text after "in" / "for", title case ("in new york" -> "New York")
 */

const CORE = /\b(weather|forecast|forecasts)\b/;

const ASPECTS: readonly [string, RegExp][] = [
  ['rain', /\b(rain|raining|rainy|rainfall|showers?|drizzle|drizzling|wet|umbrella|brolly)\b/],
  ['snow', /\b(snow|snowing|snowy|sleet|hail|icy)\b/],
  ['storm', /\b(storm|storms|stormy|thunder|thunderstorms?|lightning)\b/],
  ['wind', /\b(wind|windy|breezy|breeze|gusts?|gusty)\b/],
  ['sky', /\b(sun|sunny|sunshine|cloudy|clouds|overcast|clear sky|fog|foggy)\b/],
  [
    'temperature',
    /\b(temperature|temp|degrees|hot|cold|warm|chilly|freezing|cool|jacket|coat|sweater|jumper|scarf|gloves|shorts)\b/,
  ],
];

/** "what is it like outside", "is it nice out": weather, but say so before acting. */
const VAGUE = /\b(outside|out there|nice out|nice day|lovely day|it out)\b/;

const QUESTION =
  /^(what|which|will|would|is|are|does|do|did|how|should|shall|any|when|need|going|was)\b|\b(do i need|should i|will it|is it going|is there|are there|going to)\b/;

/** Other domains: words that make a weather reading of the phrase unlikely (V-03b intents). */
const OTHER_DOMAIN =
  /\b(play|song|songs|music|playlist|podcast|episode|video|news|headlines?|lights?|lamp|turn on|turn off|switch|volume|pause|skip|sounds|alarm|timer)\b/;

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

function day(t: string): string | null {
  if (/\bday after tomorrow\b/.test(t)) return 'day-after-tomorrow';
  if (/\b(tomorrow|tmrw|tomorrows)\b/.test(t)) return 'tomorrow';
  const weekday = WEEKDAYS.find((d) => new RegExp(`\\b${d}s?\\b`).test(t));
  if (weekday) return weekday;
  if (/\bweekend\b/.test(t)) return 'weekend';
  if (
    /\b((this|next|coming) week|week ahead|next (few|couple of) days|rest of the week)\b/.test(t)
  ) {
    return 'week';
  }
  if (/\b(today|todays|tonight|this (morning|afternoon|evening))\b/.test(t)) return 'today';
  return null;
}

function time(t: string): string | null {
  if (/\b(right now|now|currently|at the moment|at this moment)\b/.test(t)) return 'now';
  if (/\bnoon|midday\b/.test(t)) return '12:00';
  if (/\bmidnight\b/.test(t)) return '00:00';
  const clock = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|o'?clock)?\b/.exec(t);
  if (clock && (clock[2] || clock[3] || /\bat \d/.test(t))) {
    let hour = Number(clock[1]);
    const minutes = clock[2] ?? '00';
    if (clock[3] === 'pm' && hour < 12) hour += 12;
    if (clock[3] === 'am' && hour === 12) hour = 0;
    if (hour <= 23 && Number(minutes) <= 59) {
      return `${String(hour).padStart(2, '0')}:${minutes}`;
    }
  }
  if (/\bmorning\b/.test(t)) return 'morning';
  if (/\bafternoon\b/.test(t)) return 'afternoon';
  if (/\bevening\b/.test(t)) return 'evening';
  if (/\b(tonight|night|overnight)\b/.test(t)) return 'night';
  return null;
}

/** Words that end a place name ("in paris tomorrow morning" -> "paris"). */
const PLACE_STOP = new Set([
  'today',
  'tonight',
  'tomorrow',
  'this',
  'next',
  'on',
  'at',
  'right',
  'now',
  'later',
  'the',
  'over',
  'for',
  'in',
  'morning',
  'afternoon',
  'evening',
  'weekend',
  'week',
  'please',
  ...WEEKDAYS,
]);
/** "in the morning", "in an hour", "in a bit": not places. */
const NOT_PLACE_START = new Set(['the', 'a', 'an', 'this', 'next', 'my', 'here', 'few', 'two']);

function location(t: string): string | null {
  const words = t.split(' ');
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i] !== 'in' && words[i] !== 'for') continue;
    const first = words[i + 1];
    if (NOT_PLACE_START.has(first) || PLACE_STOP.has(first) || /\d/.test(first)) continue;
    const place: string[] = [];
    for (const w of words.slice(i + 1)) {
      if (PLACE_STOP.has(w) || /\d/.test(w)) break;
      place.push(w);
    }
    if (place.length > 0 && place.length <= 3) {
      return place.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    }
  }
  return null;
}

export const weatherMatcher: IntentMatcher = (t) => {
  const core = CORE.test(t);
  const aspect = ASPECTS.find(([, pattern]) => pattern.test(t))?.[0] ?? null;
  const vague = VAGUE.test(t);
  if (!core && !aspect && !vague) return null;

  const slots: Record<string, string> = {};
  const d = day(t);
  const tm = time(t);
  const place = location(t);
  if (d) slots['day'] = d;
  if (tm) slots['time'] = tm;
  if (aspect) slots['aspect'] = aspect;
  if (place) slots['location'] = place;
  // "tonight" says both the day and the time.
  if (tm === 'night' && /\btonight\b/.test(t) && !d) slots['day'] = 'today';

  const question = QUESTION.test(t);
  const when = d !== null || tm !== null;
  let confidence: number;
  if (core) confidence = 0.9 + (when ? 0.05 : 0);
  else if (aspect) confidence = 0.6 + (question ? 0.2 : 0) + (when ? 0.1 : 0);
  else confidence = 0.5 + (question ? 0.1 : 0) + (when ? 0.05 : 0);
  if (!core && OTHER_DOMAIN.test(t)) confidence -= 0.3;

  return { name: 'GET_WEATHER', slots, confidence: Math.round(confidence * 100) / 100 };
};
