import assert from 'node:assert/strict'
import test from 'node:test'
import { blank, calculate, markBatchDelivered, validate, type Data } from '../src/model'

const jan = '2026-01-01', feb = '2026-02-01', mar = '2026-03-01'
function shop(): Data {
  const b = { id: 'a', qty: 1, cost: 1000, extra: 0, date: jan, notes: '' }
  return { ...blank(), items: [{ id: 'p', name: 'Bag', category: '', low: 0,
    batches: [{ ...b, deliveryStatus: 'in_stock' }, { ...b, id: 'b', cost: 3000, deliveryStatus: 'on_the_way' }],
  }], sales: [{ id: 's', itemId: 'p', date: feb, qty: 2, total: 5000, fees: 0, channel: '', notes: '' }] }
}

test('Mixed demand cannot book unsupported COGS as an ordinary sale', () => {
  assert.throws(() => validate(shop()), /available/)
})

test('March replacement does not reprice January inventory sold in February', () => {
  const d = shop()
  Object.assign(d.sales[0], { qty: 1, total: 2500 })
  const r = calculate(markBatchDelivered(d, 'p', 'b', mar))
  assert.deepEqual([r.profit, r.stock], [1500, 3000])
})

import { conversion, nextSequence, planSale } from '../src/ledger'
import { trackingMatches } from '../src/tracking'
import { csv, xlsx } from '../desktop/export'
import Excel from 'exceljs'

function reserve(d = shop(), paid = true) {
  const result = planSale(d, d.sales[0])
  assert(result.sale?.order, result.error)
  if (!paid) result.sale.order.paidDate = null
  d.sales[0] = result.sale
  return validate(d)
}
function report(d: Data) {
  const r = calculate(validate(JSON.parse(JSON.stringify(d))))
  for (const i of r.items) {
    assert.equal(i.cogs + i.stock + i.inTransitValue, i.spent)
    assert.equal(i.physical - i.ready, i.left)
    assert(i.left >= 0)
  }
  assert.equal([...r.months.values()].reduce((n, m) => n + m.profit, 0), r.profit)
  return r
}
for (const [price, cost] of [[5000, 3000], [2500, 3000], [5000, 1000]]) {
  test('Paid split ' + price + ' with replacement cost ' + cost + ' reconciles at each step', () => {
    const d = shop()
    d.sales[0].total = price
    d.items[0].batches[1].cost = cost
    const order = reserve(d)
    const a = report(order)
    assert.deepEqual([a.left, a.cogs, a.inTransitValue, a.revenue, a.advance, a.profit, a.net],
      [0, 1000, cost, price / 2, price / 2, price / 2 - 1000, price - cost - 1000])
    const delivered = markBatchDelivered(order, 'p', 'b', mar)
    const b = report(delivered)
    assert.deepEqual([b.stock, b.left, b.ready, b.reserved, b.cogs, b.net], [cost, 0, 1, 1, 1000, a.net])
    delivered.sales[0].order!.shipments.push({ date: mar, qty: 1, sequence: nextSequence(delivered) })
    const c = report(delivered)
    assert.deepEqual([c.cogs, c.revenue, c.profit, c.advance, c.net], [cost + 1000, price, a.net, 0, a.net])
    assert.equal(c.months.get('2026-02')!.profit, a.profit)
    assert.equal(c.months.get('2026-03')!.profit, price / 2 - cost)
  })
}

test('Unpaid pure preorder, two batches, partial receiving, settlement and exact bundle fees', () => {
  let d = shop()
  const batches = d.items[0].batches
  batches[0].deliveryStatus = 'on_the_way'
  Object.assign(batches[1], { qty: 2, extra: 1 })
  Object.assign(d.sales[0], { total: 1000, fees: 100, qty: 3 })
  d = reserve(d, false)
  assert.equal(d.sales[0].order!.holds.length, 2)
  assert.deepEqual([report(d).net, report(d).due, report(d).profit], [-7001, 1000, 0])
  for (const id of ['b', 'a', 'b']) {
    d = markBatchDelivered(d, 'p', id, mar, 1)
    assert.equal(report(d).ready, 1)
    d.sales[0].order!.shipments.push({ date: mar, qty: 1, sequence: nextSequence(d) })
    assert.equal(report(d).ready, 0)
  }
  const a = report(d)
  assert.deepEqual(a.sales[0].movements.map(m => [m.revenue, m.fees]), [[333,33],[334,34],[333,33]])
  assert.deepEqual([a.net, a.cogs, a.profit, a.due], [-7001, 7001, -6101, 1000])
  d.sales[0].order!.paidDate = mar
  assert.deepEqual([report(d).net, report(d).due], [-6101, 0])
})

test('Invalid sales, fulfillment, receipt, cancellation and duplicate reservations fail closed', () => {
  const d = reserve()
  const s = d.sales[0]
  assert.throws(() => validate({ ...d, sales: [s, { ...s, id: 'other' }] }), /incoming/)
  assert.throws(() => validate({ ...d, sales: [s, s] }), /Duplicate/)
  assert.throws(() => markBatchDelivered(d, 'p', 'b', mar, 2))
  assert.throws(() => validate({ ...d, schemaVersion: 3 }), /schema 4/)
  const excess = planSale(shop(), { ...shop().sales[0], qty: 3 })
  assert.match(excess.error!, /1 unmatched/)
  s.order!.shipments.push({ date: mar, qty: 1 })
  assert.throws(() => validate(d), /received/)
  s.order!.shipments = []
  s.order!.cancel = { date: jan }
  assert.throws(() => validate(d), /predates/)
  s.order!.cancel = { date: mar }
  const a = report(d)
  assert.deepEqual([a.reserved, a.net, a.sales[0].refund], [0, -1500, 2500])
  assert.equal(report(markBatchDelivered(d, 'p', 'b', mar)).left, 1)
  assert.equal(report({ ...d, sales: [] }).left, 1)
})

test('Same day sequence, reorder, shipping correction and impossible backdate', () => {
  const d = shop()
  Object.assign(d.sales[0], { qty: 1, sequence: 1, date: jan })
  const delivered = markBatchDelivered(d, 'p', 'b', jan)
  assert.equal(report(delivered).cogs, 1000)
  delivered.items[0].batches.reverse()
  assert.equal(report(delivered).cogs, 1000)
  delivered.items[0].batches[1].extra = 17
  assert.equal(report(delivered).cogs, 1017)
  delivered.sales[0].date = '2024-02-29'
  assert.throws(() => validate(delivered), /available/)
})

test('Legacy comparison is isolated, idempotent and flags sales awaiting a purchase', () => {
  const d = shop()
  d.schemaVersion = 3
  const bytes = JSON.stringify(d)
  const old = calculate(d)
  assert.equal(old.cogs + old.inTransitValue, 5000)
  assert(old.sales[0].review)
  assert.match(csv(d), /Pending cost/)
  const next = conversion(d)
  assert.equal(JSON.stringify(d), bytes)
  assert.equal(report(next).advance, 2500)
  assert.deepEqual(conversion(next), next)
  d.sales[0].qty++
  assert.throws(() => conversion(d), /unmatched/)
})

test('Moving average pools and cumulative rounding survive complete sell-through', () => {
  for (let n = 1; n < 65; n++) {
    const d = shop()
    d.items[0].batches[0].qty = n
    d.items[0].batches[0].extra = n + 17
    d.sales = Array.from({ length: n }, (_, k) => ({ ...d.sales[0], id: 's' + k, sequence: k + 1, qty: 1, total: 0 }))
    const r = report(d)
    assert.equal(r.profit, -1001 * n - 17)
    assert.equal(r.stock, 0)
  }
})

test('CSV and workbook explain paid vs earned and show fulfillment details', async () => {
  const d = reserve()
  assert.match(csv(d), /"25.00","0.00","10.00","15.00"/)
  const book = new Excel.Workbook()
  await book.xlsx.load(await xlsx(d) as unknown as Excel.Buffer)
  const sheet = book.getWorksheet('Sales')!
  assert.deepEqual(['D2','F2','G2','P2','Q2'].map(c => sheet.getCell(c).value), [25,10,15,50,25])
  assert.equal(book.getWorksheet('Fulfillments')!.getCell('G2').value, 15)
})

test('Literal and normalized tracking text match all copies without dropping leading zeros', () => {
  const notes = ['DHL: 0012 3456 7890', '0012-3456-7890', 'משלוח חיפה', 'tba123456789012']
  assert.equal(notes.filter(n => trackingMatches(n, '001234567890')).length, 2)
  assert(trackingMatches(notes[2], 'חיפה'))
  assert(trackingMatches(notes[3], 'TBA123456789012'))
  assert(trackingMatches(notes[0], 'dhl: 0012'))
  assert(!trackingMatches(notes[1], '0001234567890'))
})

test('Same-day collection after an unpaid cancellation never fabricates a refund', () => {
  const d = reserve(shop(), false)
  const o = d.sales[0].order!
  o.cancel = { date: mar }
  assert.deepEqual([report(d).due, report(d).collected, report(d).left], [2500, 0, 0])
  o.paidDate = mar
  o.settledAfterCancel = true
  assert.deepEqual([report(d).due, report(d).collected, report(d).sales[0].refund], [0, 2500, 0])
})

test('Reserved on-hand units cannot be sold again, and release restores availability', () => {
  const d = markBatchDelivered(reserve(), 'p', 'b', mar)
  const attempt = { ...shop().sales[0], id: 'second', qty: 1, date: mar, sequence: nextSequence(d) }
  assert.throws(() => validate({ ...d, sales: [...d.sales, attempt] }), /available/)
  d.sales[0].order!.cancel = { date: mar, sequence: attempt.sequence }
  assert.equal(report(d).left, 1)
  assert.equal(report({ ...d, sales: [...d.sales, { ...attempt, sequence: nextSequence(d) }] }).left, 0)
})

test('Ordinary sale after a partial sell-through uses only cost left in the pool', () => {
  const d = shop()
  d.sales[0].qty = 1
  d.items[0].batches[0].qty = 2
  const restocked = markBatchDelivered(d, 'p', 'b', mar)
  restocked.sales.push({ ...d.sales[0], id: 'later', date: mar, sequence: nextSequence(restocked) })
  assert.deepEqual(report(restocked).sales.map(s => s.cogs), [1000,2000])
  assert.equal(report(restocked).stock, 2000)
})
