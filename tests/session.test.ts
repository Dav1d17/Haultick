import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { Store, atomic } from '../desktop/store'
import { readBackup } from '../desktop/backup'
import { InventorySession } from '../src/session'
import { blank, calculate, demo, id, type Data } from '../src/model'

function real(): Data {
  const itemId = id()
  return {
    ...blank(),
    items: [{
      id: itemId, name: 'תיק Blue', low: 0, category: '',
      batches: [{ id: id(), qty: 2, cost: 150, extra: 1, date: '2026-12-31', notes: '', deliveryStatus: 'in_stock' }],
    }],
    sales: ['2026-12-31', '2027-01-01'].map((date, k) => ({
      id: id(), itemId, date, qty: 1, total: k ? 0 : 285, fees: 1, channel: '', notes: '',
    })),
  }
}

function setup(t: TestContext, beforeSave = async () => {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haultick-session-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const store = new Store(path.join(root, 'profile'))
  const backup = path.join(root, 'export.json')
  const session = new InventorySession(store.read(), {
    async save(data, wipe, revision, restore) {
      await beforeSave()
      return store.save(data, wipe, revision, restore)
    },
    restore: async () => null,
  })
  const disk = () => JSON.parse(fs.readFileSync(store.file, 'utf8'))
  return { store, disk, backup, session }
}

test('Demo, immediate wipe, then a real item use one session and no shared IDs', async (t) => {
  const { session, store, disk } = setup(t)
  const inserted = session.save(0, blank(), 'demo')
  const wiped = session.save(0, blank(), 'wipe')
  const rows = (await inserted)!.data
  assert.equal(rows.items.length, 8)
  await wiped
  assert.deepEqual(session.current.data, blank())
  assert.deepEqual(disk(), blank())
  assert.deepEqual(store.list(), [])
  assert.equal(session.canUndo, false)
  const next = real()
  next.sales = []
  await session.save(2, next, 'edit')
  assert(!rows.items.some((i) => i.id === next.items[0].id))
  assert.deepEqual(disk(), next)
  await assert.rejects(session.save(3, blank(), 'demo'), /not empty/)
  assert.deepEqual(session.current.data, next)
  assert.deepEqual(disk(), next)
})

for (const mode of ['wipe', 'restore'] as const) {
  test(mode + ' drains in-flight writes and rejects duplicate and delayed old saves', async (t) => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const { session, disk, backup } = setup(t, () => gate)
    const expected = mode === 'restore' ? real() : blank()
    atomic(backup, JSON.stringify(expected))
    const old = demo(blank())
    const inFlight = session.save(0, old, 'edit')
    // A preview from before an outstanding edit cannot authorize replacement.
    if (mode === 'restore') {
      await assert.rejects(session.save(0, expected, mode), /Still saving/)
      release()
      await inFlight
      assert.equal(await session.save(0, expected, mode), undefined)
      assert.deepEqual(disk(), old)
    }
    const replace = session.save(mode === 'restore' ? 1 : 0, expected, mode)
    assert.equal(await session.save(0, old, mode), undefined)
    assert.equal(await session.save(0, old, 'edit'), undefined)
    release()
    await Promise.all([inFlight, replace])
    // Simulate an old timer callback running even after a successful replacement.
    await delay(5)
    assert.equal(await session.save(0, old, 'edit'), undefined)
    assert.equal(await session.save(1, old, 'edit'), undefined)
    assert.equal(await session.save(2, old, 'undo'), undefined)
    assert.deepEqual(session.current.data, expected)
    assert.equal(session.current.generation, 2)
    assert.deepEqual(disk(), expected)
  })
}

test('Export, wipe and restore replace all records and clear Undo without a restart', async (t) => {
  const { session, disk, backup } = setup(t)
  const source = { ...real(), low: 12, split: 0.6 }
  await session.save(0, source, 'edit')
  atomic(backup, JSON.stringify(session.current.data, null, 2))
  await session.save(1, blank(), 'wipe')
  assert.deepEqual(disk(), blank())
  await session.save(2, readBackup(backup).data, 'restore')
  assert.deepEqual(session.current.data, source)
  assert.equal(session.canUndo, false)
  assert.deepEqual(disk(), source)
  atomic(backup, '{')
  assert.throws(() => readBackup(backup), /Invalid backup/)
  assert.deepEqual(disk(), source)
})

test('Delete, immediate Undo and edits persist all rows across New Year', async (t) => {
  const { session, disk, store } = setup(t)
  const initial = real()
  await session.save(0, initial, 'edit')
  const removing = session.save(1, blank(), 'edit')
  const undo = session.save(1, blank(), 'undo')
  await Promise.all([removing, undo])
  assert.deepEqual(disk(), initial)
  for (let i = 0; i < 8; i++) {
    const { data, generation } = session.current
    const sales = data.sales.map((s, k) => k ? s : { ...s, total: 300 + i })
    await session.save(generation, { ...data, sales }, 'edit')
  }
  const result = new Store(path.dirname(store.file)).read().data
  assert.deepEqual(result, session.current.data)
  assert.equal(result.items.length, 1)
  assert.deepEqual(result.sales.map((s) => s.id), initial.sales.map((s) => s.id))
  const report = calculate(result)
  assert.equal(report.months.get('2026-12')?.sold, 1)
  assert.equal(report.months.get('2027-01')?.sold, 1)
  assert.equal(report.profit, 4)
  assert(!fs.readdirSync(path.dirname(store.file)).some((f) => f.endsWith('.tmp')))
})

test('A failed wipe preserves the current inventory and can be retried immediately', async (t) => {
  let writes = 0
  const { session, disk } = setup(t, async () => {
    if (++writes === 2) throw Error('Disk full')
  })
  const first = session.save(0, blank(), 'demo')
  assert.equal(await session.save(0, blank(), 'demo'), undefined)
  await first
  const before = session.current
  await assert.rejects(session.save(1, blank(), 'wipe'), /Disk full/)
  assert.equal(session.current, before)
  assert.deepEqual(disk(), before.data)
  await session.save(1, blank(), 'wipe')
  assert.deepEqual(disk(), blank())
})

test('Preference updates (theme/currency/low/autoCheckUpdates) preserve Undo history', async (t) => {
  const { session } = setup(t)
  const initial = real()
  await session.save(0, initial, 'edit')
  await session.save(1, { ...initial, items: [], sales: [] }, 'edit')
  assert.equal(session.canUndo, true)
  await session.save(2, { ...session.current.data, theme: 'dark', currency: 'USD' }, 'pref')
  assert.equal(session.canUndo, true)
  await session.save(3, session.current.data, 'undo')
  assert.equal(session.current.data.items.length, 1)
  assert.equal(session.current.data.theme, 'dark')
  assert.equal(session.current.data.currency, 'USD')
})
