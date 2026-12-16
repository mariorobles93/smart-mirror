import type { IntentMatcher } from './matcher';

/*
 * HOME_CONTROL (V-03c). Works on normalised text (see normalize.ts). Slots:
 *   action      on | off | toggle | brightness | scene | lock | unlock
 *   device      what was named, room first: "living room lights", "bedroom lamp", "front door"
 *   room        canonical room ("lounge" -> "living room")
 *   domain      light | switch | climate | lock (from the device word)
 *   brightness  0..100 as a string; or step up | down when no number is said ("dim the lights")
 *   scene       scene name ("movie", "good night")
 *   needs       "device" when the phrase only says "it" / "them": ask which device
 *   confirm     "required" for lock and unlock: always confirm before acting
 */

/** Room aliases to canonical names. Longest phrases first so "living room" beats "room". */
const ROOMS: readonly [string, RegExp][] = [
  ['living room', /\b(living rooms?|lounge|sitting room|front room|family room|tv room)\b/],
  ['dining room', /\b(dining rooms?|dining area)\b/],
  ['bedroom', /\b(master bedroom|main bedroom|bedrooms?|bed room)\b/],
  ['kids room', /\b(kids rooms?|kids bedroom|nursery|children's room|childrens room)\b/],
  ['guest room', /\b(guest rooms?|spare room|guest bedroom)\b/],
  ['bathroom', /\b(bathrooms?|bath room|toilet|loo|washroom|restroom)\b/],
  ['kitchen', /\b(kitchens?)\b/],
  ['hallway', /\b(hallways?|hall|corridor|landing|entrance|entryway)\b/],
  ['office', /\b(office|study)\b/],
  ['garage', /\b(garage)\b/],
  ['garden', /\b(garden|backyard|yard|patio|porch)\b/],
];

/** Device words and their domain. The spoken word is kept for the `device` slot. */
const DEVICES: readonly [string, RegExp][] = [
  ['lock', /\b((front|back|side|garage) )?(doors?|locks?)\b/],
  ['light', /\b(lights?|lamps?|bulbs?|ceiling light|lighting|led strip)\b/],
  ['climate', /\b(heating|heater|thermostat|air conditioning|ac|aircon)\b/],
  ['switch', /\b(fan|tv|television|plug|kettle|coffee machine|socket)\b/],
];

const PRONOUN = /\b(it|them|that|this one|those)\b/;
const ON = /\b(turn|switch|put|flick) (on)\b|\b(on)$|\b(lights? on)\b/;
const OFF = /\b(turn|switch|put|flick|shut) (off)\b|\b(off)$|\b(kill|cut)\b/;
const VERB = /\b(turn|switch|put|flick|shut|kill|cut|toggle|dim|brighten|set|make)\b/;

function percent(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function brightness(t: string): string | null {
  const n = /\b(\d{1,3}) ?(percent)?\b/.exec(t);
  if (n) return String(percent(Number(n[1])));
  if (/\b(half|halfway)\b/.test(t)) return '50';
  if (/\b(full|max|maximum|all the way up)\b/.test(t)) return '100';
  return null;
}

/** "living room lights": room first, then the device word as spoken. */
function device(t: string): { device?: string; room?: string; domain?: string } {
  const room = ROOMS.find(([, re]) => re.test(t))?.[0];
  const found = DEVICES.map(([domain, re]) => ({ domain, m: re.exec(t) })).find((d) => d.m);
  const thing = found?.m?.[0];
  const name = [room, thing].filter(Boolean).join(' ');
  return {
    ...(name ? { device: name } : {}),
    ...(room ? { room } : {}),
    ...(found ? { domain: found.domain } : {}),
  };
}

export const homeMatcher: IntentMatcher = (t) => {
  const target = device(t);
  const named = target.device !== undefined;
  const result = (slots: Record<string, string>, confidence: number) => ({
    name: 'HOME_CONTROL' as const,
    slots,
    confidence,
  });

  // Locks first: these are always confirmed, so the confidence stays under the act-at-once bar.
  if (/\bunlock\b/.test(t) && (named || PRONOUN.test(t))) {
    const slots: Record<string, string> = { action: 'unlock', ...target, confirm: 'required' };
    if (!named) slots['needs'] = 'device';
    return result(slots, 0.7);
  }
  if (/\block\b/.test(t) && (target.domain === 'lock' || PRONOUN.test(t) || named)) {
    const slots: Record<string, string> = { action: 'lock', ...target, confirm: 'required' };
    if (!named) slots['needs'] = 'device';
    return result(slots, 0.7);
  }

  // Scenes: "movie mode", "activate the relax scene", "good night scene".
  const scene = /\b([a-z]+(?: [a-z]+)?) (scene|mode)\b/.exec(
    t
      .replace(/\b(activate|start|set|turn on|switch to|put on|the|my|our)\b/g, ' ')
      .replace(/\s+/g, ' '),
  );
  if (scene) return result({ action: 'scene', scene: scene[1].trim() }, 0.9);

  const hasVerb = VERB.test(t);
  if (!hasVerb && !/\b(on|off)$/.test(t) && !/\b(brighter|darker|dimmer)\b/.test(t)) return null;
  if (!named && !PRONOUN.test(t)) return null;
  const who = named ? target : { needs: 'device' };
  const sure = named ? 0.9 : 0.6;

  if (
    /\b(dim|brighten|brighter|darker|dimmer)\b/.test(t) ||
    /\bbrightness\b/.test(t) ||
    /\bset\b.*\b\d{1,3} ?percent\b/.test(t)
  ) {
    const level = brightness(t);
    const step = /\b(brighten|brighter)\b/.test(t) ? 'up' : 'down';
    return result({ action: 'brightness', ...who, brightness: level ?? step }, sure);
  }
  if (/\btoggle\b/.test(t)) return result({ action: 'toggle', ...who }, sure);
  if (OFF.test(t)) return result({ action: 'off', ...who }, sure);
  if (ON.test(t)) return result({ action: 'on', ...who }, sure);
  return null;
};
