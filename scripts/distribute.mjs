import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const version = pkg.version

const setupExe = `Haultick-Setup-${version}.exe`
const setupBlockmap = `${setupExe}.blockmap`
const portableExe = `Haultick-Portable-${version}.exe`
const latestYml = 'latest.yml'

const hasSetup = fs.existsSync(path.join('release', setupExe))
const hasPortable = fs.existsSync(path.join('release', portableExe))

if (!hasSetup && !hasPortable) {
  throw Error(`No Haultick executables found in release/ for version ${version}.`)
}

const filesToCopy = []
const checksumTargets = []

if (hasSetup) {
  for (const required of [setupExe, setupBlockmap, latestYml]) {
    const p = path.join('release', required)
    if (!fs.existsSync(p)) {
      throw Error(`Missing required NSIS update artifact in release/: ${required}`)
    }
    filesToCopy.push(required)
  }
  checksumTargets.push(setupExe)
}

if (hasPortable) {
  filesToCopy.push(portableExe)
  checksumTargets.push(portableExe)
}

fs.mkdirSync('dist', { recursive: true })
for (const entry of fs.readdirSync('dist')) {
  fs.rmSync(path.join('dist', entry), { recursive: true, force: true })
}

for (const name of filesToCopy) {
  const src = path.join('release', name)
  const dest = path.join('dist', name)
  const tmp = dest + '.tmp'
  fs.copyFileSync(src, tmp)
  fs.renameSync(tmp, dest)
}

const checksumLines = checksumTargets.map((name) => {
  const hash = createHash('sha256').update(fs.readFileSync(path.join('dist', name))).digest('hex')
  return `${hash}  ${name}`
})

const sumsTmp = path.join('dist', 'SHA256SUMS.txt.tmp')
fs.writeFileSync(sumsTmp, checksumLines.join('\n') + '\n', 'utf8')
fs.renameSync(sumsTmp, path.join('dist', 'SHA256SUMS.txt'))
