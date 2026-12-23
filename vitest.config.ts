import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './apps/frontend/src'),
    },
  },
  test: {
    globals: true,
    include: [
      'packages/**/src/**/*.test.ts',
      'apps/backend/src/**/*.test.ts',
      'apps/frontend/src/**/*.test.{ts,tsx}',
      'apps/desktop/src/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/e2e/**'],
  },
});
