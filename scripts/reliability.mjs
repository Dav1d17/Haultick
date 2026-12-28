// Desktop integration tests. Every launch uses a new synthetic profile or its own restart.
import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'

const baseline = process.argv.includes('--baseline')
const local = process.argv.includes('--local')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haultick-reliability-'))
const profile = path.join(root, 'profile')
const out = path.resolve('.smoke', baseline ? 'before' : 'phase-a')
fs.mkdirSync(profile)
fs.mkdirSync(out, { recursive: true })
const file = path.join(profile, 'inventory.json')
const backup = path.join(root, 'Shop.json')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const date = '2026-01-01'
const data = { schemaVersion: baseline ? 3 : 4, theme: 'light', split: 0.5, currency: 'USD', low: 0,
  autoCheckUpdates: false, categories: ['Accessories'], sales: [],
  items: [{ id: 'p', name: 'Trail bag · תיק', category: 'Accessories', low: 0, batches: [
    { id: 'a', cost: 1000, qty: 1, extra: 0, date, notes: '', deliveryStatus: 'in_stock' },
    { id: 'b', cost: 3000, qty: 1, extra: 0, date, notes: '', deliveryStatus: 'on_the_way', trackingNote: '1234 5678 9012' },
  ] }] }
fs.writeFileSync(file, JSON.stringify(data))
const read = () => JSON.parse(fs.readFileSync(file))
let app, page
const errors = []
const button = name => page.getByRole('button', { name, exact: true }).first()
const press = name => ['Sell','Restock','Edit sale','Mark delivered'].includes(name)
  ? page.getByRole('button', { name: new RegExp('^' + name + ' ·') }).first().click()
  : button(name).click()
const esc = () => page.keyboard.press('Escape')
const shot = async name => {
  await sleep(300)
  await page.screenshot({ path: path.join(out, name + '.png') })
  assert(await page.evaluate(() => [...document.querySelectorAll('main,dialog[open],.modalBody,footer')].every(
    el => el.scrollWidth <= el.clientWidth + 1)), 'overflow ' + name)
}
async function launch() {
  const args = ['--user-data-dir=' + profile]
  app = await _electron.launch(local ? { args: [...args, '.'], env } : {
    args, env, executablePath: path.resolve(process.argv.slice(2).find(x => x.endsWith('.exe')) ?? 'release/win-unpacked/Haultick.exe') })
  assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
  page = await app.firstWindow()
  page.setDefaultTimeout(4500)
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()) })
  await app.evaluate(({ shell, dialog }, file) => {
    shell.openExternal = async () => { throw Error('Unexpected external link') }
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, backup)
  await page.locator('h1').waitFor()
  await page.evaluate(() => { navigator.clipboard.writeText = async value => { window.copied = value } })
}
async function stop() {
  if (app) {
    await page.evaluate(() => { window.addEventListener('beforeunload', e => e.stopImmediatePropagation(), true) }).catch(() => {})
    await app.close()
    app = null
  }
}
async function closed() {
  await page.locator('dialog').first().waitFor({ state: 'detached' })
}
const size = (width, height) => app.evaluate(({ BrowserWindow }, dims) =>
  BrowserWindow.getAllWindows()[0].setContentSize(...dims), [width, height])
const fillSale = async () => {
  await press('Sell')
  await page.getByLabel('Qty sold').fill('2')
  await page.locator('#sale-price').fill('50')
}
const discard = async () => {
  await esc()
  if (!baseline) await press('Discard changes')
  await closed()
}
try {
  await launch()
  await press('Management')
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByTitle('Switch to dark mode').click()
    for (const [width, height] of [[1320,895],[1024,700]]) {
      await size(width, height)
      await fillSale()
      if (!baseline) await page.locator('select').filter({ hasText: 'Paid in full' }).selectOption('paid')
      await page.locator('dialog .preview').scrollIntoViewIfNeeded()
      await shot(theme + '-' + width)
      if (!baseline) assert(await page.locator('footer button.primary').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
      await discard()
    }
  }
  if (!baseline) {
    await press('Restock')
    await page.getByLabel('Qty bought').fill('4')
    await page.getByLabel('Cost each ($)').fill('13.42')
    await press('On the Way')
    await page.getByLabel('Tracking / Note').fill('0012-3456-7890')
    await page.locator('textarea').fill('תיק · retain this draft')
    const scroll = () => page.locator('dialog[data-recording] .modalBody').evaluate(e => e.scrollTop)
    const position = await scroll()
    await page.mouse.click(15, 80)
    await button('Keep editing').waitFor()
    await shot('draft')
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Keep editing')
    await press('Keep editing')
    assert.equal(await scroll(), position)
    assert.equal(await page.locator('textarea').inputValue(), 'תיק · retain this draft')
    await page.waitForFunction(() => document.activeElement.tagName === 'TEXTAREA')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    await press('Keep editing')
    for (const action of ['Cancel', 'Close panel']) {
      await press(action)
      await press('Keep editing')
      assert.equal(await page.getByLabel('Tracking / Note').inputValue(), '0012-3456-7890')
    }
    await discard()
    await press('Restock')
    await page.getByLabel('Qty bought').fill('2')
    await page.getByLabel('Qty bought').fill('1')
    await esc()
    await closed()
    await page.locator('.entryMain').first().click()
    await press('Copy')
    const id = await page.evaluate(() => window.copied)
    assert.equal(id, '123456789012')
    await esc()
    await page.locator('#inventorySearch').fill(id)
    await page.locator('.entryMain').first().waitFor()
    await page.keyboard.press('Control+k')
    await page.locator('.commands input').fill(id)
    await page.locator('#command-0').click()
    await page.locator('dialog.details').waitFor()
    await esc()
    await fillSale()
    await page.getByLabel('Qty sold').fill('3')
    assert(await page.locator('dialog button[type=submit]').isDisabled())
    await press('Use 2 purchased')
    await page.locator('#sale-price').fill('50')
    assert(await button('Sell 1 and reserve 1').isDisabled())
    await page.locator('dialog select:has(option[value=paid])').selectOption('paid')
    await page.locator('dialog button[type=submit]').evaluate(el => { el.click(); el.click() })
    await closed()
    assert.equal(read().sales.length, 1)
    await press('Dashboard')
    const metrics = await page.locator('.metric').allInnerTexts()
    for (const [k, value] of [[0,40],[1,25],[2,15],[3,10]]) assert(metrics[k].includes('$' + value + '.00'))
    await shot('reserved')
    await press('Management')
    await press('Mark delivered')
    await page.getByText('Batch marked delivered').waitFor()
    assert.equal(read().sales[0].order.shipments.length, 0)
    await page.keyboard.press('Control+z')
    await page.getByText('Change undone').waitFor()
    assert.equal(read().items[0].batches[1].deliveryStatus, 'on_the_way')
    await press('Mark delivered')
    await page.getByText('Batch marked delivered').waitFor()
    await stop()
    await launch()
    await press('Management')
    await press('Edit sale')
    await page.locator('dialog select').selectOption('ship')
    await shot('fulfill')
    await press('Save changes')
    await closed()
    assert.equal(read().sales[0].order.shipments.length, 1)
    await press('Dashboard')
    const done = await page.locator('.metric').allInnerTexts()
    assert(done[2].includes('$10.00') && done[3].includes('$10.00'))
    await press('Management')
    await page.locator('.entryMain').first().click()
    await page.getByTitle('Edit purchase').first().click()
    await page.getByLabel('Cost each ($)').fill('32')
    await press('Save changes')
    await button('Apply correction').waitFor()
    await shot('correction')
    await page.locator('dialog.review button').first().click()
    assert.equal(read().items[0].batches[1].cost, 3000)
    await press('Save changes')
    await press('Apply correction')
    await page.locator('dialog[data-recording]').waitFor({state:'detached'})
    assert(await page.getByTitle('Edit purchase').first().evaluate(el => document.activeElement === el))
    await esc()
    await closed()
    assert.deepEqual(read().items[0].batches.map(b => b.cost), [1000, 3200])
    await page.keyboard.press('Control+z')
    await page.getByText('Change undone').waitFor()
    assert.equal(read().items[0].batches[1].cost, 3000)
    await press('Settings')
    await press('Export JSON')
    await page.getByText('Backup verified and saved').waitFor()
    const original = fs.readFileSync(file)
    await press('Verify backup')
    await press('Done')
    assert.deepEqual(fs.readFileSync(file), original)
    await press('Restore JSON')
    await shot('restore')
    await press('Cancel')
    assert.deepEqual(fs.readFileSync(file), original)
    await press('Restore JSON')
    await button('Replace inventory').waitFor()
    fs.writeFileSync(backup, '{}')
    await press('Replace inventory')
    await closed()
    assert.equal(read().sales[0].order.shipments.length, 1)
    assert(fs.readdirSync(path.join(profile, 'snapshots')).some(n => n.startsWith('pre-restore-')))
    await stop()
    const legacy = { ...data, schemaVersion: 3, sales: [
      { id: 's', qty: 2, total: 5000, fees: 0, itemId: 'p', date, notes: '', channel: '' }] }
    fs.writeFileSync(file, JSON.stringify(legacy))
    await launch()
    await press('Review moving average')
    await shot('migration')
    await press('Cancel')
    assert.deepEqual(read(), legacy)
    await press('Review moving average')
    await press('Apply moving average')
    await page.getByText('Moving average enabled').waitFor()
    assert.equal(read().schemaVersion, 4)
    assert.equal(read().sales[0].order.holds[0].batchId, 'b')
    await page.keyboard.press('Control+z')
    await page.getByText('Change undone').waitFor()
    assert.deepEqual(read(), legacy)
  }
  if (!baseline) {
    await press('Review moving average')
    await press('Apply moving average')
    await page.getByText('Moving average enabled').waitFor()
    await press('Management')
    await press('Restock')
    await page.getByLabel('Cost each ($)').fill('13.42')
    fs.appendFileSync(file, ' ')
    await press('Add stock')
    await page.getByText('Data changed on disk. Reopen Haultick.').waitFor()
    assert.equal(await page.getByLabel('Cost each ($)').inputValue(), '13.42')
    await discard()
  }
  if (!baseline) {
    const text = JSON.stringify({ ...data, categories: ['תיקים 🎒'] })
    const prior = fs.readFileSync(file)
    for (const n of [26214399, 26214400, 26214401]) {
      fs.writeFileSync(backup, text + ' '.repeat(n - Buffer.byteLength(text)))
      assert.equal(fs.statSync(backup).size, n)
      const readBack = page.evaluate(async () => (await window.haultick.restore()).data.categories)
      if (n > 26214400) await assert.rejects(readBack, /26214401 bytes/)
      else assert.deepEqual(await readBack, ['תיקים 🎒'])
      assert.deepEqual(fs.readFileSync(file), prior)
    }
  }
  for (const length of [10, 4860, 4900, 5000]) {
    const original = fs.readFileSync(file)
    const previous = fs.existsSync(backup) && fs.readFileSync(backup)
    const output = await page.evaluate(async len => {
      const date = '2026-01-01'
      const data = { schemaVersion: 3, theme: 'light', split: 0.5, currency: 'USD', low: 0,
        autoCheckUpdates: false, categories: ['Accessories'], items: [{ id: 'a', name: 'Sample',
          category: 'Accessories', low: 0, batches: [{ id: 'b1', cost: 100, qty: 5200, extra: 0, date, notes: '', deliveryStatus: 'in_stock' }] }],
        sales: Array.from({ length: 5200 }, (_, ix) => ({ id: 's' + ix, qty: 1, total: 250, fees: 0, itemId: 'a', date, notes: 'a'.repeat(len), channel: '' })) }
      let saved = false
      const start = performance.now()
      try {
        saved = await window.haultick.download(data, 'json')
        const mid = performance.now()
        const result = await window.haultick.restore()
        const rows = (result.data ?? result).sales
        return { saved, rows: rows.length, chars: rows.at(-1).notes.length, exportMs: Math.round(mid-start), previewMs: Math.round(performance.now()-mid) }
      } catch (e) { return { saved, error: e.message } }
    }, length)
    assert.deepEqual(fs.readFileSync(file), original)
    if (length === 5000 && !baseline) assert.deepEqual(fs.readFileSync(backup), previous)
    console.log({ length, ...output, bytes: fs.statSync(backup).size })
    if (length < 5000 && (!baseline || length !== 4900)) {
      assert.equal(output.rows, 5200)
      assert.equal(output.chars, length)
    } else if (!baseline) {
      assert.equal(output.saved, false)
      assert.match(output.error, /26214400 bytes/)
      assert.equal(JSON.parse(fs.readFileSync(backup)).sales[0].notes.length, 4900)
    }
  }
  if (!baseline) {
    const inventory = fs.readFileSync(file)
    for (const target of [26214399, 26214400, 26214401]) {
      const previous = fs.readFileSync(backup)
      const result = await page.evaluate(async target => {
        const api = window.haultick
        const { data } = await api.restore()
        data.categories = ['תיקים 🎒']
        // Fill note capacity to an exact UTF-8 size, keeping the full ledger valid.
        for (const s of data.sales) s.notes = 'a'.repeat(4900)
        let left = target - new TextEncoder().encode(JSON.stringify(data)).length
        for (const s of data.sales) {
          const n = Math.min(100, left)
          s.notes += 'b'.repeat(n)
          left -= n
          if (!left) break
        }
        if (left) throw Error('Fixture size mismatch')
        try {
          await api.download(data, 'json')
          const copy = await api.restore()
          return JSON.stringify(copy.data) === JSON.stringify(data)
        } catch (e) { return e.message }
      }, target)
      if (target <= 26214400) {
        assert.equal(result, true)
        assert.equal(fs.statSync(backup).size, target)
      } else {
        assert.match(result, /26214401 bytes/)
        assert.deepEqual(fs.readFileSync(backup), previous)
      }
      assert.deepEqual(fs.readFileSync(file), inventory)
      console.log('UTF-8 boundary', target, fs.statSync(backup).size)
    }
  }
  assert.deepEqual(errors, [])
  console.log('RELIABILITY_OK')
} catch (e) {
  if (page) console.log((await page.locator('body').innerText().catch(() => '')).slice(-1100))
  throw e
} finally {
  await stop()
  fs.rmSync(root, { recursive: true, force: true })
}
