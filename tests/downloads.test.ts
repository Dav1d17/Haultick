import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('README download links and visible button artwork advertise the same release', () => {
  const readme = readFileSync('README.md', 'utf8')
  const versions = [...readme.matchAll(/releases\/download\/v([\d.]+)\//g)].map(m => m[1])
  assert.equal(new Set(versions).size, 1)
  const version = versions[0]
  for (const platform of ['windows', 'macos']) {
    const path = 'docs/images/download-' + platform + '.svg'
    assert.ok(readme.includes(path + '?v=' + version + '"'))
    assert.ok(readFileSync(path, 'utf8').includes('>v' + version + '</text>'))
  }
  for (const file of ['Setup-' + version + '.exe', 'Portable-' + version + '.exe', version + '-mac-universal.dmg']) {
    assert.ok(readme.includes('/download/v' + version + '/Haultick-' + file))
  }
})
