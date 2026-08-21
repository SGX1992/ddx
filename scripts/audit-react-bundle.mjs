import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  }))
  return nested.flat()
}

const artifacts = await files(dist)
const text = (await Promise.all(artifacts.map((path) => readFile(path, 'utf8').catch(() => '')))).join('\n')
const forbidden = [
  ['service-role marker', /service_role/i],
  ['secret Supabase key', /sb_secret_[A-Za-z0-9_-]{24,}/],
  ['JWT value', /eyJ[A-Za-z0-9_-]{18,}\.[A-Za-z0-9_-]{18,}\.[A-Za-z0-9_-]{18,}/],
  ['test email', /[A-Za-z0-9._%+-]+@example\.test/i],
  ['development QR payload', /Y4n8Kp2vQ7mR5xT9cL3dW6sF1hJ8zB4uN0aE7gC2|ddx:\/\/connect\/v1\/0{32}/],
  ['private lifecycle fixture', /private-test-payload/i],
]

for (const [label, pattern] of forbidden) {
  if (pattern.test(text)) throw new Error(`React bundle contains ${label}`)
}

const scanner = await readFile(join(root, 'src/react/components/ddx/scanner-stage.tsx'), 'utf8')
const myQr = await readFile(join(root, 'src/react/components/ddx/qr-badge.tsx'), 'utf8')
if ((scanner.match(/<video\b/g) ?? []).length !== 1) throw new Error('Scanner must own exactly one video')
if (/<(?:img|canvas)\b/.test(scanner)) throw new Error('Scanner cannot contain an image or canvas')
if ((myQr.match(/<canvas\b/g) ?? []).length !== 1) throw new Error('My QR must own exactly one canvas')
if (/getUserMedia|new\s+Worker|scanImage|QrScanner/.test(scanner)) throw new Error('React scanner crosses the media boundary')

process.stdout.write('react-bundle: pass\nscanner-boundary: pass\n')
