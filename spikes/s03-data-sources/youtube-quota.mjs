#!/usr/bin/env node
// S-03 AC3: print the YouTube quota scenario table used in decision 0004.
//   node spikes/s03-data-sources/youtube-quota.mjs
import {
  minRefreshMin,
  scenarios,
  searchUnits,
  uploadsPlaylistUnits,
} from './lib/youtube-quota.mjs';

console.log('| Channels | Refresh | Uploads playlist units (%) | Search units (%) |');
console.log('| --- | --- | --- | --- |');
for (const r of scenarios()) {
  const up = `${r.uploadsUnits} (${r.uploadsShare}%)${r.uploadsOk ? '' : ' over'}`;
  const se = `${r.searchUnits} (${r.searchShare}%)${r.searchOk ? '' : ' over'}`;
  console.log(`| ${r.channels} | ${r.refreshMin} min | ${up} | ${se} |`);
}
for (const channels of [10, 20, 50]) {
  const plan = { channels, onDemandSearchesPerDay: 10 };
  const up = minRefreshMin(uploadsPlaylistUnits, plan);
  const se = minRefreshMin(searchUnits, plan) ?? 'never';
  console.log(`${channels} channels: shortest refresh under 50%: uploads ${up} min, search ${se}`);
}
