/**
 * V-03a AC3: 25 ways people ask about the weather, with the intent and slots they should give.
 * Slots are compared exactly. Add new phrasings here when the mirror mishears in real use.
 */
export const WEATHER_PHRASES: readonly { text: string; slots: Record<string, string> }[] = [
  { text: "What's the weather tomorrow", slots: { day: 'tomorrow' } },
  { text: 'what is the weather like today', slots: { day: 'today' } },
  { text: 'Weather', slots: {} },
  { text: "Hey mirror, what's the forecast for the weekend?", slots: { day: 'weekend' } },
  { text: 'Uh, could you tell me the weather in Paris', slots: { location: 'Paris' } },
  { text: 'Will it rain tomorrow?', slots: { day: 'tomorrow', aspect: 'rain' } },
  { text: 'Do I need an umbrella today', slots: { day: 'today', aspect: 'rain' } },
  { text: 'Is it going to snow on Saturday', slots: { day: 'saturday', aspect: 'snow' } },
  { text: 'How cold is it outside right now', slots: { time: 'now', aspect: 'temperature' } },
  { text: "What's the temperature", slots: { aspect: 'temperature' } },
  {
    text: 'Should I wear a jacket this evening',
    slots: { day: 'today', time: 'evening', aspect: 'temperature' },
  },
  { text: 'Weather forecast for next week please', slots: { day: 'week' } },
  { text: 'Is it windy out there', slots: { aspect: 'wind' } },
  {
    text: "What's the weather going to be like tomorrow morning",
    slots: { day: 'tomorrow', time: 'morning' },
  },
  { text: 'Any rain this afternoon?', slots: { day: 'today', time: 'afternoon', aspect: 'rain' } },
  { text: 'Will it be sunny on Friday', slots: { day: 'friday', aspect: 'sky' } },
  { text: "What's the weather tonight", slots: { day: 'today', time: 'night' } },
  { text: 'Um, how hot will it get today', slots: { day: 'today', aspect: 'temperature' } },
  { text: 'forecast for the day after tomorrow', slots: { day: 'day-after-tomorrow' } },
  {
    text: 'Can you tell me if there will be thunderstorms tonight',
    slots: { day: 'today', time: 'night', aspect: 'storm' },
  },
  {
    text: "What's the weather in New York tomorrow",
    slots: { day: 'tomorrow', location: 'New York' },
  },
  { text: 'Is it raining', slots: { aspect: 'rain' } },
  { text: 'How warm is it going to be at 3 pm', slots: { time: '15:00', aspect: 'temperature' } },
  { text: 'Tell me the weather for Monday', slots: { day: 'monday' } },
  { text: 'Mirror, what will the weather be like this weekend', slots: { day: 'weekend' } },
];

/** Phrases that are not about the weather (or not understood) and must give UNKNOWN. */
export const UNKNOWN_PHRASES: readonly string[] = [
  'banana telephone',
  'what time is it',
  'tell me a joke',
  'uh um',
  '',
  'play rain sounds',
  'turn off the hot water',
  'who won the football',
];
