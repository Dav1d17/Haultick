import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import Excel from 'exceljs'
import { Readable } from 'node:stream'
import { Store } from '../desktop/store'
import { csv, xlsx } from '../desktop/export'
import { clampWindow } from '../desktop/window'
import {
  UnsupportedVersion,
  estimate,
  recovery,
  repeatSale,
  blank,
  calculate,
  validate,
  demo,
  today,
  other,
  parseMoney,
  purchaseAmounts,
  saleUnitPrice,
  batchCost,
  decimal,
  percent,
  money,
  allocate,
  type Data,
  type Sale,
} from '../src/model'

const sale = (qty = 1, total = 4000, fees = 0, id = 's', date = '2026-12-31'): Sale => ({
  id,
  qty,
  total,
  fees,
  itemId: 'a',
  date,
  channel: 'Card',
  notes: '',
})
const fixture = (sales: Sale[] = [], cost = 1000, qty = 10): Data => ({
  ...blank(),
  items: [
    {
      id: 'a',
      name: 'Bag',
      category: 'Accessories',
      low: 2,
      batches: [{ id: 'one', qty, cost, extra: 0, date: '2026-12-01', notes: '', deliveryStatus: 'in_stock' }],
    },
  ],
  sales,
})
function temp(run: (root: string) => void) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haultick-test-'))
  try {
    run(root)
  } finally {
    if (
      path.dirname(root) === path.resolve(os.tmpdir()) &&
      path.basename(root).startsWith('haultick-test-')
    )
      fs.rmSync(root, { recursive: true, force: true })
  }
}
test('Blank data is empty and isolated', () => {
  const d = blank()
  assert.equal(calculate(d).items.length, 0)
  assert.equal(calculate(d).sales.length, 0)
  assert.equal(calculate(d).margin, null)
  assert.equal(d.low, 2)
  assert.equal(demo(d).items.length, 8)
  assert.deepEqual(d, blank())
})
test('Weighted average includes all batches and extra charges', () => {
  const d = fixture([sale(3)], 1000, 2)
  d.schemaVersion = 3 // Preserve the historical lifetime-average behavior.
  d.items[0].batches.push({ id: 'two', qty: 8, cost: 2000, extra: 500, date: '2027-01-01', notes: '', deliveryStatus: 'in_stock' })
  const r = calculate(d)
  assert.equal(r.spent, 18500)
  assert.equal(r.items[0].unit, 1850)
  assert.equal(r.cogs, 5550)
  assert.equal(r.stock, 12950)
  assert.equal(r.left, 7)
  assert.equal(r.profit, -1550)
})
test('Variable-price sales, bundles and fees aggregate per unit', () => {
  const d = fixture([sale(), sale(2, 6500, 500, 'bundle'), sale(1, 3000, 0, 'friend')])
  const r = calculate(d),
    i = r.items[0]
  assert.deepEqual([r.revenue, r.cogs, r.fees, r.profit, r.net], [13500, 4000, 500, 9000, 3000])
  assert.deepEqual([i.min, i.avg, i.max], [3000, 3375, 4000])
  assert.equal(r.sales[1].profit, 4000)
  assert.equal(r.sales[1].margin, 4000 / 6500)
  assert.equal(r.margin, 9000 / 13500)
})
test('Zero cost produces full margin without fees', () => {
  const r = calculate(fixture([sale()], 0))
  assert.equal(r.profit, 4000)
  assert.equal(percent(r.sales[0].margin), '100%')
})
test('Giveaway loses fees and cost with no margin', () => {
  const r = calculate(fixture([sale(2, 0, 199)]))
  assert.equal(r.profit, -2199)
  assert.equal(percent(r.margin), '—')
  assert.equal(r.sales[0].margin, null)
  assert.equal(money(r.profit), '−$21.99')
})
test('Stock transitions, oversell flags and stock after edits or deletion', () => {
  const d = fixture([sale(8)])
  d.schemaVersion = 3 // Preserve the historical lifetime-average behavior.
  assert.equal(calculate(d).items[0].status, 'Low Stock')
  d.sales[0].qty = 10
  assert.equal(calculate(d).items[0].status, 'Sold Out')
  d.sales[0].qty = 11
  const r = calculate(d)
  assert.equal(r.alerts[0].status, 'Check Qty')
  assert.equal(r.left, -1)
  assert.equal(r.stock, 0)
  d.sales = []
  assert.equal(calculate(d).profit, 0)
  assert.equal(calculate(d).left, 10)
  assert.equal(calculate(d).items[0].status, 'In Stock')
})
test('Three-place prices round once per batch and survive edits and exports', async () => {
  assert.equal(parseMoney('26.285', 2), 5257)
  assert.deepEqual(saleUnitPrice(5257, 2), { price: '26.285', locked: undefined })
  assert.deepEqual(saleUnitPrice(100, 3), { price: '0.333', locked: 100 })
  assert.equal(parseMoney('.005'), 1)
  assert.equal(parseMoney('.004'), 0)
  assert.equal(batchCost({ qty: 3, ...purchaseAmounts('1.001', '.002') }), 301)
  const d = fixture([], 0, 2)
  d.schemaVersion = 6
  Object.assign(d.items[0].batches[0], purchaseAmounts('26.285', '0'))
  const saved = validate(JSON.parse(JSON.stringify(d)))
  const b = saved.items[0].batches[0]
  assert.equal(decimal(b.cost, b.costDigit), '26.285')
  assert.equal(calculate(saved).spent, 5257)
  assert.ok(csv(saved).includes('26.285'))
  const book = new Excel.Workbook()
  await book.xlsx.load(await xlsx(saved) as unknown as Excel.Buffer)
  const cell = book.worksheets[1].getCell('D2')
  assert.equal(cell.value, 26.285)
  assert.match(cell.numFmt, /0[.]000$/)
})

test('Agorot parsing, allocation, overflow and precision', () => {
  for (const [s, n] of [
    ['.01', 1],
    ['0.29', 29],
    ['10.1', 1010],
    ['99.99', 9999],
  ] as const)
    assert.equal(parseMoney(s), n)
  for (const s of ['-1', '1.1111', 'NaN', 'Infinity', '1e3', '9007199254740992'])
    assert.throws(() => parseMoney(s))
  const d = fixture([sale(), sale(1, 4000, 0, 'b'), sale(1, 4000, 0, 'c')], 0, 3)
  d.schemaVersion = 3 // Legacy ordering and backdating.
  d.items[0].batches[0].extra = 100
  const r = calculate(d)
  assert.deepEqual(
    r.sales.map((s) => s.cogs),
    [33, 34, 33],
  )
  assert.equal(r.stock, 0)
  assert.equal(allocate(9007199254740991, 99999, 99999), 9007199254740991)
  assert.throws(() => validate(fixture([], Number.MAX_SAFE_INTEGER)))
})
test('Every fully sold quantity reconciles even for fractional weighted averages', () => {
  for (let n = 1; n <= 70; n++) {
    const d = fixture(
      Array.from({ length: n }, (_, j) => sale(1, 129, 0, 'sale' + j)),
      71,
      n,
    )
    d.items[0].batches[0].extra = 23
    const r = calculate(d)
    assert.equal(r.cogs, r.spent)
    assert.equal(r.profit, r.net)
    assert(r.sales.every((s) => Number.isSafeInteger(s.profit)))
  }
})
test('Category, monthly and sales summaries reconcile with custom and missing categories', () => {
  const d = demo(blank())
  d.items[0].category = ''
  const r = calculate(d)
  assert(r.groups.get(other)!.revenue > 0)
  for (const group of [r.groups, r.months]) {
    for (const k of ['spent', 'revenue', 'profit', 'cogs', 'fees', 'sold', 'bought'] as const)
      assert.equal(
        [...group.values()].reduce((a, t) => a + t[k], 0),
        r[k],
      )
  }
  assert.equal(
    r.items.reduce((a, i) => a + i.profit, 0),
    r.profit,
  )
  assert.equal(
    r.sales.reduce((a, s) => a + s.profit, 0),
    r.profit,
  )
})
test('Restart, local midnight, year boundary and backdating never filter stored entries', () =>
  temp((root) => {
    const d = fixture([sale(), sale(1, 7000, 0, 'new', '2027-01-01')])
    d.schemaVersion = 3 // Legacy ordering and backdating.
    assert.equal(today(new Date(2026, 11, 31, 23, 59)), '2026-12-31')
    assert.equal(today(new Date(2027, 0, 1, 0, 0)), '2027-01-01')
    const first = new Store(root)
    assert.deepEqual(first.read().data, blank())
    first.save(d)
    const second = new Store(root),
      r = calculate(second.read().data)
    assert.equal(r.revenue, 11000)
    assert.equal(r.months.get('2027-01')!.revenue, 7000)
    d.sales[0].date = '2024-02-29'
    second.save(d)
    const third = calculate(new Store(root).read().data)
    assert.equal(third.profit, r.profit)
    assert.equal(third.sales.length, 2)
    assert.equal(third.months.get('2024-02')!.sold, 1)
  }))
test('JSON backup restores exactly and rejects invalid data before replacing', () =>
  temp((root) => {
    const store = new Store(root),
      d = demo(blank())
    const copy = JSON.parse(JSON.stringify(d, null, 2))
    store.save(copy)
    assert.deepEqual(store.read().data, d)
    for (const bad of [
      { ...d, version: 2 },
      { ...d, items: [] },
      { ...d, sales: [sale()] },
      { ...d, items: [...d.items, d.items[0]] },
      fixture([sale(1, 1.5)]),
      fixture([sale(1, 0, 0, 's', '2025-02-29')]),
    ]) {
      assert.throws(() => store.save(bad))
    }
    assert.deepEqual(store.read().data, d)
  }))
test('Atomic saves rotate 20 prior versions, recover damage and wipe snapshots', () =>
  temp((root) => {
    const store = new Store(root)
    for (let n = 0; n < 25; n++) store.save({ ...blank(), low: n, categories: ['Group ' + n] })
    assert.equal(store.list().length, 20)
    assert.equal(
      fs.readdirSync(root).some((f) => f.endsWith('.tmp')),
      false,
    )
    fs.writeFileSync(store.file, 'broken')
    assert.equal(store.read().data.low, 23)
    assert(store.read().warning)
    store.save(blank(), true)
    assert.equal(store.list().length, 0)
    assert.deepEqual(store.read().data, blank())
  }))
test('XLSX reopens with numeric USD, correct tabs, margin and fees', async () => {
  const bytes = await xlsx(fixture([sale(2, 6550, 500)]))
  const book = new Excel.Workbook()
  await book.xlsx.load(bytes as unknown as Excel.Buffer)
  assert.deepEqual(
    book.worksheets.map((s) => s.name),
    ['Inventory', 'Purchases', 'Sales'],
  )
  const sheet = book.worksheets[2]
  assert.equal(sheet.getCell('D2').value, 65.5)
  assert.equal(sheet.getCell('E2').value, 5)
  assert.equal(sheet.getCell('G2').value, 40.5)
  assert.equal(sheet.getCell('H2').value, 4050 / 6550)
})
test('CSV round trip preserves Hebrew, quotes, commas, line breaks and signed amounts', async () => {
  const d = fixture([sale(1, 0, 55)])
  d.items[0].name = 'תיק, "Blue"'
  d.sales[0].notes = 'one, two\n"three"'
  d.sales[0].channel = '=SUM(1)'
  const out = csv(d)
  assert(out.startsWith('\uFEFF'))
  const sheet = await new Excel.Workbook().csv.read(Readable.from([out]), { map: (v: string) => v })
  assert.equal(sheet.rowCount, 3)
  assert.equal(sheet.columnCount, 36)
  assert.equal(sheet.getCell('B3').value, d.items[0].name)
  assert.equal(sheet.getCell('L3').value, '-10.55')
  assert.equal(sheet.getCell('N3').value, "'=SUM(1)")
  assert.equal(sheet.getCell('O3').value, d.sales[0].notes)
})

test('v1 migrates in memory, keeps original bytes and preserves dark preference', () =>
  temp((root) => {
    const store = new Store(root)
    const { theme, split, schemaVersion, currency, ...records } = fixture([sale()])
    const legacyItems = records.items.map((i) => ({
      ...i,
      batches: i.batches.map(({ deliveryStatus: _ds, ...b }) => b),
    }))
    const old = JSON.stringify({ ...records, items: legacyItems, version: 1, dark: true }, null, 2)
    fs.writeFileSync(store.file, old)
    const snapshot = store.read()
    assert.equal(snapshot.data.theme, 'dark')
    assert.equal(snapshot.data.schemaVersion, 3)
    assert.equal(snapshot.data.split, 0.5)
    assert.equal(snapshot.data.currency, 'ILS')
    assert.equal(snapshot.data.items[0].batches[0].deliveryStatus, 'in_stock')
    assert.equal(store.preMigrationBackups().length, 1)
    assert.equal(fs.readFileSync(store.file, 'utf8'), old)
    const next = { ...snapshot.data, split: 0.62 }
    store.save(next, false, snapshot.revision)
    assert.equal(fs.readFileSync(path.join(store.folder, store.list()[0]), 'utf8'), old)
    assert.deepEqual(new Store(root).read().data, next)
    assert.equal(validate({ ...records, items: legacyItems, schemaVersion: 1, dark: false }).theme, 'light')
  }))
test('Newer primary never falls back to stale snapshots or accepts writes', () =>
  temp((root) => {
    const store = new Store(root)
    store.save(blank())
    store.save(fixture())
    for (const future of [
      { ...blank(), schemaVersion: 99 },
      { version: 2, items: [] },
    ]) {
      const text = JSON.stringify(future)
      fs.writeFileSync(store.file, text)
      assert.throws(() => store.read(), UnsupportedVersion)
      assert.throws(() => store.save(blank()), UnsupportedVersion)
      assert.throws(() => store.save(blank(), true), UnsupportedVersion)
      assert.equal(fs.readFileSync(store.file, 'utf8'), text)
    }
  }))
test('Stale writers cannot overwrite a newer sale', () =>
  temp((root) => {
    const a = new Store(root),
      b = new Store(root)
    a.save(fixture())
    const old = b.read()
    a.save(fixture([sale()]), false, old.revision)
    assert.throws(() => b.save(old.data, false, old.revision), /changed/)
    assert.equal(a.read().data.sales.length, 1)
  }))
test('A failed wipe keeps every prior snapshot and the primary', (t) =>
  temp((root) => {
    const store = new Store(root)
    store.save(fixture())
    store.save(fixture([sale()]))
    const files = store.list(),
      prior = store.read()
    const move = t.mock.method(fs, 'renameSync', () => {
      throw Error('disk unavailable')
    })
    try {
      assert.throws(() => store.save(blank(), true), /disk unavailable/)
    } finally {
      move.mock.restore()
    }
    assert.deepEqual(store.list(), files)
    assert.deepEqual(store.read(), prior)
    assert(!fs.readdirSync(root).some((s) => s.endsWith('.tmp')))
  }))
test('A cleanup failure reports published data and a warning', (t) =>
  temp((root) => {
    const store = new Store(root)
    store.save(fixture())
    store.save(fixture([sale()]))
    const spy = t.mock.method(fs, 'unlinkSync', () => {
      throw Error('locked')
    })
    try {
      assert.match(store.save(blank(), true).warning, /could not/)
    } finally {
      spy.mock.restore()
    }
    assert.deepEqual(store.read().data, blank())
  }))
test('Corrupt primary with no good snapshot blocks edits and preserves damaged bytes on restore', () =>
  temp((root) => {
    const store = new Store(root)
    fs.writeFileSync(store.file, 'oops')
    const snapshot = store.read()
    assert.equal(snapshot.blocked, true)
    store.save(fixture(), false, snapshot.revision)
    const file = fs.readdirSync(root).find((x) => x.startsWith('inventory.json.damaged-'))!
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), 'oops')
    assert.deepEqual(store.read().data, fixture())
  }))
test('Duplicate uses a new ID and date, preserves exact bundle price and fees, undo restores original totals', () => {
  const d = fixture([sale(3, 10000, 595)])
  const copy = repeatSale(calculate(d).sales[0], '2027-01-01')
  assert.notEqual(copy.id, d.sales[0].id)
  assert.equal(copy.date, '2027-01-01')
  const next = validate({ ...d, sales: [...d.sales, copy] })
  assert.equal(calculate(next).profit, 2 * calculate(d).profit)
  assert.deepEqual(validate({ ...next, sales: next.sales.slice(0, -1) }), d)
})
test('Preset category matching is case-insensitive, duplicates are rejected', () => {
  const d = fixture([sale()])
  d.items[0].category = 'accessories'
  assert.equal(calculate(d).groups.get('Accessories')!.revenue, 4000)
  assert.throws(() =>
    validate({
      ...d,
      items: [
        ...d.items,
        { ...d.items[0], id: 'b', name: ' BAG ', batches: [{ ...d.items[0].batches[0], id: 'batch' }] },
      ],
    }),
  )
})
test('Recovery uses net receipts, remaining estimate uses weighted prices and excludes unpriced items', () => {
  const d = fixture([sale(2, 8000, 1000)])
  const r = calculate(d)
  assert.deepEqual(recovery(r.items[0]), { paid: false, units: 1n, price: 3500 })
  assert.deepEqual(estimate(r), { covered: 8, unpriced: 0, value: 32000 })
  assert.deepEqual(estimate(calculate(fixture())), { covered: 0, unpriced: 10, value: null })
  assert.deepEqual(recovery(calculate(fixture([sale(1, 12500, 100)])).items[0]), {
    paid: true,
    surplus: 2400,
  })
  assert.deepEqual(recovery(calculate(fixture([sale(2, 0, 10)])).items[0]), { paid: false, units: null })
})
test('Excel and CSV preserve Hebrew, emoji, number formats, widths and UTF-8 BOM', async () => {
  const d = fixture([sale()])
  d.items[0].name = 'אוזניות שחורות XL 🎧'
  d.sales[0].notes = 'תשלום במזומן'
  assert.deepEqual([...Buffer.from(csv(d)).subarray(0, 3)], [239, 187, 191])
  const book = new Excel.Workbook()
  await book.xlsx.load((await xlsx(d)) as unknown as Excel.Buffer)
  const sheet = book.worksheets[2]
  assert.equal(sheet.getCell('A2').value, d.items[0].name)
  assert.equal(sheet.getCell('J2').value, d.sales[0].notes)
  assert.match(sheet.getCell('D2').numFmt, /\$/)
  assert(sheet.getColumn(1).width! >= 34)
})
test('Saved window fits a smaller or disconnected display including negative coordinates', () => {
  assert.deepEqual(
    clampWindow(
      { x: -1024, y: 0, width: 1024, height: 700 },
      { x: 2500, y: 600, width: 1300, height: 900 },
    ),
    { width: 1024, height: 700, x: -1024, y: 0, minWidth: 980, minHeight: 650 },
  )
})
test('Large data remains exact across date changes and fractional cost reallocation', () => {
  const rows = Array.from({ length: 600 }, (_, i) =>
    sale(1, 4500 + i, i % 100, 's' + i, i % 2 ? '2026-12-31' : '2027-01-01'),
  )
  const d = fixture(rows, 1200, 400)
  d.schemaVersion = 3 // Preserve the historical lifetime-average behavior.
  d.items[0].batches.push({ ...d.items[0].batches[0], id: 'restock', qty: 200, cost: 1412, extra: 7 })
  const before = calculate(validate(d))
  d.sales[0].date = '2020-01-01'
  const after = calculate(validate(d))
  assert.equal(after.cogs, after.spent)
  assert.equal(after.stock, 0)
  assert.equal(after.profit, before.profit)
  assert.deepEqual(
    after.sales.map((s) => s.cogs),
    before.sales.map((s) => s.cogs),
  )
})
