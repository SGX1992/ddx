import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src/react'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/react/**/*.test.ts?(x)'],
    setupFiles: ['@testing-library/jest-dom/vitest'],
  },
})
