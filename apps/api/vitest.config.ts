import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Many test files boot their own in-memory Postgres (PGlite = Postgres compiled to WASM, ~4s
    // alone). Vitest runs files in parallel, so under load a boot can take far longer than the
    // 10s default hook timeout. That is slowness, not a bug, so allow for it.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
