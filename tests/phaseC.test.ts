import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, calculate, validate, type Data } from '../src/model'
import { filterMovements, matchesInventory, periodReport, shipments } from '../src/reporting'
import { conversion } from '../src/ledger'
import { markBatchDelivered, today } from '../src/model'
import { csv,xlsx } from '../desktop/export'
import { Store } from '../desktop/store'
import { readBackup,writeBackup } from '../desktop/backup'
import Excel from 'exceljs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { InventorySession } from '../src/session'

function shop(): Data {
  const date = '2026-01-01'
  return { ...blank(), schemaVersion: 5, items: [{ id:'i', name:'Boot', category:'', low:0,
    batches:[{ id:'b', date, qty:1, notes:'', cost:1000, extra:0, deliveryStatus:'in_stock' }] }],
    sales:[{ id:'s', itemId:'i', qty:1, total:2500, fees:200, date, notes:'', channel:'' }] }
}
const adjustment = { id:'r', date:'2026-02-01', sequence:2, qty:1, offset:0, refund:2500,
  credit:0, disposition:'sellable' as const, reason:'' }

test('Returns reconcile original cost, write-offs, fee credits and cash', () => {
  const d = shop()
  assert.equal(calculate(d).profit,1300)
  for (const [a,stock,loss,damage] of [
    [adjustment,1000,200,0],
    [{...adjustment,credit:200},1000,0,0],
    [{...adjustment,disposition:'damaged'},0,1200,1000],
    [{...adjustment,qty:0,disposition:'refund',refund:500},0,-800,0],
  ] as const) {
    d.sales[0].returns=[a]
    const r=calculate(validate(JSON.parse(JSON.stringify(d))))
    assert.deepEqual([r.stock,r.profit,r.writeOff,r.net],[stock,0-loss,damage,1300-a.refund+a.credit])
    assert.equal(r.months.get('2026-01')?.profit,1300)
  }
})

test('Cross-month fulfillment, cash on collection, FIFO cost reversal and local periods', () => {
  const d=shop(), s=d.sales[0], batches=d.items[0].batches
  batches.push({...batches[0],id:'second',cost:3000,deliveryStatus:'on_the_way'})
  Object.assign(s,{qty:2,total:5000,fees:0,order:{holds:[{batchId:'second',qty:1}],shipments:[],paidDate:s.date}})
  const january=calculate(validate(d))
  assert.deepEqual([january.advance,january.left,january.net,january.inTransitValue],[2500,0,1000,3000])
  const next=markBatchDelivered(d,'i','second','2026-02-01')
  assert.equal(calculate(next).ready,1)
  next.sales[0].order!.shipments.push({qty:1,date:'2026-02-01',sequence:3})
  const full=calculate(validate(next))
  assert.equal(full.profit,1000)
  for (const [month,cogs,profit] of [['01',1000,1500],['02',3000,-500]] as const) {
    const p=periodReport(full,'This month','2026-'+month+'-10')
    assert.deepEqual([p.cogs,p.revenue,p.profit,p.net,p.ordered,p.movements[0].orderDate],
      [cogs,2500,profit,1000,month==='01'?2:0,s.date])
  }
  next.sales[0].returns=[{...adjustment,date:'2026-03-01',sequence:4}]
  const result=calculate(validate(next))
  assert.equal(result.stock,1000)
  assert.equal(periodReport(result,'Today','2026-03-01').profit,-1500)
  assert.equal(periodReport(result,'This year','2027-01-01').margin,null)
  assert.equal(periodReport(result,'All time','2027-01-01').profit,result.profit)
  assert.equal(today(new Date(2024,1,29,0,0)),'2024-02-29')
  assert.equal(today(new Date(2024,11,31,24,0)),'2025-01-01')
})

test('Cumulative cents, duplicate units, over-credit, wrong order, and over-refund', () => {
  const d=shop(), s=d.sales[0]
  Object.assign(d.items[0].batches[0],{qty:3,cost:333,extra:1})
  Object.assign(s,{total:1000,fees:100,qty:3})
  s.returns=[333,334,333].map((refund,k) => ({...adjustment,id:'r'+k,offset:k,sequence:k+2,refund,credit:refund-300}))
  const r=calculate(validate(d))
  assert.deepEqual(r.sales[0].movements.map(m => m.cogs),[1000,-333,-334,-333])
  assert.deepEqual([r.net,r.stock,r.profit,r.revenue,r.fees],[-1000,1000,0,0,0])
  for (const patch of [{credit:34},{refund:334},{qty:2},{offset:1},{sequence:3},{date:'2025-12-31'}]) {
    const bad=structuredClone(d)
    Object.assign(bad.sales[0].returns![2],patch)
    assert.throws(()=>validate(bad))
  }
})

test('Replacement and return recreate a $40 pool and a $20 next sale cost',()=>{
  const d=shop(), batches=d.items[0].batches
  batches.push({...batches[0],cost:3000,id:'later',date:'2026-01-02'})
  d.sales[0].returns=[adjustment]
  assert.equal(calculate(validate(d)).stock,4000)
  d.sales.push({...d.sales[0],id:'resale',returns:undefined,date:'2026-02-02'})
  assert.equal(calculate(validate(d)).sales[1].cogs,2000)
})

test('Movement search includes the return date and respects the filtered orders', () => {
  const d = shop()
  d.sales[0].returns = [adjustment]
  const r = calculate(validate(d))
  const report = periodReport(r,'All time',adjustment.date)
  const search = (q: string, sales = r.sales) =>
    filterMovements(report,sales,q,date => date === adjustment.date ? '1 Feb 2026' : '1 Jan 2026',
      s => s.name.toLowerCase().includes(q)).map(m => m.date)
  assert.deepEqual(search('2026-02-01'),[adjustment.date])
  assert.deepEqual(search('feb'),[adjustment.date])
  assert.deepEqual(search('boot'),[d.sales[0].date,adjustment.date])
  assert.deepEqual(search('feb',[]),[])
})

test('Incoming search distinguishes product matches from tracking on individual batches', () => {
  const d = shop(), [delivered] = d.items[0].batches
  delivered.trackingNote = 'old parcel'
  const pending = {...delivered, deliveryStatus:'on_the_way' as const}
  d.items[0].batches.push({...pending,id:'a',trackingNote:'boot parcel'}, {...pending,id:'z',trackingNote:'later'})
  const items = calculate(validate(d)).items
  const ids = (q: string) => shipments(items,delivered.date,q).map(row => row.batch.id)
  assert.deepEqual(ids('Boot'),['a','z'])
  assert.deepEqual(ids('parcel'),['a'])
  assert.deepEqual(ids('old'),[])
  assert.equal(matchesInventory(items[0],'old',true),false)
  assert.equal(matchesInventory(items[0],'old',false),true)
})

test('Shared tracking and variant identity survive edits, partial receipt and JSON',t=>{
  const d=shop(), item=d.items[0]
  Object.assign(item,{sku:'001A',variant:'40'})
  const pending={...item.batches[0],qty:4,deliveryStatus:'on_the_way' as const,trackingNote:'0012 3456 7890'}
  item.batches.push({...pending,id:'z'}, {...pending,id:'a',expectedDate:'2026-01-02'})
  d.items.push({...item,id:'j',sku:'001B',variant:'41',low:8,batches:[{...pending,id:'c',expectedDate:'2026-01-02'}]})
  const rows=(d:Data)=>shipments(calculate(validate(d)).items,'2026-01-02','001234567890')
  assert.deepEqual(rows(d).map(x=>[x.batch.id,x.state]),[['a','Due today'],['c','Due today'],['z','No date']])
  const partial=markBatchDelivered(d,'j','c','2026-01-02',1)
  assert.equal(rows(partial)[1].qty,3)
  assert.equal(rows(markBatchDelivered(partial,'j','c','2026-01-02')).length,2)
  assert.equal(rows(d)[1].qty,4)
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'variant-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const file=path.join(root,'demo.json')
  partial.items[1].name='Renamed'
  writeBackup(file,partial)
  assert.deepEqual(readBackup(file).data,validate(partial))
  d.items[1].sku=' 001a '
  assert.throws(()=>validate(d),/SKU/)
  d.items[1].sku=undefined
  d.items[1].variant='40'
  assert.throws(()=>validate(d),/Duplicate/)
})

test('Verified format checkpoint, stale write, linked deletion, rollback and restart',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'upgrade-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const store=new Store(root), d=shop()
  d.schemaVersion=4
  const saved=store.save(d)
  const original=fs.readFileSync(store.file)
  d.sales[0].returns=[adjustment]
  assert.throws(()=>store.save(d),/format 5/)
  d.schemaVersion=5
  assert.equal(conversion(d),d)
  store.save(d,false,saved.revision)
  const file=fs.readdirSync(store.folder).find(x=>x.startsWith('pre-migration-v4-'))!
  assert.deepEqual(fs.readFileSync(path.join(store.folder,file)),original)
  assert.throws(()=>store.save(d,false,saved.revision),/changed/)
  assert.throws(()=>store.save({...d,sales:[]}),/delete/)
  assert.equal(calculate(new Store(root).read().data).profit,-200)
  store.save(JSON.parse(original.toString()),false,undefined,true)
  assert.deepEqual(fs.readFileSync(store.file),original)
})

test('Reports include numeric reversals and literal reasons, SKU and order links',async()=>{
  const d=shop()
  d.items[0].sku='=123'
  d.sales[0].returns=[{...adjustment,reason:'=SUM(2)'}]
  const text=csv(d,'All time')
  assert.match(text,/'=SUM/)
  assert.match(text,/'=123/)
  const book=new Excel.Workbook()
  await book.xlsx.load(await xlsx(d,'All time') as unknown as Excel.Buffer)
  assert.equal(book.getWorksheet('Period')!.getCell('J2').value,-2)
  assert.equal(book.getWorksheet('Period')!.getCell('F4').value,-25)
  assert.equal(book.getWorksheet('Adjustments')!.getCell('I2').value,'=SUM(2)')
  assert.equal(book.getWorksheet('Adjustments')!.getCell('A2').value,'s')
})

test('A failed replacement leaves format 4 usable and retry creates one refund', async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'interruption-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const store=new Store(root), original=shop()
  original.schemaVersion=4
  store.save(original)
  const bytes=fs.readFileSync(store.file)
  const replacement=shop()
  replacement.sales[0].returns=[adjustment]
  const rename=fs.renameSync
  const stub=t.mock.method(fs,'renameSync',(src:fs.PathLike,dest:fs.PathLike)=>{
    if (dest===store.file) throw Error('simulated storage failure')
    rename(src,dest)
  })
  assert.throws(()=>store.save(replacement),/simulated storage/)
  stub.mock.restore()
  assert.deepEqual(fs.readFileSync(store.file),bytes)
  assert.equal(new Store(root).read().data.schemaVersion,4)
  const session=new InventorySession(store.read(),{
    restore:async()=>null,
    save:async(d,w,rev,restore)=>{await new Promise(resolve=>setTimeout(resolve,15));return store.save(d,w,rev,restore)},
  })
  const first=session.save(0,replacement,'edit')
  await assert.rejects(session.save(0,replacement,'edit'),/Still saving/)
  await assert.rejects(session.save(0,original,'restore'),/Still saving/)
  const undo=session.save(0,original,'undo')
  assert.equal((await first)?.data.sales[0].returns?.length,1)
  await undo
  assert.deepEqual(fs.readFileSync(store.file),bytes)
  assert.equal(fs.readdirSync(store.folder).filter(x=>x.startsWith('pre-migration-v4')).length,1)
})

test('Open reservations, unpaid units and cancelled balance are ineligible',()=>{
  const d=shop(),s=d.sales[0]
  d.items[0].batches.push({...d.items[0].batches[0],id:'waiting',deliveryStatus:'on_the_way'})
  s.qty=2
  s.order={paidDate:s.date,holds:[{batchId:'waiting',qty:1}],shipments:[]}
  s.returns=[{...adjustment,refund:1250}]
  assert.throws(()=>validate(d),/reservations/)
  s.order.cancel={date:'2026-01-10',sequence:1}
  s.order.paidDate=null
  assert.throws(()=>validate(d),/payment/)
  s.order.paidDate=s.date
  assert.equal(calculate(validate(d)).sales[0].refund,2500)
  s.returns[0].refund++
  assert.throws(()=>validate(d),/refundable/)
})

test('Changing a sales price after a return is blocked and theme changes keep recovery points',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'linked-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const store=new Store(root),d=shop()
  d.sales[0].returns=[adjustment]
  store.save(d)
  const before=fs.readdirSync(store.folder)
  store.save({...d,theme:'dark'})
  assert.deepEqual(fs.readdirSync(store.folder),before)
  d.sales[0].total++
  assert.throws(()=>store.save(d),/original sale/)
})
