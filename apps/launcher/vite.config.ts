import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      automationpipes: resolve(__dirname, '../../packages/automationpipes/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
