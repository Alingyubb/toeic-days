import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { coursePlugin } from './scripts/vite-course.ts'

export default defineConfig(({ mode }) => ({
  // 相對路徑讓網站可以放在 GitHub Pages 的任何子路徑下
  base: './',
  server: { watch: { ignored: ['**/.build/tmp/**', '**/public/audio/**', '**/models/**'] } },
  // 本機模擬環境可以預覽還沒發布的草稿教材
  plugins: [react(), tailwindcss(), coursePlugin({ drafts: mode === 'mock' })],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
}))
