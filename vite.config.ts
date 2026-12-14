import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true, // fail loudly instead of silently moving to another port
    // Trailing slash matters: a bare '/api' prefix would also capture the module /api.ts.
    proxy: { '/api/': 'http://127.0.0.1:8787' },
  },
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
  },
  // The device build (npm run build:device) runs the trainer in module workers, with SQLite's WebAssembly build.
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
});
