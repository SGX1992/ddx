import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('React migration foundation', () => {
  it('ships the React app at the public domain root', () => {
    const root = readFileSync(resolve('index.html'), 'utf8')

    expect(root).toContain('<div id="root"></div>')
    expect(root).toContain('/src/react/main.tsx')
    expect(root).toContain('<title>DDX Connect</title>')
    expect(root).not.toContain('/src/app.js')
  })

  it('ships a separate root without changing the legacy entry', () => {
    const legacy = readFileSync(resolve('design/ddx-connect-hardened.html'), 'utf8')
    const react = readFileSync(resolve('design/ddx-connect-react.html'), 'utf8')
    expect(legacy).toContain('/src/app.js')
    expect(react).toContain('<div id="root"></div>')
    expect(react).toContain('/src/react/main.tsx')
    expect(react).not.toContain('/src/app.js')
  })

  it('loads the original DDX interface and editorial font families', () => {
    const react = readFileSync(resolve('design/ddx-connect-react.html'), 'utf8')

    expect(react).toContain('family=Archivo:ital,wght@0,400;0,500;0,600;0,700;0,800;0,900;1,400')
    expect(react).toContain('family=Playfair+Display:ital,wght@1,500;1,600;1,700')
  })
})
