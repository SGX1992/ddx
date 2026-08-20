import { defineConfig } from 'vite';

export default defineConfig({
  envPrefix: [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'VITE_DDX_AGENDA_URL',
    'VITE_DDX_MAPS_URL',
    'VITE_DDX_VENUE_MAP_URL',
    'VITE_DDX_WHATSAPP_URL',
    'VITE_DDX_WIFI_NAME',
    'VITE_DDX_WIFI_PASSWORD',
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
