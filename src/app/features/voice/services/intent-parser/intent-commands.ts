import type { VoiceIntent } from '@contracts/models';
import type { CommandName } from '@contracts/remote';

/** What is making sound right now, so a bare "stop" or "next" goes to the right place. */
export type ActiveContent = 'news' | 'media' | null;

export interface IntentCommand {
  cmd: CommandName;
  args: Record<string, unknown>;
}

const NEWS_COMMANDS: Readonly<Record<string, CommandName>> = {
  read: 'news.read',
  next: 'news.next',
  previous: 'news.previous',
  stop: 'news.stop',
};

/** Bare words said while the news is being read. CT-4 has no news pause, so pause stops it. */
const NEWS_WHILE_ACTIVE: Readonly<Record<string, CommandName>> = {
  stop: 'news.stop',
  pause: 'news.stop',
  next: 'news.next',
  previous: 'news.previous',
};

/** CT-4 has no media stop; stopping pauses (the queue and position are kept). */
const MEDIA_COMMANDS: Readonly<Record<string, CommandName>> = {
  play: 'media.play',
  pause: 'media.pause',
  stop: 'media.pause',
  next: 'media.next',
  previous: 'media.previous',
  volume: 'media.volume',
};

function withoutKeys(slots: Record<string, string>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(slots).filter(([k]) => !keys.includes(k)));
}

/**
 * The CT-4 command for a news or media intent (V-03b), or null for any other intent or an
 * unknown action. A phrase with `context: 'active'` ("stop", "skip") goes to the news reader
 * when it is the active content, else to the player.
 */
export function intentToCommand(intent: VoiceIntent, active: ActiveContent): IntentCommand | null {
  const { action = '' } = intent.slots;
  if (intent.name === 'READ_NEWS') {
    const cmd = NEWS_COMMANDS[action];
    return cmd ? { cmd, args: withoutKeys(intent.slots, ['action']) } : null;
  }
  if (intent.name !== 'MEDIA_CONTROL') return null;
  if (intent.slots['context'] === 'active' && active === 'news' && NEWS_WHILE_ACTIVE[action]) {
    return { cmd: NEWS_WHILE_ACTIVE[action], args: {} };
  }
  const cmd = MEDIA_COMMANDS[action];
  return cmd ? { cmd, args: withoutKeys(intent.slots, ['action', 'context']) } : null;
}
