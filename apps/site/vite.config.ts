import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import pages from './src/generated/urls.json' with { type: 'json' }

export default defineConfig({
  plugins: [
    tanstackStart({
      pages: pages.map((path) => ({ path })),
      prerender: {
        enabled: true,
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
        failOnError: true,
        concurrency: 5,
        autoSubfolderIndex: false,
      },
    }),
    react(),
    tailwind(),
  ],
  // Enumerate lazy routes as well, so first use of the editor doesn't invalidate the dev cache.
  optimizeDeps: {
    entries: ['src/router.tsx', 'src/routes/*.tsx', 'src/play/*.worker.ts', 'src/play/editor.tsx'],
    include: ['ts-browser', 'fumadocs-core/toc', 'fumadocs-ui/components/toc'],
  },
  server: { host: '127.0.0.1', fs: { allow: ['.', '../../packages'] } },
  build: { license: { fileName: 'licenses.md' }, sourcemap: false, target: 'es2022' },
  worker: { format: 'es' },
})
