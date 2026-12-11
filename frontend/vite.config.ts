import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // The backend (../backend: npm run dev -w backend), as nginx serves it in production.
      '/api': 'http://localhost:3000',
      // The emulator orchestrator (../emulator-orchestrator), as nginx serves it in production.
      '/emulator': {
        target: 'http://localhost:8090',
        rewrite: (path) => path.replace(/^\/emulator/, ''),
        ws: true, // the phone's screen and input (scrcpy over WebSocket)
        xfwd: true, // X-Forwarded-For, like nginx (orchestrator: TRUSTED_PROXY_HOPS=1)
      },
    },
  },
})
