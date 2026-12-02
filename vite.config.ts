import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (!norm.includes('node_modules')) return undefined;
          if (
            norm.includes('/node_modules/react/') ||
            norm.includes('/node_modules/react-dom/') ||
            norm.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (
            norm.includes('/node_modules/leaflet/') ||
            norm.includes('/node_modules/react-leaflet/') ||
            norm.includes('/node_modules/@react-leaflet/')
          ) {
            return 'maps';
          }
          if (norm.includes('/node_modules/recharts/')) {
            return 'charts';
          }
          if (
            norm.includes('/node_modules/d3-') ||
            norm.includes('/node_modules/victory-vendor/') ||
            norm.includes('/node_modules/lodash/')
          ) {
            return 'charts-vendor';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    css: false,
  },
});
