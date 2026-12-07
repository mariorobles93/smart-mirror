// Type-checks the JSON fixtures against the CT-1 models (`npm run tests:check`).
import type { ApiResult, AppSettings, NewsArticle, WeatherData } from '../../contracts/models';
import news from './news.json';
import settings from './settings.json';
import weather from './weather.json';

export const weatherFixture = weather satisfies ApiResult<WeatherData>;
export const newsFixture = news satisfies ApiResult<NewsArticle[]>;
export const settingsFixture = settings as AppSettings satisfies AppSettings;
