import { normalize } from './normalize';

/** A spoken show name scores at least this against a known title to count as that show. */
export const SHOW_MATCH_MIN = 0.75;
/** Two titles scoring within this of each other are too close to pick between. */
export const SHOW_MATCH_MARGIN = 0.05;

export interface ShowMatch {
  /** The known title, or null when nothing is close enough or it is ambiguous. */
  title: string | null;
  score: number;
  /** When ambiguous, the titles to ask about ("Did you mean A or B?"). */
  candidates: string[];
}

const plain = (s: string) =>
  normalize(s)
    .replace(/^the /, '')
    .replace(/\b(podcast|show)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** 1 for the same name, falling towards 0 as more letters differ. */
export function similarity(a: string, b: string): number {
  const x = plain(a);
  const y = plain(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

/**
 * Picks the known show a spoken name means. Speech recognition mishears names ("the dealy" for
 * "The Daily"), so this is a fuzzy match on letters; when two shows sound alike it returns no
 * title and both candidates, so the voice flow can ask.
 */
export function matchShowName(spoken: string, known: readonly string[]): ShowMatch {
  const scored = known
    .map((title) => ({ title, score: similarity(spoken, title) }))
    .filter((s) => s.score >= SHOW_MATCH_MIN)
    .sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (!best) return { title: null, score: 0, candidates: [] };
  if (second && best.score < 1 && best.score - second.score < SHOW_MATCH_MARGIN) {
    return {
      title: null,
      score: best.score,
      candidates: scored
        .filter((s) => best.score - s.score < SHOW_MATCH_MARGIN)
        .map((s) => s.title),
    };
  }
  return { title: best.title, score: best.score, candidates: [best.title] };
}
