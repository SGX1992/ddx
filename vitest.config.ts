import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/react/**/*.test.ts?(x)'],
    setupFiles: ['@testing-library/jest-dom/vitest'],
  },
})
