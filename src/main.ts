import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { reloadAfterBootstrapFailure } from './app/core/offline/bootstrap-recovery';

bootstrapApplication(App, appConfig).catch((err: unknown) => reloadAfterBootstrapFailure(err));
