import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { Store } from '../desktop/store'
import { history, selectPoint } from '../desktop/history'
import { blank, calculate, categoryLabel, categoryKey, validate, type Data } from '../src/model'
import { csv } from '../desktop/export'

function shop(): Data {
  const date = '2026-01-01'
  return { ...blank(), categories: [], items: ['Footwear', ' footwear ', ' FOOTWEAR ', '',
    'Uncategorized', 'Uncategorized / Custom', 'תיקים  חדשים', 'תיקים חדשים'].map((category, i) =>
    ({ id: 'p' + i, name: 'Bag ' + i, category, low: 0, batches: [{ id: 'b' + i,
      qty: 1, cost: 1000, extra: 0, notes: '', date, deliveryStatus: 'in_stock' }] })),
    sales: [{ itemId: 'p0', id: 's', qty: 1, total: 2000, fees: 0, notes: '', channel: '', date }] }
}

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-history-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return new Store(root)
}

test('Category identity survives whitespace, script, fallback names and preset removal', () => {
  const data = validate(shop())
  const report = calculate(data)
  assert.equal(report.groups.get('Footwear')?.spent, 3000)
  assert.equal(report.groups.get('תיקים חדשים')?.spent, 2000)
  assert.equal(categoryKey('  Foot   Wear '), 'foot wear')
  assert.equal(report.groups.get('')?.spent, 1000)
  assert.equal(report.groups.get('Uncategorized')?.spent, 1000)
  assert.equal(report.groups.get('Uncategorized / Custom')?.spent, 1000)
  assert.notEqual(categoryLabel(''), categoryLabel('Uncategorized'))
  assert.equal(calculate({ ...data, categories: ['Footwear'] }).profit, report.profit)
  assert.match(csv(data).toString(), /Footwear/)
  assert.match(csv(data).toString(), /Uncategorized \(custom\)/)
})

test('One sale survives 25 preference saves with its pre-sale recovery point and stale writer guard', t => {
  const store = fixture(t)
  const data = validate(shop())
  store.save({ ...data, sales: [] })
  const stale = store.save(data)
  const names = store.list()
  for (let k = 0; k < 25; k++) store.save({ ...data, split: .25 + k / 100, theme: k % 2 ? 'dark' : 'light' })
  assert.deepEqual(store.list(), names)
  assert.throws(() => store.save(data, false, stale.revision), /changed/)
  const restarted = new Store(path.dirname(store.file))
  const prior = fs.readFileSync(store.file)
  const points = history(store.folder)
  assert.equal(points.length, 1)
  assert.equal(points[0].sales, 0)
  assert.equal(points[0].products, 8)
  assert.equal(restarted.read().data.split, .49)
  const selected = selectPoint(store.folder, points[0].id)
  assert.deepEqual(fs.readFileSync(store.file), prior)
  restarted.save(selected.data, false, restarted.read().revision, true)
  assert.equal(history(store.folder).find(p => p.reason === 'Before restore')?.sales, 1)
  assert.equal(store.read().data.sales.length, 0)
})

test('Recovery rejects arbitrary names, corrupt, vanished and newer snapshots', t => {
  const store = fixture(t)
  for (const [name, content] of [['inventory-a.json', '{'], ['inventory-b.json', '{"schemaVersion":9}'],
    ['ignored.json', '{}']]) fs.writeFileSync(path.join(store.folder, name), content)
  const points = history(store.folder)
  assert.equal(points.length, 2)
  for (const p of points) {
    assert.equal(p.products, undefined)
    assert.throws(() => selectPoint(store.folder, p.id))
  }
  assert.throws(() => selectPoint(store.folder, '../inventory.json'))
  assert.throws(() => selectPoint(store.folder, 'f'.repeat(64)))
  store.save(blank(), true)
  assert.throws(() => selectPoint(store.folder, points[0].id), /Invalid snapshot/)
})

test('A full named archive blocks replacement without silently evicting checkpoints', t => {
  const store = fixture(t)
  const receipt = store.save(shop())
  for (let k = 0; k < 50; k++)
    fs.writeFileSync(path.join(store.folder, 'pre-restore-' + k + '.json'), JSON.stringify(blank()))
  assert.throws(() => store.save(blank(), false, receipt.revision, true), /Checkpoint limit/)
  assert.equal(store.read().revision, receipt.revision)
  assert.equal(history(store.folder).length, 50)
  store.save(blank(), true)
  assert.deepEqual(history(store.folder), [])
})
