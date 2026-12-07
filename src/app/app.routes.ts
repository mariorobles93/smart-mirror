import { Routes } from '@angular/router';

/**
 * Route table. Every screen is lazy-loaded with `loadComponent` (or `loadChildren` for a
 * feature with its own routes) so it lands in its own chunk, outside the initial bundle.
 * Features live under `features/<name>`; the mirror screen itself is `layout/mirror-shell`.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'mirror' },
  {
    path: 'mirror',
    title: 'Smart Mirror',
    loadComponent: () => import('./layout/mirror-shell/mirror-shell').then((m) => m.MirrorShell),
  },
  {
    path: 'companion',
    title: 'Smart Mirror companion',
    loadComponent: () => import('./features/companion/companion-page').then((m) => m.CompanionPage),
  },
  { path: '**', redirectTo: 'mirror' },
];
