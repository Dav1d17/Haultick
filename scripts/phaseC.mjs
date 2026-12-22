import { _electron } from 'playwright'
import Excel from 'exceljs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'shop-c-'))
const profile=path.join(root,'profile')
fs.mkdirSync(profile)
const file=path.join(profile,'inventory.json')
const out=path.resolve('.smoke','phase-c')
fs.mkdirSync(out,{recursive:true})
const env={...process.env}
delete env.ELECTRON_RUN_AS_NODE
const local=process.argv.includes('--local')
const errors=[]
let app,page
const verify=async()=>assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile)
async function launch(){
  app=await _electron.launch({env,args:['--user-data-dir='+profile,...(local?['.']:[])],
    executablePath:local?undefined:path.resolve(process.argv[2])})
  await verify()
  page=await app.firstWindow()
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',q=>{if(/^https?:/.test(q.url())) errors.push(q.url())})
  await app.evaluate(({shell,BrowserWindow})=>{
    shell.openExternal=async()=>{throw Error('Unexpected browser request')}
    BrowserWindow.getAllWindows()[0].setSize(1024,700)
  })
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{}})
  await page.locator('h1').waitFor()
}
const shot=async name=>{
  await page.waitForTimeout(350)
  await page.screenshot({path:path.join(out,name+'.png')})
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('main, dialog, .list, .modalBody, footer')]
    .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className)),[])
}
const press=async name=>{
  await verify()
  await page.getByRole('button',{name,exact:true}).last().click()
}
const read=()=>JSON.parse(fs.readFileSync(file))
try {
  await launch()
  await app.close()
  const date='2026-01-01'
  const batch={id:'b',qty:1,cost:1000,extra:0,notes:'',date,deliveryStatus:'in_stock'}
  const incoming={...batch,id:'x',qty:3,deliveryStatus:'on_the_way',trackingNote:'0012 3456 7890'}
  const d={schemaVersion:4,currency:'USD',low:1,split:0.5,theme:'light',autoCheckUpdates:false,categories:[],
    items:[{id:'i',name:'Boot מגף',low:1,category:'',batches:[batch,incoming,{...incoming,id:'y',expectedDate:'2026-01-02'}]}],
    sales:[{id:'s',itemId:'i',qty:1,date,total:2500,fees:200,channel:'',notes:''}]}
  fs.writeFileSync(file,JSON.stringify(d))
  await launch()
  await page.getByLabel('Reporting period').selectOption('Today')
  await press('View movements')
  await press('Done')
  await press('Management')
  await page.locator('.chipToggle').click()
  await page.locator('#inventorySearch').fill('001234567890')
  assert.equal(await page.locator('.trackingActions').count(),2)
  await shot('shipments')
  await page.locator('.entryMain').first().click()
  await page.getByText(/Purchase y/).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.saleActions summary').click()
  await press('Returns & refunds')
  await page.getByLabel('Refund amount').fill('25')
  await press('Review adjustment')
  await shot('return-review')
  await press('Confirm adjustment')
  await page.locator('dialog.review button').first().click()
  assert.deepEqual(read(),d)
  await press('Review adjustment')
  await press('Confirm adjustment')
  await press('Upgrade and continue')
  await page.getByText('Adjustment recorded').waitFor()
  assert.equal(read().sales[0].returns[0].refund,2500)
  await press('Dashboard')
  assert.equal(await page.getByLabel('Reporting period').inputValue(),'Today')
  await shot('period')
  await press('Management')
  await page.getByTitle('Sale filters').click()
  await page.getByLabel('Date basis').selectOption('movement')
  await page.keyboard.press('Escape')
  await page.getByText(/Adjustment · -1 units/).waitFor()
  await press('Dashboard')
  await page.keyboard.press('Control+i')
  await page.getByLabel('Item name').fill('Boot מגף')
  await press('Create variant')
  await page.getByLabel('Variant label').fill('41')
  await page.getByLabel('SKU (optional)').fill('001B')
  await page.getByLabel('Cost each ($)').fill('30')
  await shot('variant')
  await press('Add item')
  await page.getByText('Item added').waitFor()
  assert.equal(read().items[1].sku,'001B')
  await app.close()
  await launch()
  await press('Management')
  await page.getByText(/1 returned/).first().click()
  await press('Correct latest adjustment')
  await page.getByLabel('Fee credit').fill('2')
  await press('Review adjustment')
  await press('Confirm adjustment')
  await page.getByText('Adjustment corrected').waitFor()
  assert.equal(read().sales[0].returns[0].credit,200)
  await page.keyboard.press('Control+z')
  await page.getByText('Change undone').waitFor()
  assert.equal(read().sales[0].returns[0].credit,0)
  await verify()
  for (const format of ['csv','xlsx','json']) {
    const dest=path.join(root,'review.'+format)
    await app.evaluate(({dialog},filePath)=>{ dialog.showSaveDialog=async()=>({canceled:false,filePath}) },dest)
    assert.equal(await page.evaluate(async format=>{
      const api=window.haultick
      return api.download((await api.read()).data,format,'Today')
    },format),true)
    if (format==='csv') assert.match(fs.readFileSync(dest,'utf8'),/001B/)
    if (format==='json') assert.deepEqual(JSON.parse(fs.readFileSync(dest)),read())
    if (format==='xlsx') {
      const book=new Excel.Workbook()
      await book.xlsx.readFile(dest)
      assert.equal(book.getWorksheet('Period').getCell('J2').value,-15)
      assert.equal(book.getWorksheet('Adjustments').getCell('G2').value,25)
    }
  }
  await page.locator('button.theme').click()
  await page.getByTitle('Dismiss').waitFor()
  await page.getByTitle('Dismiss').click()
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1320,840))
  await page.locator('.chipToggle').click()
  await shot('dark-shipments')
  await press('Dashboard')
  await shot('dark-period')
  assert.deepEqual(errors,[])
  console.log('PHASE_C_OK')
} catch(e) {
  await shot('failure').catch(()=>{})
  throw e
} finally {
  await page?.evaluate(()=>window.addEventListener('beforeunload',e=>e.stopImmediatePropagation(),true)).catch(()=>{})
  await app?.close()
  fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
}
