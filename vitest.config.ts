import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // Vitest measures the 5s default from the start of the test body, which
    // for the ten files that `await import()` inside a test includes Vite
    // transforming the module. Under load that is enough to fail tests that
    // cannot fail on logic -- one of them asserts a pure function against a
    // fixed list of strings. Two unrelated tests went down in the same run,
    // which is latency, not a defect. A genuine hang still fails, later.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      // Lets server-only modules be imported directly by a test; see the stub.
      'server-only': resolve(__dirname, './src/__tests__/stubs/server-only.ts'),
    },
  },
})
