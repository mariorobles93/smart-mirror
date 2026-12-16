import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { OfflineIndicator } from './core/offline';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, OfflineIndicator],
  template: `<router-outlet /><app-offline-indicator />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
