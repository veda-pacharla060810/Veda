import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// base './' keeps every asset path relative, so the build works at
// https://<user>.github.io/<repo>/ whatever the repository is called.
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { target: 'es2020', sourcemap: false, chunkSizeWarningLimit: 700 },
  test: { environment: 'node' },
} as any);
