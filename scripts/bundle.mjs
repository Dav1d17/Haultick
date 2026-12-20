import { build } from 'esbuild'
import sharp from 'sharp'
import fs from 'node:fs'

await build({
  entryPoints: ['desktop/main.ts', 'desktop/historyWorker.ts', 'desktop/preload.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  external: ['electron', 'electron-updater'],
  outdir: 'out',
  outExtension: { '.js': '.cjs' },
})

const sizes = [16, 24, 32, 48, 64, 128, 256]
const icons = await Promise.all(
  sizes.map((n) => sharp('src/logo.svg', { density: 512 }).resize(n, n).png().toBuffer()),
)
let offset = 6 + 16 * sizes.length
const header = Buffer.alloc(offset)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
icons.forEach((bytes, j) => {
  const k = 6 + 16 * j
  header[k] = header[k + 1] = sizes[j] % 256
  header.writeUInt16LE(1, k + 4)
  header.writeUInt16LE(32, k + 6)
  header.writeUInt32LE(bytes.length, k + 8)
  header.writeUInt32LE(offset, k + 12)
  offset += bytes.length
})
fs.mkdirSync('build', { recursive: true })
fs.writeFileSync('build/icon.ico', Buffer.concat([header, ...icons]))

const png1024 = await sharp('src/logo.svg', { density: 1024 }).resize(1024, 1024).png().toBuffer()
fs.writeFileSync('build/icon.png', png1024)
