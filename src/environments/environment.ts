import type { Environment } from './environment.model';

/**
 * Development settings. Only non-secret values belong here: this file ships in the bundle.
 * API keys live in the proxy's server environment variables (see F-04).
 */
export const environment: Environment = {
  production: false,
  apiBase: '/api',
};
