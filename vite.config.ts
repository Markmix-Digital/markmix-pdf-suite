import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

/** Writes dist/offline-files.json: every file the tools need, for the "Use offline" button. */
function offlineList() {
  return {
    name: 'offline-list',
    apply: 'build' as const,
    closeBundle() {
      const root = 'dist'
      const out: { url: string; size: number }[] = []
      const walk = (dir: string) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f)
          const st = statSync(p)
          if (st.isDirectory()) { walk(p); continue }
          const url = '/' + relative(root, p).split('\\').join('/')
          // The AI engine's own copies (ort-wasm) are fetched by the engine itself when first used.
          if (!/^\/(assets|engines)\//.test(url) || url.endsWith('.map') || /\/ort-wasm/.test(url)) continue
          out.push({ url, size: st.size })
        }
      }
      try { walk(root) } catch { return }
      writeFileSync(join(root, 'offline-files.json'), JSON.stringify(out))
    }
  }
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    offlineList(),
    VitePWA({
      // The desktop app has everything built in, so it needs no service worker.
      disable: process.env.VITE_DESKTOP === '1',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectManifest: {
        // Only the app shell is cached up front. Big engines (OCR, AI models) are cached the first time they are used.
        globPatterns: ['index.html', 'assets/index-*.{js,css}', 'icons/*.{svg,png}', '*.webmanifest'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024
      },
      manifest: {
        name: 'Markmix PDF Suite',
        short_name: 'Markmix PDF',
        description: 'Free PDF, image & document tools. Your files never leave your device.',
        theme_color: '#4F2BD9',
        background_color: '#0F172A',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'files', accept: ['application/pdf', 'image/*', '.pdf', '.docx', '.xlsx', '.pptx'] }] }
        } as any
      }
    })
  ],
  optimizeDeps: { exclude: ['@neslinesli93/qpdf-wasm', '@jsquash/jpeg', '@jsquash/oxipng', '@jsquash/webp', '@ffmpeg/ffmpeg', '@ffmpeg/util'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 }
})
