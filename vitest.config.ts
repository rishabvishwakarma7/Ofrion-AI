import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.vitest.ts'],
    exclude: ['node_modules', 'dist'],
  },
});
