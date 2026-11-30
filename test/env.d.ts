import type { D1Migration } from 'cloudflare:test';
import type { Env as AppEnvBindings } from '../src/env';

declare global {
  namespace Cloudflare {
    interface Env extends AppEnvBindings {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
