import { defineConfig } from "vitest/config";

// The machine that tests before a deploy is several times slower than a
// developer's, and it runs the test files side by side. Vitest's own
// limit of 5 seconds a test then fails tests that pass, which stops the
// deploy for everyone. A test that needs longer than this still says so
// itself, as the long simulator runs do.
export default defineConfig({
  test: {
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
