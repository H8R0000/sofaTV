import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const target = 'http://127.0.0.1:3211'

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    open: process.env.SOFATV_OPEN === '1',
    fs: { allow: [import.meta.dirname, resolve(import.meta.dirname, '../shared'), resolve(import.meta.dirname, '../node_modules')] },
    proxy: {
      '/room': { target, ws: true },
      '/video': { target },
    },
  },
})
