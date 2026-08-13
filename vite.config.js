import { defineConfig } from 'vite';

export default defineConfig({
  envPrefix: [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
  ],
  server: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      input: 'design/ddx-connect-hardened.html',
    },
  },
});
