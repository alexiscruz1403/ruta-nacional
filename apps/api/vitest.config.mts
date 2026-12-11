import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC compiles decorators and emits the metadata Nest dependency injection relies on.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.spec.ts'],
  },
});
