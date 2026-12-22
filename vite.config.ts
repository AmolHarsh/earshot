import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained index.html: the booth PC can run it from disk or from `npm run booth`, with no Wi-Fi.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', assetsInlineLimit: 100_000_000, cssCodeSplit: false },
  test: { globals: true, environment: 'jsdom', include: ['test/**/*.test.ts'] },
});
