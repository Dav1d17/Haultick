// Offline walkthrough using only temporary shops and intercepted OS actions.
import { _electron } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-phase-b-'))
const profile = path.join(root, 'isolated')
const file = path.join(profile, 'inventory.json')
const out = path.resolve('.smoke', 'phase-b')
fs.mkdirSync(out, { recursive: true })
fs.mkdirSync(profile)
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const local = process.argv.includes('--local')
const executablePath = local ? undefined : path.resolve(process.argv[2] || 'release/win-unpacked/Haultick.exe')
let app, page
const errors = []
const date = '2026-01-01'
const prefix = 'Trail bag · תיק עם רצועה ארוכה · Alpine series '
const batch = (id, qty, deliveryStatus = 'in_stock') =>
  ({ id, qty, deliveryStatus, cost: 1000, extra: 0, date, notes: '' })
const fixture = {
  schemaVersion: 4, theme: 'light', split: .5, low: 1, currency: 'USD', autoCheckUpdates: false,
  categories: ['Footwear'], sales: [],
  items: ['Blue','Green','Orange'].map((suffix,k) => ({
    id: 'p' + k, name: prefix + suffix, category: 'Footwear', low: 1,
    batches: k ? [batch('b' + k, 1)] : [batch('a', 4), batch('incoming5', 5, 'on_the_way'),
      { ...batch('incoming7', 7, 'on_the_way'), trackingNote: 'DHL: 1234567890' }],
  })),
}
const source = path.join(root, 'shop.json')
fs.writeFileSync(source, JSON.stringify(fixture))
const read = () => JSON.parse(fs.readFileSync(file))
const button = name => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
const press = name => button(name).click()
const key = name => page.keyboard.press(name)
const escape = () => key('Escape')
const shot = async name => {
  await sleep(250)
  const png = await app.evaluate(async ({BrowserWindow}) =>
    (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(png, 'base64'))
  const issues = await page.evaluate(() => [...document.querySelectorAll('main, .management section, .list, dialog, .modalBody, header, footer')]
    .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => [el.className, el.scrollWidth - el.clientWidth]))
  assert.deepEqual(issues, [], name + ' ' + JSON.stringify(issues))
}
async function contrast(theme) {
  const sample = async (selector, property = 'color') => {
    await sleep(200)
    return page.locator(selector).first().evaluate((el, prop) => {
      // Resolve Chromium's color-mix and alpha against the actual element background.
      const ctx = document.createElement('canvas').getContext('2d')
      function luminance(color) {
        ctx.fillStyle = color
        ctx.fillRect(0,0,1,1)
        const [r,g,b] = [...ctx.getImageData(0,0,1,1).data].map(c => {
          const x = c / 255
          return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4
        })
        return .2126 * r + .7152 * g + .0722 * b
      }
      const parents = []
      for (let node = el; node; node = node.parentElement) parents.unshift(node)
      const background = parents.map(node => luminance(getComputedStyle(node).backgroundColor)).at(-1)
      const foreground = luminance(getComputedStyle(el)[prop])
      return +((Math.max(background,foreground)+.05)/(Math.min(background,foreground)+.05)).toFixed(2)
    }, property)
  }
  const ratios = { primary: await sample('.heading .primary'), selected: await sample('nav .current'),
    secondary: await sample('.entry .fine') }
  await page.locator('.heading .primary').hover()
  ratios.hover = await sample('.heading .primary')
  await page.locator('.entryMain').filter({hasText:'Blue'}).first().click()
  ratios.badge = await sample('.purchaseBatch .badge.transit')
  await escape()
  await key('Control+i')
  ratios.border = await sample('input[name="low"]','borderTopColor')
  ratios.focus = await sample('dialog input:focus','outlineColor')
  await page.locator('input[name="low"]').fill('-1')
  await page.locator('input[name="low"]').press('Tab')
  ratios.error = await sample('input[name="low"]','borderTopColor')
  await escape()
  await press('Discard changes')
  console.log(theme, JSON.stringify(ratios))
  for (const [name, ratio] of Object.entries(ratios))
    assert(ratio >= (['focus','border','error'].includes(name) ? 3 : 4.5), name + ' ' + ratio)
}

async function launch() {
  const args = ['--user-data-dir=' + profile, ...(local ? ['.'] : [])]
  app = await _electron.launch({ args, executablePath, env })
  page = await app.firstWindow()
  assert.equal(await app.evaluate(({app}) => app.getPath('userData')), profile)
  page.setDefaultTimeout(5500)
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => { if (/^https?:/i.test(req.url())) errors.push(req.url()) })
  await app.evaluate(({shell, dialog}, file) => {
    shell.openExternal = async () => { throw Error('Unexpected browser request') }
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, source)
  await page.evaluate(() => { navigator.clipboard.writeText = async () => {} })
  await page.locator('h1').waitFor()
}
async function stop() {
  if (!page.isClosed()) await page.evaluate(() => { window.addEventListener('beforeunload', e => e.stopImmediatePropagation(), true) }).catch(() => {})
  const instance = app
  const fallback = setTimeout(() => instance.process().kill(), 6000)
  try { await instance.close() } finally { clearTimeout(fallback) }
  app = undefined
}
const dismiss = async () => {
  if (await page.getByTitle('Dismiss').count()) await page.getByTitle('Dismiss').click()
}
const zoom = factor => app.evaluate(({BrowserWindow}, factor) => {
  const win = BrowserWindow.getAllWindows()[0]
  win.setContentSize(1320, 895)
  win.webContents.setZoomFactor(factor)
}, factor)
try {
  await launch()
  await press('Restore backup')
  await press('Cancel')
  assert(!fs.existsSync(file))
  await press('Restore JSON')
  await press('Replace inventory')
  await page.getByText('Backup restored').waitFor()
  assert.deepEqual(read(), fixture)
  await dismiss()
  await page.locator('.metric').filter({ hasText: 'View 12 incoming' }).press('Enter')
  assert.match(await page.locator('.scope').innerText(), /1 product/)
  await press(/^Choose shipment \(2\)/)
  await shot('choose-shipment')
  await page.getByText('Receive part').first().click()
  await press('Receive')
  await page.getByText('Batch marked delivered').waitFor()
  assert.equal(read().items[0].batches[2].partial[0].qty, 1)
  await key('Control+z')
  await page.getByText('Change undone').waitFor()
  await press('Edit item')
  assert.equal(await page.getByLabel('Qty bought').count(), 0)
  await page.getByLabel('Low stock alert qty').fill('2')
  await shot('edit-item')
  await press('Save changes')
  await page.getByText('Item updated').waitFor()
  assert.deepEqual(read().items[0].batches, fixture.items[0].batches)
  await escape()
  await page.locator('.scope').click()
  await key('Control+i')
  await page.getByLabel('Cost each ($)').fill('11.23')
  await page.getByPlaceholder('Choose or type your own').fill('תיקים')
  await page.getByLabel('Low stock alert qty').fill('7')
  await page.getByLabel('Item name').fill(fixture.items[0].name)
  await shot('duplicate')
  await button('Restock existing item').press('Enter')
  await button('Use a different name').press('Enter')
  assert.equal(await page.getByLabel('Cost each ($)').inputValue(), '11.23')
  assert.equal(await page.getByLabel('Low stock alert qty').inputValue(), '7')
  assert.equal(await page.getByPlaceholder('Choose or type your own').inputValue(), 'תיקים')
  await escape()
  await press('Discard changes')
  await contrast('light')
  await dismiss()
  for (const factor of [1.25, 1.5]) {
    await app.evaluate(({BrowserWindow}, factor) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setContentSize(1024, 700)
      win.webContents.setZoomFactor(factor)
    }, factor)
    await shot('narrow-' + factor)
    await press('Inventory')
    await shot('inventory-' + factor)
    await press('Sales')
    await shot('sales-' + factor)
    await press('Overview')
    if (factor === 1.5) {
      await button('Sales Log · 0').press('Enter')
      await shot('narrow-sales')
      await key('/')
      await page.locator('#inventorySearch:focus').waitFor()
    }
  }
  await zoom(1)
  await page.getByRole('separator').waitFor()
  assert.equal(read().split, fixture.split)
  await page.locator('#inventorySearch').fill('absent')
  await shot('empty-search')
  await page.locator('#inventorySearch').fill('')
  await page.locator('.gear').click()
  await press('Remove Footwear')
  await page.getByText('Suggestion removed · Products unchanged').waitFor()
  assert(read().items.every(i => i.category === 'Footwear'))
  await dismiss()
  await page.getByText('Reassign products').click()
  await page.getByLabel('From category').selectOption('Footwear')
  await page.getByLabel('New category (blank clears it)').fill('Bags')
  await press('Review reassignment')
  assert.match(await page.locator('dialog.review').innerText(), /3 products/)
  await shot('reassign')
  await press('Apply change')
  await page.getByText('Products reassigned').waitFor()
  assert(read().items.every(i => i.category === 'Bags'))
  await escape()
  await key('Control+z')
  await page.getByText('Change undone').waitFor()
  assert(read().items.every(i => i.category === 'Footwear'))
  await dismiss()
  await press(/^Sell · .*Blue/)
  await page.locator('#sale-price').fill('7.50')
  await page.locator('dialog button[type=submit]').click()
  await page.getByText('Sale recorded').waitFor()
  await dismiss()
  await page.locator('.management section').first().locator('.entryMain').filter({hasText:'Blue'}).click()
  await press('Delete item')
  await button('Got it').waitFor()
  assert.match(await page.locator('dialog.review').innerText(), /1 sale/)
  await press('Got it')
  await escape()
  assert.equal(read().sales.length, 1)
  await page.locator('.saleActions summary').press('Enter')
  await shot('sale-actions')
  await button(/^Delete sale ·/).press('Enter')
  await press('Apply correction')
  await page.locator('.toast').filter({hasText:'Deleted'}).waitFor()
  assert.equal(read().sales.length, 0)
  await page.locator('.theme').click()
  await page.locator('.app.dark').waitFor()
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 12000 })
  await key('Control+k')
  await page.getByRole('combobox', {name:'Quick actions'}).fill('undo')
  await shot('undo')
  await key('Enter')
  await page.getByText('Change undone').waitFor()
  assert.equal(read().theme, 'dark')
  assert.equal(read().sales.length, 1)
  await dismiss()
  await contrast('dark')
  for (const factor of [1.25, 1.5, 1]) {
    await zoom(factor)
    await shot('management-' + factor)
    await key('Control+j')
    await page.getByPlaceholder('Search inventory…').fill('Trail')
    await shot('picker-' + factor)
    await key('Enter')
    await page.locator('#sale-price').fill('50')
    await page.getByLabel('Qty sold').fill('6')
    await shot('shortage-' + factor)
    await escape()
    await press('Discard changes')
  }
  const rolling = () => fs.readdirSync(path.join(profile,'snapshots')).sort()
  const recoveryFiles = rolling()
  for (let k = 0; k < 25; k++) {
    await page.locator('.theme').click()
    await page.getByTitle('Dismiss').waitFor()
    await dismiss()
  }
  assert.deepEqual(rolling(), recoveryFiles)
  assert.equal(read().theme, 'light')
  await stop()
  await launch()
  const prior = fs.readFileSync(file)
  await page.locator('.gear').click()
  await page.getByText('Recovery history', {exact:true}).click()
  await button('Preview').waitFor()
  await button('Preview').scrollIntoViewIfNeeded()
  await shot('history')
  await press('Preview')
  await press('Done')
  assert.deepEqual(fs.readFileSync(file), prior)
  await press('Restore')
  await press('Replace inventory')
  await page.getByText('Backup restored').waitFor()
  assert.equal(read().sales.length, 0)
  assert(fs.readdirSync(path.join(profile,'snapshots')).some(f => f.startsWith('pre-restore-')))
  await key('Control+k')
  assert.equal(await page.getByText('Undo last change').count(), 0)
  await escape()
  await assert.rejects(page.evaluate(() => window.haultick.restore('../inventory.json')))
  // A renderer may not substitute another validated inventory after review.
  const unchanged = fs.readFileSync(file)
  await assert.rejects(page.evaluate(async () => {
    const api = window.haultick
    const {revision} = await api.read()
    const {data} = await api.restore((await api.history())[0].id)
    return api.save({...data, low: 787}, false, revision, true)
  }), /Preview changed/)
  assert.deepEqual(fs.readFileSync(file), unchanged)
  // Slow only this isolated shop's next primary replacement.
  await app.evaluate(({app}, profile) => {
    if (app.getPath('userData') !== profile) throw Error('Unexpected profile')
    const fs = process.getBuiltinModule('fs')
    const original = fs.writeFileSync
    fs.writeFileSync = function(name, ...args) {
      if (typeof name === 'string' && name.includes('inventory.json.') && name.endsWith('.tmp')) {
        fs.writeFileSync = original
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250)
      }
      return original.call(this, name, ...args)
    }
  }, profile)
  await press('Management')
  await press(/^Sell · .*Blue/)
  await page.locator('#sale-price').fill('12')
  const start = performance.now()
  await page.locator('dialog button[type=submit]').evaluate(el => {
    el.click()
    window.haultick.action('close')
  })
  // The renderer may veto the first close while waiting for the save receipt.
  await Promise.race([page.waitForEvent('close'), page.getByText('Sale recorded').waitFor().catch(e => {
    if (!page.isClosed()) throw e
  })])
  const elapsed = Math.round(performance.now()-start)
  assert(elapsed >= 250)
  console.log('Slow save ms', elapsed, 'close deferred', !page.isClosed())
  if (!page.isClosed()) {
    assert.equal(read().sales.length, 1)
    await sleep(300)
    if (!page.isClosed()) {
      assert.equal(await page.locator('dialog.review').count(), 0)
      await page.locator('.window button').last().click()
    }
    if (!page.isClosed()) await page.waitForEvent('close', { timeout: 5000 })
  }
  app = undefined
  await launch()
  assert.equal(read().sales.length, 1)
  assert.deepEqual(errors, [])
  console.log('PHASE_B_OK')
} catch (e) {
  if (page) {
    await page.screenshot({path:path.join(out, 'failure.png')}).catch(() => {})
    console.log(errors, (await page.locator('body').innerText().catch(() => '')).slice(-500))
  }
  throw e
} finally {
  if (app) await stop()
  fs.rmSync(root, {recursive:true, force:true, maxRetries: 6})
}
