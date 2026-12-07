// contracts/remote.ts
export type CommandName =
  | 'news.read' | 'news.next' | 'news.previous' | 'news.stop' | 'news.feedback' | 'briefing.toggle' | 'weather.show'
  | 'media.play' | 'media.pause' | 'media.next' | 'media.previous' | 'media.seek' | 'media.volume' | 'media.enqueue'
  | 'queue.remove' | 'queue.clear'
  | 'home.toggle' | 'home.set' | 'home.scene' | 'home.lock' | 'home.unlock.request' | 'home.unlock.confirm'
  | 'voice.mute' | 'voice.unmute';
export interface CommandResult { ok: boolean; message?: string; spoken?: string }
export interface RemoteMessage { v: 1; id: string; type: 'command' | 'state' | 'event' | 'ack' | 'error'; name: string; args?: Record<string, unknown>; ts: string }
