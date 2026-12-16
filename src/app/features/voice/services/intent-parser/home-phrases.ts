/**
 * V-03c AC3: 25 ways people control the home, with the slots that must be present (others may
 * be there too). All are HOME_CONTROL. Add new phrasings here when the mirror mishears in use.
 */
export const HOME_PHRASES: readonly { text: string; slots: Record<string, string> }[] = [
  {
    text: 'Turn off the living room lights',
    slots: { action: 'off', device: 'living room lights', room: 'living room' },
  },
  {
    text: 'Dim the bedroom lamp to 30 percent',
    slots: { action: 'brightness', device: 'bedroom lamp', brightness: '30' },
  },
  { text: 'Turn on the kitchen light', slots: { action: 'on', device: 'kitchen light' } },
  { text: 'Switch the lounge lamps on', slots: { action: 'on', device: 'living room lamps' } },
  { text: 'Lights off', slots: { action: 'off', device: 'lights', domain: 'light' } },
  { text: 'Hey mirror, kill the lights', slots: { action: 'off', device: 'lights' } },
  {
    text: 'Could you switch off the hallway lights please',
    slots: { action: 'off', device: 'hallway lights' },
  },
  { text: 'Turn the bathroom light off', slots: { action: 'off', device: 'bathroom light' } },
  {
    text: 'Set the office lights to 75%',
    slots: { action: 'brightness', device: 'office lights', brightness: '75' },
  },
  {
    text: 'Brighten the kitchen lights',
    slots: { action: 'brightness', device: 'kitchen lights', brightness: 'up' },
  },
  {
    text: 'Dim the lights in the dining room',
    slots: { action: 'brightness', device: 'dining room lights', brightness: 'down' },
  },
  {
    text: 'Set the bedroom lights to half brightness',
    slots: { action: 'brightness', device: 'bedroom lights', brightness: '50' },
  },
  { text: 'Turn on the fan', slots: { action: 'on', device: 'fan', domain: 'switch' } },
  {
    text: 'Switch off the TV in the sitting room',
    slots: { action: 'off', device: 'living room tv' },
  },
  { text: 'Turn on the heating', slots: { action: 'on', device: 'heating', domain: 'climate' } },
  { text: 'Toggle the garage light', slots: { action: 'toggle', device: 'garage light' } },
  { text: 'Movie mode', slots: { action: 'scene', scene: 'movie' } },
  { text: 'Activate the good night scene', slots: { action: 'scene', scene: 'good night' } },
  { text: 'Turn on relax mode', slots: { action: 'scene', scene: 'relax' } },
  {
    text: 'Lock the front door',
    slots: { action: 'lock', device: 'front door', confirm: 'required' },
  },
  {
    text: 'Unlock the back door',
    slots: { action: 'unlock', device: 'back door', confirm: 'required' },
  },
  { text: 'Turn it off', slots: { action: 'off', needs: 'device' } },
  { text: 'Switch them on', slots: { action: 'on', needs: 'device' } },
  {
    text: 'Turn off the lights in the kids room',
    slots: { action: 'off', device: 'kids room lights' },
  },
  { text: 'Put the porch light on', slots: { action: 'on', device: 'garden light' } },
];
