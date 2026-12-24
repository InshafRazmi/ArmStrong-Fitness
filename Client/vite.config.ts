import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { webSettings } from './scripts/web-settings.mjs'

const feedbackEntry: Plugin = {
  name: 'local-feedback-entry',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      if (request.url?.split('?')[0] === '/') {
        response.writeHead(302, { Location: '/feedback.html' })
        response.end()
        return
      }
      next()
    })
  },
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'feedback' ? [feedbackEntry] : [])],
  define: { 'import.meta.env.VITE_DESKTOP_ONLY': JSON.stringify(mode === 'desktop' ? 'true' : 'false'), 'import.meta.env.VITE_WEB_LIVE':JSON.stringify(mode==='web'?'true':'false'), '__ARMSTRONG_WEB_SETTINGS__':JSON.stringify(mode==='web'?webSettings():null) },
  optimizeDeps: mode === 'feedback' ? { entries: ['feedback.html'] } : undefined,
  server: {
    host: '0.0.0.0',
    port: 4173,
    watch: { ignored: ['**/src-tauri/**', '**/dist-windows/**', '**/dist-linux/**'] },
  },
}))
