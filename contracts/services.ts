// contracts/services.ts
import type { Signal } from '@angular/core';
import type { Observable } from 'rxjs';
import type { WeatherCondition, CurrentWeather, HourlyForecast, DailyForecast, WeatherAlert, WeatherData, NewsArticle, AppSettings, UserProfile, PodcastShow, PodcastEpisode, VideoItem, MediaType, MediaTrack, SmartDevice, Scene, IntentName, VoiceIntent, ApiResult, ApiError } from './models';
import type { CommandName, CommandResult, RemoteMessage } from './remote';

export interface WeatherApi { weather: Signal<WeatherData | null>; loading: Signal<boolean>; error: Signal<ApiError | null>; stale: Signal<boolean>; lastUpdated: Signal<Date | null>; refresh(): void }
export interface IconMapper { getIcon(conditionId: number, isNight: boolean): string }
export interface NewsApi { articles: Signal<NewsArticle[]>; current: Signal<NewsArticle | null>; stale: Signal<boolean>; refresh(): void; next(): void; previous(): void }
export interface TtsApi { state: Signal<'idle' | 'speaking' | 'paused'>; currentArticleId: Signal<string | null>; speak(text: string): Promise<void>; readArticles(items: NewsArticle[]): void; pause(): void; resume(): void; skip(): void; stop(): void }
export interface SettingsApi { settings: Signal<AppSettings>; update(patch: Partial<AppSettings>): void }
export interface ProfileApi { profile: Signal<UserProfile>; update(patch: Partial<UserProfile>): void }
export interface RecommendationApi { score(a: NewsArticle, p: UserProfile): number; rank(list: NewsArticle[], p: UserProfile): NewsArticle[] }
export interface DimApi { level: Signal<number>; offset: Signal<{ x: number; y: number }> }

export type ProviderEvent =
  | { kind: 'progress'; seconds: number; duration: number }
  | { kind: 'state'; playing: boolean }
  | { kind: 'ended' }
  | { kind: 'error'; message: string };
export interface MediaProvider { readonly id: MediaTrack['provider']; load(track: MediaTrack): Promise<void>; play(): Promise<void>; pause(): void; seek(seconds: number): void; setVolume(v: number): void; setRate?(r: number): void; onEvent(cb: (e: ProviderEvent) => void): () => void }
export interface PlayerApi { current: Signal<MediaTrack | null>; queue: Signal<MediaTrack[]>; isPlaying: Signal<boolean>; progress: Signal<number>; volume: Signal<number>; registerProvider(p: MediaProvider): void; play(track?: MediaTrack): void; pause(): void; next(): void; previous(): void; seek(s: number): void; setVolume(v: number): void; setRate(r: number): void; enqueue(t: MediaTrack, opts?: { playNext?: boolean }): void; removeFromQueue(id: string): void; clearQueue(): void }
export interface DuckingApi { duck(reason: string): void; release(reason: string): void }

export interface SmartHomeApi { devices: Signal<SmartDevice[]>; scenes: Signal<Scene[]>; connected: Signal<boolean>; toggle(entityId: string): Promise<void>; setAttributes(entityId: string, attrs: Record<string, unknown>): Promise<void>; activateScene(id: string): Promise<void>; lock(entityId: string): Promise<void>; requestUnlock(entityId: string): Promise<{ confirmationId: string }>; confirmUnlock(confirmationId: string, pin: string): Promise<void> }

export interface WakeWordApi { onWake(cb: () => void): () => void; setSensitivity(v: number): void; pause(): void; resume(): void }
export interface SpeechToText { listen(opts?: { timeoutMs?: number }): Promise<string> }
export interface IntentParser { parse(text: string): VoiceIntent }
export interface VoiceApi { state: Signal<'idle' | 'listening' | 'processing' | 'speaking' | 'muted'>; transcript: Signal<string>; muted: Signal<boolean>; startListening(): void; stopListening(): void; setMuted(m: boolean): void }
export interface CommandRegistry { register(cmd: CommandName, handler: (args: Record<string, unknown>) => Promise<CommandResult>): void; dispatch(cmd: CommandName, args?: Record<string, unknown>): Promise<CommandResult> }
export interface RemoteChannelApi { connected: Signal<boolean>; messages$: Observable<RemoteMessage>; send(msg: RemoteMessage): void }
