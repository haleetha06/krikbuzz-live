import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // While developing, the page comes from Vite and the data from our server.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
