import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src/react') } },
  envPrefix: [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'VITE_DDX_AGENDA_URL',
    'VITE_DDX_MAPS_URL',
    'VITE_DDX_VENUE_MAP_URL',
    'VITE_DDX_WHATSAPP_URL',
    'VITE_DDX_FEEDBACK_URL',
    'VITE_DDX_WIFI_NAME',
    'VITE_DDX_WIFI_PASSWORD',
  ],
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        root: resolve(import.meta.dirname, 'index.html'),
        legacy: resolve(import.meta.dirname, 'design/ddx-connect-hardened.html'),
        react: resolve(import.meta.dirname, 'design/ddx-connect-react.html'),
      },
    },
  },
});
