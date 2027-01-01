import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, calculate, id, repeatSale, validate } from '../src/model'
import { saleAmounts, saleGroup, saleLineId } from '../src/saleGroup'
import { csv } from '../desktop/export'

test('sale totals and shared fees conserve cents, including free items', () => {
  const lines = [{qty:1,price:100},{qty:2,price:900},{qty:3,price:0}]
  assert.deepEqual(saleAmounts(lines, 50).rows.map(r => r.fees), [5,45,0])
  assert.deepEqual(saleAmounts(lines, 60, 0).rows.map(r => r.fees), [10,20,30])
  for (let total = 0; total <= 500; total++) {
    const {rows} = saleAmounts(lines, 17, total)
    assert.equal(rows.reduce((n,row) => n + row.total, 0), total)
    assert.equal(rows.reduce((n,row) => n + row.fees, 0), 17)
    assert.ok(rows.every(row => row.fees >= 0 && row.total >= 0))
  }
  assert.throws(() => saleAmounts([{qty:1,price:Number.MAX_SAFE_INTEGER}, ...lines],0))
})

test('one grouped sale survives a backup round trip and keeps independent stock and returns', () => {
  const group = id(), date = '2026-10-01'
  const items = ['Hat','Coat'].map(name => ({
    id:id(), name, category:'', low:0,
    batches:[{id:id(),qty:5,date,cost:100,extra:0,deliveryStatus:'in_stock',notes:''}],
  }))
  const sales = items.map((item,k) => ({
    id:saleLineId(group,id()), itemId:item.id, date, qty:k+1, total:500, fees:20,
    notes:'',channel:'Cash',sequence:k+1,
  }))
  const data = validate(JSON.parse(JSON.stringify({...blank(),schemaVersion:5,items,sales})))
  const report = calculate(data)
  assert.deepEqual(report.items.map(i => i.left), [4,3])
  assert.equal(report.profit, 660)
  assert.equal(csv(data).split(group).length-1,4)
  assert.equal(saleGroup(repeatSale(data.sales[0]).id), undefined)
  assert.ok(report.sales.every(s => saleGroup(s.id) === group))
  data.sales[0].returns = [{id:id(), date, sequence:3, offset:0,qty:1,refund:500,credit:20,reason:'',disposition:'sellable'}]
  const adjusted = calculate(validate(data))
  assert.deepEqual(adjusted.items.map(i => i.left), [5,3])
  assert.equal(adjusted.profit,280)
})
