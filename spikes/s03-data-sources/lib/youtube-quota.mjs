// S-03 AC3: YouTube Data API v3 quota maths for /api/videos (C-08a). Pure; unit-tested.
// Unit costs from the YouTube Data API quota table (list calls 1 unit, search.list 100 units).

export const DAILY_QUOTA = 10000;
export const BUDGET_SHARE = 0.5; // AC3: stay below 50%
export const COST = { channelsList: 1, playlistItemsList: 1, videosList: 1, searchList: 100 };
const IDS_PER_CALL = 50; // channels.list / videos.list accept up to 50 ids

/**
 * @typedef {object} Plan
 * @property {number} channels followed channels (UserProfile.youtubeChannels)
 * @property {number} refreshMin minutes between refreshes, all channels per refresh
 * @property {number} [activeHours] hours per day the mirror refreshes (default 24)
 * @property {number} [newVideosPerChannelPerRefresh] ids sent to videos.list for durations (default 5, worst case for a cold cache)
 * @property {number} [onDemandSearchesPerDay] user-triggered searches (voice "play … on YouTube"), default 0
 */

export function refreshesPerDay({ refreshMin, activeHours = 24 }) {
  if (!(refreshMin > 0)) throw new RangeError('refreshMin must be > 0');
  return Math.floor((activeHours * 60) / refreshMin);
}

/**
 * Uploads-playlist strategy: resolve each channel's uploads playlist once a day (channels.list,
 * 50 per call), then one playlistItems.list per channel per refresh, then videos.list for
 * durations of new ids (50 per call).
 * @param {Plan} plan
 */
export function uploadsPlaylistUnits(plan) {
  const n = refreshesPerDay(plan);
  const fresh = plan.newVideosPerChannelPerRefresh ?? 5;
  const resolve = Math.ceil(plan.channels / IDS_PER_CALL) * COST.channelsList;
  const perRefresh =
    plan.channels * COST.playlistItemsList +
    Math.ceil((plan.channels * fresh) / IDS_PER_CALL) * COST.videosList;
  return resolve + n * perRefresh + (plan.onDemandSearchesPerDay ?? 0) * COST.searchList;
}

/**
 * Search strategy: one search.list (channelId, order=date) per channel per refresh, plus
 * videos.list for durations.
 * @param {Plan} plan
 */
export function searchUnits(plan) {
  const n = refreshesPerDay(plan);
  const fresh = plan.newVideosPerChannelPerRefresh ?? 5;
  const perRefresh =
    plan.channels * COST.searchList +
    Math.ceil((plan.channels * fresh) / IDS_PER_CALL) * COST.videosList;
  return n * perRefresh + (plan.onDemandSearchesPerDay ?? 0) * COST.searchList;
}

export function share(units, quota = DAILY_QUOTA) {
  return Math.round((units / quota) * 10000) / 100;
}

export function withinBudget(units, quota = DAILY_QUOTA, budget = BUDGET_SHARE) {
  return units < quota * budget;
}

/**
 * Shortest refresh interval (whole minutes) that keeps a strategy under budget, or undefined
 * if even one refresh a day is over.
 * @param {(p: Plan) => number} strategy
 * @param {Omit<Plan, 'refreshMin'>} plan
 */
export function minRefreshMin(strategy, plan, quota = DAILY_QUOTA, budget = BUDGET_SHARE) {
  const maxMin = (plan.activeHours ?? 24) * 60;
  for (let m = 1; m <= maxMin; m++) {
    if (withinBudget(strategy({ ...plan, refreshMin: m }), quota, budget)) return m;
  }
  return undefined;
}

/** Scenario table for the decision record. */
export function scenarios(
  channelCounts = [10, 20, 50],
  refreshMins = [15, 30, 60],
  extra = { onDemandSearchesPerDay: 10 },
) {
  const rows = [];
  for (const channels of channelCounts) {
    for (const refreshMin of refreshMins) {
      const plan = { channels, refreshMin, ...extra };
      const up = uploadsPlaylistUnits(plan);
      const se = searchUnits(plan);
      rows.push({
        channels,
        refreshMin,
        uploadsUnits: up,
        uploadsShare: share(up),
        uploadsOk: withinBudget(up),
        searchUnits: se,
        searchShare: share(se),
        searchOk: withinBudget(se),
      });
    }
  }
  return rows;
}
