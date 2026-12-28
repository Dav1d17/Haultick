import assert from 'node:assert/strict'
import test from 'node:test'
import { blank, calculate, validate, type Data } from '../src/model'
import { planSale } from '../src/ledger'
import { csv } from '../desktop/export'

const date = '2026-01-01'
function shop(): Data {
  const batch = { id: 'cheap', qty: 3, cost: 1000, extra: 150, date, notes: '', deliveryStatus: 'in_stock' as const }
  return { ...blank(), schemaVersion: 6, items: [{ id: 'p', name: 'Power bank', low: 1, category: 'Electronics',
    batches: [batch, { ...batch, id: 'costly', cost: 3000, extra: 0, date:'2026-01-02' },
      { ...batch, id: 'bulk', qty: 4, cost: 4000, extra: 0, date:'2026-01-03' }] }],
    sales: [{ id: 's', itemId: 'p', date:'2026-02-01', qty: 1, total: 1600, fees: 50, channel: '', notes: '' }] }
}

test('Correct a loss by selecting the actual batch, including freight and fees', () => {
  const d = shop()
  assert.ok(calculate(d).profit < 0)
  const correction = planSale(d, { ...d.sales[0], batchId:'cheap' })
  assert.equal(correction.plan.available, 3)
  assert.equal(correction.row?.cost, 1050)
  d.sales[0] = correction.sale!
  const r = calculate(validate(JSON.parse(JSON.stringify(d))))
  assert.deepEqual([r.left, r.profit, r.stock, r.batchAvailable.get('cheap')], [9, 500, 27100, 2])
  assert.match(csv(d), /Batch cheap/)
  assert.throws(() => validate({...d, schemaVersion: 5}), /format 6/)
})

test('Reject missing, depleted, undelivered and future lots even with other stock available', () => {
  const d = shop()
  for (const change of [{batchId:'unknown'}, {batchId:'cheap',qty:4}, {batchId:'bulk',date:'2026-01-02'}]) {
    assert.match(planSale(d, {...d.sales[0], ...change}).error!, /in this batch/)
  }
  d.items[0].batches[2].deliveryStatus = 'on_the_way'
  d.sales[0].batchId = 'bulk'
  assert.throws(() => validate(d), /in this batch/)
})

test('Only unreserved partial receipts can be selected, cancellation releases the correct batch', () => {
  const d = shop()
  const [cheap] = d.items[0].batches
  cheap.deliveryStatus = 'on_the_way'
  cheap.partial = [{date:'2026-01-05',qty:2,sequence:2}]
  const s = d.sales[0]
  d.sales.unshift({...s,id:'hold',date,sequence:1,order:{holds:[{batchId:'cheap',qty:1}],paidDate:null,shipments:[]}})
  s.batchId = 'cheap'
  assert.equal(planSale(d,s).plan.available,1)
  s.qty = 2
  assert.throws(() => validate(d), /in this batch/)
  d.sales[0].order!.cancel = {date:'2026-01-10',sequence:3}
  assert.equal(calculate(validate(d)).cogs,2100)
})

test('Sellable returns restore the selected batch and damaged returns do not', () => {
  for (const disposition of ['sellable','damaged'] as const) {
    const d = shop()
    const s = d.sales[0]
    s.batchId = 'cheap'
    s.returns = [{ id:'ret',date:'2026-02-02',sequence:1,offset:0,qty:1,refund:1600,credit:0,reason:'',disposition }]
    const r = calculate(validate(d))
    assert.equal(r.batchAvailable.get('cheap'),disposition === 'sellable' ? 3 : 2)
    assert.equal(r.stock + r.cogs + r.writeOff, r.spent)
  }
})

test('Interleaved automatic and specific sales exhaust the exact cost including fractional cents', () => {
  const d = shop()
  d.items[0].batches[1].costDigit = 5
  const s = d.sales[0]
  for (const [index,batchId] of ['costly','cheap','costly',undefined,'bulk','costly',undefined,undefined,undefined].entries()) {
    d.sales.push({...s,id:'more'+index,sequence:index+1,batchId})
    const r = calculate(validate(d))
    assert.equal(r.stock + r.cogs, r.spent)
    assert.equal([...r.batchAvailable.values()].reduce((sum,n) => sum+n,0),r.left)
  }
  const r = calculate(d)
  assert.deepEqual([r.stock,r.left,r.cogs],[0,0,28152])
})
