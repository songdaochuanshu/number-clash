import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { assetsInlineLimit: 0 },
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
    fs: { deny: ['**/.dev.vars*', '**/.env*', '**/.git/**', '**/*.{crt,pem}'] },
  },
})
