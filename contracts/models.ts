// contracts/models.ts (all dates are ISO 8601 strings in transit)
export interface WeatherCondition { id: number; main: string; description: string; iconCode: string }
export interface CurrentWeather { temp: number; feelsLike: number; humidity: number; windSpeed: number; sunrise: string; sunset: string; condition: WeatherCondition }
export interface HourlyForecast { time: string; temp: number; precipChance: number; condition: WeatherCondition }
export interface DailyForecast { date: string; tempHigh: number; tempLow: number; precipChance: number; condition: WeatherCondition }
export interface WeatherAlert { event: string; severity: string; endsAt: string }
export interface WeatherData { location: { name: string; lat: number; lon: number }; timezone: string; current: CurrentWeather; hourly: HourlyForecast[]; daily: DailyForecast[]; alerts?: WeatherAlert[] }
export interface NewsArticle { id: string; title: string; source: string; publishedAt: string; link: string; summary?: string; topic?: string }
export interface AppSettings { units: 'metric' | 'imperial'; clockFormat: '12h' | '24h'; location: { name: string; lat: number; lon: number }; newsCountry: string; newsLanguage: string; newsCategories: string[]; refreshIntervals: { weatherMin: number; newsMin: number }; dim: { startTime: string; endTime: string; level: number }; home?: { visibleEntityIds: string[]; favouriteIds: string[]; rooms: Record<string, string> } }
export interface UserProfile { topics: string[]; keywords: string[]; blockedSources: string[]; topicWeights: Record<string, number>; podcastShows: string[]; youtubeChannels: string[]; ttsSettings: { voice: string; rate: number; autoBriefing: boolean; briefingTime: string; briefingDays: number[] } }
export interface PodcastShow { id: string; title: string; publisher: string; artworkUrl: string; feedUrl: string }
export interface PodcastEpisode { id: string; showId: string; showTitle: string; title: string; audioUrl: string; durationSec: number; publishedAt: string; artworkUrl: string; isNew?: boolean }
export interface VideoItem { id: string; title: string; channel: string; thumbnailUrl: string; durationSec: number }
export type MediaType = 'music' | 'podcast' | 'video';
export interface MediaTrack { id: string; type: MediaType; provider: 'audio' | 'youtube' | 'spotify'; title: string; artist?: string; artworkUrl?: string; uri: string; durationSec?: number }
export interface SmartDevice { entityId: string; name: string; room?: string; domain: 'light' | 'switch' | 'climate' | 'lock' | 'sensor' | 'camera'; state: string; attributes: Record<string, unknown>; available: boolean }
export interface Scene { id: string; name: string; icon: string }
export type IntentName = 'GET_WEATHER' | 'READ_NEWS' | 'MEDIA_CONTROL' | 'HOME_CONTROL' | 'UNKNOWN';
export interface VoiceIntent { name: IntentName; slots: Record<string, string>; confidence: number }
export interface ApiResult<T> { data: T; fetchedAt: string; stale: boolean }
export interface ApiError { code: 'UPSTREAM' | 'RATE_LIMIT' | 'BAD_REQUEST' | 'AUTH' | 'NOT_FOUND'; message: string }
