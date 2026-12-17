import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    // let a `cloudflared tunnel` share link reach the dev server
    allowedHosts: ['.trycloudflare.com'],
    // Docker Desktop on macOS doesn't propagate file events into bind mounts reliably.
    watch: { usePolling: !!process.env.CHOKIDAR_USEPOLLING },
    proxy: {
      '/api': process.env.API_URL || 'http://localhost:3000',
    },
  },
})
