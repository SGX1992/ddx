import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('React migration foundation', () => {
  it('ships a separate root without changing the legacy entry', () => {
    const legacy = readFileSync(resolve('design/ddx-connect-hardened.html'), 'utf8')
    const react = readFileSync(resolve('design/ddx-connect-react.html'), 'utf8')
    expect(legacy).toContain('/src/app.js')
    expect(react).toContain('<div id="root"></div>')
    expect(react).toContain('/src/react/main.tsx')
    expect(react).not.toContain('/src/app.js')
  })
})
