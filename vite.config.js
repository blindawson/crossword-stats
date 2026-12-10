import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const share = mode === 'share'
  if (share && !existsSync('data/xwstats.csv')) {
    throw new Error('Share mode needs data/xwstats.csv')
  }
  return {
    plugins: [react()],
    ...(share && {
      base: './',
      build: { outDir: 'docs', emptyOutDir: true },
    }),
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './tests/setup.js',
    },
  }
})
