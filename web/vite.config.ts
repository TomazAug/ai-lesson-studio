import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// Both halves of the app share the .env at the repo root.
const envDir = path.resolve(__dirname, '..')

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, envDir, ''), ...process.env }
  const apiPort = Number(env.PORT || 8797)
  const webPort = Number(env.WEB_PORT || 5273)

  return {
    envDir,
    plugins: [react()],
    resolve: { alias: { '@': path.resolve(__dirname, './src') } },
    server: {
      // Bind explicitly to IPv4: the render browser opens 127.0.0.1, and an
      // IPv6-only bind would silently hand it whatever else owns the port.
      host: '127.0.0.1',
      port: webPort,
      strictPort: true,
      proxy: {
        '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: true },
        '/files': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: true },
      },
    },
    preview: { host: '127.0.0.1', port: webPort, strictPort: true },
    build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  }
})
