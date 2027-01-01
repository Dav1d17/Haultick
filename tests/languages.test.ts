import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { languages } from '../src/language'

function lines(code: string) {
  return fs.readFileSync('src/locales/' + code + '.txt', 'utf8').trim().split(/\r?\n/)
}
test('All UI catalogs cover the same labels and keep the wipe confirmation token', () => {
  const en = lines('en')
  assert.equal(new Set(en.map(s => s.toLowerCase())).size, en.length)
  for (const code of Object.keys(languages)) {
    const values = lines(code)
    assert.equal(values.length, en.length, code)
    assert.ok(values.every(v => v.trim() && !v.includes('�')), code)
    assert.ok(values[en.indexOf('Type WIPE to confirm')].includes('WIPE'), code)
  }
})
test('All literal translation calls resolve to catalog entries', () => {
  const en = new Set(lines('en').map(s => s.toLowerCase()))
  const missing = new Set<string>()
  for (const path of fs.readdirSync('src').filter(p => p.endsWith('.tsx'))) {
    const src = fs.readFileSync('src/' + path, 'utf8')
    for (const [, , value] of src.matchAll(/\btr\((['"])(.*?)\1\)/g)) {
      const key = value.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,'')
      if (key && !en.has(key)) missing.add(key)
    }
  }
  assert.deepEqual([...missing], [])
})
test('Language selector avoids per-option dir="auto" and isolates option labels', () => {
  const settings = fs.readFileSync('src/Settings.tsx', 'utf8')
  const match = settings.match(/<select id="language"[\s\S]*?<\/select>/)
  assert.ok(match)
  assert.ok(!match[0].includes('dir="auto"'))
  assert.ok(match[0].includes('\\u2068') && match[0].includes('\\u2069'))
})
