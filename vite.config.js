import { defineConfig } from 'vite';

// The reference/ folder holds downloaded pages used only for analysis.
// Keep Vite focused on the game itself so those files are never scanned or served.
export default defineConfig({
  optimizeDeps: {
    entries: ['index.html'],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    // Extra preview hosts come from __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS at run time.
    allowedHosts: [],
    fs: {
      deny: ['reference/**', 'reference'],
    },
  },
  build: {
    chunkSizeWarningLimit: 1500,
  },
});
