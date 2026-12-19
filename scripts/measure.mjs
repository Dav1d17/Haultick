// End-to-end timings on generated shops. Pass a packaged executable, optionally --baseline.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { _electron } from 'playwright'

const baseline = process.argv.includes('--baseline')
const executablePath = path.resolve(process.argv[2])
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
console.log(os.platform(), os.arch(), os.cpus()[0].model, os.cpus().length, Math.round(os.totalmem()/2**30), 'GiB')
for (const [count, rows, chars, repeats] of [[5, 20, 10, 10], [500, 2000, 10, 10], [10, 5200, 4000, 5]]) {
  const date = '2026-01-01'
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-speed-'))
  const profile = path.join(root, 'isolated')
  fs.mkdirSync(profile)
  const data = { schemaVersion: baseline ? 3 : 4, theme: 'light', split: 0.5, currency: 'USD', low: 0,
    autoCheckUpdates: false, categories: ['Bags'],
    items: Array.from({ length: count }, (_, i) => ({ id: 'p' + i, name: 'Bag ' + String(i).padStart(4,'0'),
      category: 'Bags', low: 0, batches: [{ id: 'b' + i, cost: 177, qty: 1000, extra: 31, date,
        notes: '', deliveryStatus: 'in_stock' }] })),
    sales: Array.from({ length: rows }, (_, i) => ({ id: 's' + i, qty: 1, total: 250, fees: 0, itemId: 'p'+(i%count),
      date, notes: 'a'.repeat(chars), channel: '' })) }
  fs.writeFileSync(path.join(profile, 'inventory.json'), JSON.stringify(data))
  const stats = {}
  const record = (key, start) => (stats[key] ??= []).push(Math.round(performance.now() - start))
  const start = performance.now()
  const app = await _electron.launch({ executablePath, args: ['--user-data-dir=' + profile], env })
  try {
    assert.equal(await app.evaluate(({app}) => app.getPath('userData')), profile)
    const page = await app.firstWindow()
    const button = name => page.getByRole('button',{name,exact:true}).first()
    await page.locator('.metric').first().waitFor()
    record('open', start)
    await button('Management').click()
    for (let k = 0; k < repeats; k++) {
      const name = data.items[k % count].name
      const query = page.locator('#inventorySearch')
      const s = performance.now()
      await query.fill(name)
      await page.getByTitle(name, {exact:true}).first().waitFor()
      record('search',s)
      await button('Sell').click()
      await page.locator('#sale-price').fill('7')
      const save = performance.now()
      await page.locator('dialog button[type=submit]').click()
      await page.locator('dialog').waitFor({ state: 'detached' })
      await page.getByText('Sale recorded').waitFor()
      record('save',save)
      await page.getByTitle('Dismiss').click()
      if (k < 3) {
        const theme = performance.now()
        await page.locator('button.theme').click()
        await page.getByTitle('Dismiss').waitFor()
        record('theme',theme)
        await page.getByTitle('Dismiss').click()
      }
    }
    assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'inventory.json'))).sales.length,rows+repeats)
    const pairs = Object.fromEntries(Object.entries(stats).map(([key, times]) => {
      times.sort((a,b)=>a-b)
      return [key,[times[Math.ceil(times.length/2)-1], times[Math.ceil(0.95*times.length)-1]]]
    }))
    console.log(JSON.stringify({ count, rows, chars, repeats, pairs, stats }))
  } finally {
    await app.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
}
