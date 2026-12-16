import type { IntentName } from '@contracts/models';

/**
 * V-03b AC3: 25 ways people ask for news or media, with the intent and the slots that must be
 * present (other slots may be there too). Add new phrasings here when the mirror mishears in use.
 */
export const NEWS_MEDIA_PHRASES: readonly {
  text: string;
  name: IntentName;
  slots: Record<string, string>;
}[] = [
  { text: 'Read the news', name: 'READ_NEWS', slots: { action: 'read' } },
  { text: "What's in the news today?", name: 'READ_NEWS', slots: { action: 'read' } },
  { text: 'Hey mirror, give me the headlines', name: 'READ_NEWS', slots: { action: 'read' } },
  { text: 'Any sports news?', name: 'READ_NEWS', slots: { action: 'read', topic: 'sports' } },
  { text: 'Tech news please', name: 'READ_NEWS', slots: { action: 'read', topic: 'technology' } },
  { text: 'Next story', name: 'READ_NEWS', slots: { action: 'next' } },
  { text: 'Go back to the previous article', name: 'READ_NEWS', slots: { action: 'previous' } },
  { text: 'Stop reading', name: 'READ_NEWS', slots: { action: 'stop' } },
  { text: 'Play my podcast', name: 'MEDIA_CONTROL', slots: { action: 'play', target: 'podcast' } },
  {
    text: 'Play the latest episode of The Daily',
    name: 'MEDIA_CONTROL',
    slots: { action: 'play', target: 'podcast', show: 'the daily' },
  },
  {
    text: 'Put on some music',
    name: 'MEDIA_CONTROL',
    slots: { action: 'play', target: 'music' },
  },
  { text: 'Play some jazz', name: 'MEDIA_CONTROL', slots: { action: 'play', query: 'jazz' } },
  { text: 'Resume', name: 'MEDIA_CONTROL', slots: { action: 'play' } },
  { text: 'Pause', name: 'MEDIA_CONTROL', slots: { action: 'pause', context: 'active' } },
  { text: 'Pause the music', name: 'MEDIA_CONTROL', slots: { action: 'pause', target: 'music' } },
  { text: 'Stop', name: 'MEDIA_CONTROL', slots: { action: 'stop', context: 'active' } },
  { text: 'Skip', name: 'MEDIA_CONTROL', slots: { action: 'next', context: 'active' } },
  { text: 'Next song', name: 'MEDIA_CONTROL', slots: { action: 'next', target: 'music' } },
  {
    text: 'Skip this episode',
    name: 'MEDIA_CONTROL',
    slots: { action: 'next', target: 'podcast' },
  },
  {
    text: 'Go back to the last track',
    name: 'MEDIA_CONTROL',
    slots: { action: 'previous', target: 'music' },
  },
  { text: 'Turn it up', name: 'MEDIA_CONTROL', slots: { action: 'volume', delta: '0.1' } },
  {
    text: 'A bit quieter please',
    name: 'MEDIA_CONTROL',
    slots: { action: 'volume', delta: '-0.1' },
  },
  {
    text: 'Set the volume to 40 percent',
    name: 'MEDIA_CONTROL',
    slots: { action: 'volume', level: '0.4' },
  },
  {
    text: 'Play a video on YouTube',
    name: 'MEDIA_CONTROL',
    slots: { action: 'play', target: 'video' },
  },
  {
    text: 'Could you play the Hard Fork podcast',
    name: 'MEDIA_CONTROL',
    slots: { action: 'play', target: 'podcast', show: 'the hard fork' },
  },
];
