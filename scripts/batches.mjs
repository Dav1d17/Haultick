import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'shop-batches-'))
const profile=path.join(root,'profile')
fs.mkdirSync(profile)
const file=path.join(profile,'inventory.json')
const out=path.resolve('.smoke','batches')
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
    BrowserWindow.getAllWindows()[0].setSize(1240,860)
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
  const date='2026-01-01'
  const b={id:'cheap',qty:3,cost:1000,extra:150,notes:'Winter sale',date,deliveryStatus:'in_stock'}
  const d={schemaVersion:5,currency:'USD',low:1,split:0.5,theme:'dark',autoCheckUpdates:false,categories:[],
    items:[{id:'p',name:'Power bank',low:1,category:'Electronics',batches:[
      b,{...b,id:'costly',cost:3000,extra:0,date:'2026-01-02',notes:''},
      {...b,id:'bulk',qty:4,cost:4000,extra:0,date:'2026-01-03',notes:''}]}],
    sales:[{id:'s',itemId:'p',qty:1,date:'2026-02-01',total:1600,fees:50,channel:'',notes:''}]}
  fs.writeFileSync(file,JSON.stringify(d))
  await launch()
  await press('Management')
  await press('Sales')
  await page.locator('.orderEntry .entryMain').click()
  const select=()=>page.locator('#sale-batch')
  assert.equal(await select().locator('option').count(),4)
  assert.match(await page.locator('.preview strong').innerText(),/12.65/)
  await select().selectOption('cheap')
  assert.match(await page.locator('.preview strong').innerText(),/5.00/)
  await shot('correct-sale')
  const qty=page.getByLabel('Qty sold')
  await qty.fill('4')
  assert.ok(await page.locator('dialog button[type=submit]').isDisabled())
  await qty.fill('1')
  await press('Save changes')
  await press('Upgrade and continue')
  await press('Apply correction')
  await page.getByText('Sale updated').waitFor()
  assert.equal(read().schemaVersion,6)
  assert.equal(read().sales[0].batchId,'cheap')
  await app.close()
  await launch()
  await press('Management')
  await press('Sales')
  await page.locator('.orderEntry .entryMain').click()
  assert.equal(await select().inputValue(),'cheap')
  assert.match(await page.locator('.preview strong').innerText(),/5.00/)
  await page.keyboard.press('Escape')
  await press('Inventory')
  await page.locator('.productEntry .entryMain').click()
  const shortcut=page.locator('.purchaseBatch').filter({hasText:'#cheap'}).locator('.batchSell')
  assert.match(await shortcut.innerText(),/2/)
  await shot('stock')
  await shortcut.click()
  assert.equal(await select().inputValue(),'cheap')
  await page.locator('#sale-price').fill('16.50')
  assert.match(await page.locator('.preview strong').innerText(),/6.00/)
  await press('Record sale')
  await page.getByText('Sale recorded').waitFor()
  assert.equal(read().sales[1].batchId,'cheap')
  assert.deepEqual(errors,[])
  console.log('BATCHES_OK')
} finally {
  await app?.close()
  fs.rmSync(root,{recursive:true,force:true})
}
