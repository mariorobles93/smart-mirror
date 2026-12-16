import type { VoiceIntent } from '@contracts/models';

/**
 * One intent's recogniser. Gets normalised text (see normalize.ts) and returns its best reading
 * with a confidence from 0 to 1, or null when the phrase is clearly not about this intent.
 */
export type IntentMatcher = (normalized: string) => VoiceIntent | null;
