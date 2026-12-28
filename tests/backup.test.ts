import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { blank, calculate, demo, needsFormat6, SCHEMA_VERSION, UnsupportedVersion, validate } from '../src/model'
import { LIMIT, readBackup, writeBackup } from '../desktop/backup'
import { Store } from '../desktop/store'
import { conversion } from '../src/ledger'

function temp(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return path.join(root, 'test.json')
}

test('Exact UTF-8 boundary, invalid data, invalid encoding and newer version', t => {
  const file = temp(t)
  const d = { ...blank(), categories: ['תיקים 🎒'] }
  const json = JSON.stringify(d)
  for (const delta of [-1, 0, 1]) {
    fs.writeFileSync(file, json + ' '.repeat(LIMIT + delta - Buffer.byteLength(json)))
    if (delta > 0) assert.throws(() => readBackup(file), /26214401 bytes/)
    else assert.deepEqual(readBackup(file).data, d)
  }
  for (const invalid of ['{', '{}', Buffer.from([0xff])]) {
    fs.writeFileSync(file, invalid)
    assert.throws(() => readBackup(file), /Invalid backup/)
  }
  fs.writeFileSync(file, JSON.stringify({ ...d, schemaVersion: SCHEMA_VERSION + 1 }))
  assert.throws(() => readBackup(file), UnsupportedVersion)
})

test('Icon and price upgrade preserves legacy costs and checkpoints the later costing change', t => {
  const file = temp(t)
  const store = new Store(path.dirname(file))
  const original = demo({ ...blank(), schemaVersion: 3 })
  store.save(original)
  const shop = structuredClone(original)
  shop.items[0].icon = '🎧'
  assert.equal(needsFormat6(shop), true)
  assert.throws(() => validate(shop), /format 6/)
  shop.schemaVersion = 6
  shop.legacyCosting = true
  assert.equal(calculate(shop).profit, calculate(original).profit)
  shop.items[0].batches[0].costDigit = 5
  store.save(shop)
  const saved = store.read().data
  assert.equal(calculate(saved).legacy, true)
  writeBackup(file, saved)
  assert.deepEqual(readBackup(file).data, shop)
  const converted = conversion(saved)
  store.save(converted)
  assert.equal(calculate(store.read().data).legacy, false)
  assert.equal(converted.schemaVersion, 6)
  assert.equal(converted.items[0].icon, '🎧')
  const snapshots = store.preMigrationBackups().map(name => readBackup(path.join(store.folder, name)).data)
  assert.deepEqual(snapshots.find(d => d.schemaVersion === 3), original)
  assert.deepEqual(snapshots.find(d => d.schemaVersion === 6), shop)
})

test('Icons reject external references and oversized data', () => {
  const shop = demo({ ...blank(), schemaVersion: 6 })
  validate(shop)
  for (const icon of ['https://example.org/image', 'data:image/svg+xml,<svg/>', 'data:image/webp;base64,UklGR' + 'A'.repeat(16000)]) {
    shop.items[0].icon = icon
    assert.throws(() => validate(shop))
  }
})

test('Compact fallback, oversized refusal and atomic read-back protect the previous file', t => {
  const file = temp(t)
  const d = demo(blank())
  d.items[0].batches[0].qty = 50000
  const sale = d.sales.find(s => s.itemId === d.items[0].id)!
  d.sales = Array.from({ length: 5200 }, (_, i) => ({ ...sale, id: 's' + i, notes: 'a'.repeat(4860) }))
  assert(Buffer.byteLength(JSON.stringify(d, null, 2)) > LIMIT)
  writeBackup(file, d)
  assert.equal(fs.statSync(file).size, Buffer.byteLength(JSON.stringify(d)))
  assert.equal(readBackup(file).data.sales[5199].notes.length, 4860)
  writeBackup(file, blank())
  const prior = fs.readFileSync(file)
  d.sales.forEach(s => { s.notes = 'a'.repeat(5000) })
  assert.throws(() => writeBackup(file, d), /25 MiB/)
  assert.deepEqual(fs.readFileSync(file), prior)
  const write = fs.writeFileSync
  const spy = t.mock.method(fs, 'writeFileSync', (name: string) => write(name, '{'))
  assert.throws(() => writeBackup(file, blank()), /Invalid backup/)
  spy.mock.restore()
  assert.deepEqual(fs.readFileSync(file), prior)
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['test.json'])
})

test('Migration and restore checkpoints are verified before replacement and removed on wipe', t => {
  const root = path.dirname(temp(t))
  const store = new Store(root)
  const old = demo({ ...blank(), schemaVersion: 3 })
  store.save(old)
  const bytes = fs.readFileSync(store.file)
  const snap = store.read()
  const fail = t.mock.method(fs, 'writeFileSync', () => { throw Error('ENOSPC') })
  assert.throws(() => store.save(conversion(old), false, snap.revision), /ENOSPC/)
  assert.throws(() => store.save(blank(), false, snap.revision, true), /ENOSPC/)
  fail.mock.restore()
  assert.deepEqual(fs.readFileSync(store.file), bytes)
  const receipt = store.save(conversion(old), false, snap.revision)
  const file = path.join(store.folder, store.preMigrationBackups()[0])
  assert.deepEqual(fs.readFileSync(file), bytes)
  assert.throws(() => store.save(blank(), false, snap.revision, true), /changed/)
  store.save(readBackup(file).data, false, receipt.revision, true)
  const point = fs.readdirSync(store.folder).find(n => n.startsWith('pre-restore-'))!
  assert.deepEqual(readBackup(path.join(store.folder, point)).data, conversion(old))
  assert.deepEqual(new Store(root).read().data, old)
  fs.writeFileSync(file, '{}')
  assert.throws(() => store.save(conversion(old)), /verification failed/)
  assert.deepEqual(store.read().data, old)
  store.save(blank(), true)
  assert.deepEqual(fs.readdirSync(store.folder), [])
})
