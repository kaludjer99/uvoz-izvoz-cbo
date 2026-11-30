// Testovi rade u Workers runtime-u (workerd) sa pravom lokalnom D1 bazom i svim migracijama.
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('migrations');
  return {
    plugins: [
      cloudflareTest({
        miniflare: {
          compatibilityDate: '2026-11-01',
          d1Databases: ['DB'],
          bindings: {
            TEST_MIGRATIONS: migrations,
            ENVIRONMENT: 'test',
            BOOTSTRAP_ADMINS: 'glavni@test.rs',
            COORDINATOR_CAN_APPROVE: 'true',
          },
        },
      }),
    ],
    test: {
      setupFiles: ['test/setup.ts'],
      include: ['test/**/*.test.ts'],
    },
  };
});
