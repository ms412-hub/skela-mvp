// 아르키 빌드 v2를 파일 하나(room2.js + css)로 묶는 빌드. 체험 페이지(단일 HTML)를 만들 때 쓴다.
// npx vite build -c vite.room2.config.ts → dist/room2-single/
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
const root = fileURLToPath(new URL('.', import.meta.url))
export default defineConfig({
  root,
  build: { outDir: `${root}dist/room2-single`, emptyOutDir: true, cssCodeSplit: false,
    lib: { entry: `${root}src/interior/v2/main.ts`, name: 'Room2', formats: ['iife'], fileName: () => 'room2.js' } },
})
