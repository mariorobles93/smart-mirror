/** Contractions expanded before matching, so patterns only need the long form. */
const CONTRACTIONS: readonly [RegExp, string][] = [
  [/\bwhat's\b/g, 'what is'],
  [/\bhow's\b/g, 'how is'],
  [/\bit's\b/g, 'it is'],
  [/\bthat's\b/g, 'that is'],
  [/\bwhere's\b/g, 'where is'],
  [/\bisn't\b/g, 'is not'],
  [/\bwon't\b/g, 'will not'],
  [/\bcan't\b/g, 'cannot'],
  [/\bdon't\b/g, 'do not'],
  [/\bdoesn't\b/g, 'does not'],
  [/\bi'll\b/g, 'i will'],
  [/\bi'm\b/g, 'i am'],
  [/\bit'll\b/g, 'it will'],
  [/\bgonna\b/g, 'going to'],
  [/\bwanna\b/g, 'want to'],
];

/** Wake phrases, hesitations and politeness that carry no meaning. Longest first. */
const FILLERS: readonly string[] = [
  'hey mirror',
  'ok mirror',
  'okay mirror',
  'mirror mirror',
  'could you please',
  'can you please',
  'would you please',
  'could you',
  'can you',
  'would you',
  'will you',
  'i would like to know',
  'i want to know',
  'i wonder',
  'do you know',
  'tell me',
  'let me know',
  'please',
  'quickly',
  'just',
  'uh',
  'uhm',
  'um',
  'umm',
  'er',
  'erm',
  'hmm',
  'like',
  'so',
  'well',
  'hey',
  'okay',
  'ok',
  'mirror',
];

const FILLER_PATTERN = new RegExp(
  `\\b(?:${FILLERS.map((f) => f.replace(/ /g, '\\s+')).join('|')})\\b`,
  'g',
);

/**
 * Prepares a transcript for matching: lower case, straight apostrophes, contractions expanded,
 * punctuation and filler words removed, single spaces. Digits, `:` in times and `'` stay.
 */
export function normalize(text: string): string {
  let t = text.toLowerCase().replace(/[‘’ʼ]/g, "'");
  for (const [pattern, long] of CONTRACTIONS) t = t.replace(pattern, long);
  t = t
    .replace(/(\d)\.(\d)/g, '$1:$2') // "3.30 pm" as a time
    .replace(/[^a-z0-9:' ]+/g, ' ')
    .replace(FILLER_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
}
