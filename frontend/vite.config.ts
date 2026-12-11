import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // The backend (../backend: npm run dev -w backend), as nginx serves it in production.
      '/api': {
        target: 'http://localhost:3000',
        ws: true, // the emulator's screen and input (/api/emulator/stream)
        xfwd: true, // X-Forwarded-For, like nginx (backend: TRUSTED_PROXY_HOPS=1)
      },
    },
  },
})
