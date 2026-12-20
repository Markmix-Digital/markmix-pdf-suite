import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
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
        background_color: '#0F0B1F',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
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
  optimizeDeps: { exclude: ['@neslinesli93/qpdf-wasm'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 }
})
