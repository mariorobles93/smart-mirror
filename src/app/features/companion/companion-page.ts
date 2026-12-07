import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Placeholder for the phone companion (C-02a and later). */
@Component({
  selector: 'app-companion-page',
  template: `<main class="companion"><h1>Companion</h1></main>`,
  styles: `
    .companion {
      padding: 1.5rem;
    }
    h1 {
      font-size: 1.5rem;
      font-weight: 300;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionPage {}
