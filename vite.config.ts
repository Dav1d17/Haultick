import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwind(),
    {
      name: 'local-hmr',
      apply: 'serve',
      transformIndexHtml: (html) =>
        html
          .replace("connect-src 'none'", "connect-src 'self' ws://localhost:*")
          .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
    },
  ],
  build: { outDir: 'out/ui' },
})
