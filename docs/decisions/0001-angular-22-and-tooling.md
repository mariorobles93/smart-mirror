# 0001: Angular 22 and the base toolchain

- Status: accepted
- Date: 2026-12-06
- Story: F-06

## Decision
The app is built on **Angular 22.3.0** (the current `latest` release line, chosen over the 21 LTS line at the product owner's request). Every dependency is pinned to an exact version in `package.json`; `package-lock.json` is committed and installs use `npm ci`.

| Dependency | Version | Why |
| --- | --- | --- |
| @angular/* (common, compiler, core, forms, platform-browser, router) | 22.3.0 | Framework. Standalone components, Signals, zoneless change detection. |
| @angular/build, @angular/cli, @angular/compiler-cli | 22.3.0 | esbuild application builder, dev server (with `/api` proxy to :3000), budgets, unit-test builder. |
| rxjs | 7.8.2 | Streams and polling only (see AGENTS.md). Also used by contract types. |
| tslib | 2.9.1 | TypeScript helpers (`importHelpers`). |
| typescript | 6.0.3 | Version required by Angular 22. `strict` and `strictTemplates` on. |
| vitest, jsdom | 5.1.2, 31.0.1 | Angular 22's default unit-test runner (`ng test`) and its DOM. |
| eslint, @eslint/js, typescript-eslint, angular-eslint | 10.16.0, 10.0.1, 8.72.2, 22.8.0 | Linting (`ng lint`). `no-explicit-any` and OnPush are errors. |
| prettier | 3.10.2 | Formatting; `npm run lint` also runs `prettier --check`. |

## Consequences
- Angular 22 is in active support, not LTS. It enters LTS when Angular 23 ships, and its support ends 18 months after its release.
- Upgrade plan: move to each new major once it has had its first minor release (x.1), with `ng update @angular/core@<n> @angular/cli@<n>` in its own story/PR, re-pinning exact versions and re-running test, lint, build and the bundle check. Never fall more than one major behind.
- Third-party libraries without standalone support are wrapped in a standalone component under `shared/` (or imported via `importProvidersFrom`) rather than reintroducing NgModules in feature code.
- Bundle budgets in `angular.json` (initial: warn 250 kB, error 350 kB) fail the production build when breached. `scripts/check-bundle.mjs` runs after every `npm run build` and fails on eagerly bundled lazy routes or key-shaped strings/secret env values in `dist/`.
