import { _electron } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const outDir = path.resolve('.smoke', 'v1')
fs.mkdirSync(outDir, { recursive: true })
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'haultick-smoke-'))
const profile = path.join(work, 'profile')
fs.mkdirSync(profile, { recursive: true })

const cleanEnv = { ...process.env }
delete cleanEnv.ELECTRON_RUN_AS_NODE

const localMode = process.argv.includes('--local')
const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const exePath = positional[0]
  ? path.resolve(positional[0])
  : path.resolve('release/win-unpacked/Haultick.exe')
const expectedVersion = positional[1] || JSON.parse(fs.readFileSync('package.json', 'utf8')).version

const errors = []
let app, page

async function launch(userDataDir = profile) {
  app = await _electron.launch(
    localMode
      ? { args: ['--user-data-dir=' + userDataDir, '.'], env: cleanEnv }
      : {
          executablePath: exePath,
          args: ['--user-data-dir=' + userDataDir],
          env: cleanEnv,
        },
  )
  page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.type() + ': ' + m.text())
  })
  const actualUserData = await app.evaluate(({ app }) => app.getPath('userData'))
  assert.equal(fs.realpathSync(actualUserData), fs.realpathSync(userDataDir))
  await page.locator('h1').waitFor()
}

async function closeApp() {
  if (app) {
    await app.close()
    app = null
  }
}

async function aligned() {
  const failures = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.metric')].map((e) => e.getBoundingClientRect())
    const chart = [...document.querySelectorAll('.chart')].map((e) => e.getBoundingClientRect())
    const issues = []
    if (cards.length !== 8 || chart.length < 2) return ['missing cards/charts']
    for (const line of [cards.slice(0, 4), cards.slice(4)]) {
      for (const [a, b] of [
        [line[0].left, chart[0].left],
        [line[1].right, chart[0].right],
        [line[2].left, chart[1].left],
        [line[3].right, chart[1].right],
      ]) {
        if (Math.abs(a - b) > 0.75) issues.push(`align ${a} vs ${b}`)
      }
      for (const card of line) {
        if (Math.abs(card.height - cards[0].height) > 0.75)
          issues.push(`row height ${card.height} vs ${cards[0].height}`)
      }
    }
    for (const el of document.querySelectorAll('.metric strong,.metric span,.chartHead')) {
      if (el.scrollWidth > el.clientWidth + 1) issues.push('overflow: ' + el.innerText)
    }
    return issues
  })
  assert.deepEqual(failures, [])
}

async function shot(name) {
  await page.evaluate(() => document.fonts.ready)
  await sleep(250)
  await page.screenshot({ path: path.join(outDir, name + '.png') })
  const overflowX = await page.locator('main').evaluate((e) => e.scrollWidth > e.clientWidth + 1)
  assert.equal(overflowX, false, `Horizontal overflow in ${name}`)
}

const button = (name) => page.getByRole('button', { name, exact: true })
const dialogButton = (name) => page.locator('dialog').getByRole('button', { name, exact: true })
const field = (name) => page.getByLabel(name, { exact: true })
const dismiss = async () => {
  if (await page.getByTitle('Dismiss').count()) await page.getByTitle('Dismiss').click()
}

try {
  // 1. Blank first launch (Light)
  await launch(profile)
  await button('Add your first item').waitFor()
  assert.equal(fs.existsSync(path.join(profile, 'inventory.json')), false)
  assert.equal(await page.locator('.metric,.chart').count(), 0)
  await shot('01-empty-light-dashboard')
  await button('Management').click()
  await page.getByText('Add an inventory item first', { exact: false }).waitFor()
  await shot('02-empty-light-management')

  // Check Settings live version, currency combobox, updater UI & security/CSP
  await page.getByTitle(/^Settings/).click()
  const verText = await page.getByTestId('app-version').textContent()
  assert.equal(verText?.trim(), 'Haultick v' + expectedVersion)
  await page.getByText('100% local — no cloud, no tracking').waitFor()
  await page.getByTestId('update-panel').waitFor()

  // Search Top-30 currency combobox (starts at USD default -> select JPY -> switch back to USD)
  const currencyInput = page.locator('#currency')
  assert.equal(await currencyInput.inputValue(), 'USD — US Dollar ($)')
  await currencyInput.click()
  await currencyInput.fill('JPY')
  await page.locator('#currency-opt-JPY').click()
  await page.getByText('Display currency set to JPY', { exact: false }).waitFor()
  await dismiss()
  await currencyInput.click()
  await currencyInput.fill('USD')
  await page.locator('#currency-opt-USD').click()
  await dismiss()

  // Verify security prefs & strict CSP
  const sec = await app.evaluate(({ BrowserWindow }) => {
    const p = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()
    return { sandbox: p.sandbox, contextIsolation: p.contextIsolation, nodeIntegration: p.nodeIntegration }
  })
  assert.deepEqual(sec, { sandbox: true, contextIsolation: true, nodeIntegration: false })
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  assert(csp.includes("default-src 'none'"))
  assert(csp.includes("script-src 'self'"))
  assert(csp.includes("connect-src 'none'"))
  assert(!csp.includes('unsafe-eval'))

  // 2. Sample changes must stay in memory. Keep the real typed wipe test below.
  await page.keyboard.press('Escape')
  await button('Dashboard').click()
  const primary = path.join(profile, 'inventory.json')
  const beforeSample = fs.readFileSync(primary)
  const snapshots = () => fs.readdirSync(path.join(profile, 'snapshots'))
  const beforePoints = snapshots()
  await button('Try sample inventory').click()
  await aligned()
  await shot('sample')
  await button('Management').click()
  await shot('overview')
  await button('Inventory').click()
  await shot('inventory')
  await page.locator('.quickFilters button').filter({ hasText: 'Low Stock' }).click()
  assert.equal(await page.locator('.productEntry:visible').count(), 2)
  await page.locator('.quickFilters button').first().click()
  await page.getByLabel('Filter by category').selectOption('Electronics')
  assert.equal(await page.locator('.productEntry:visible').count(), 2)
  await button('Sales').click()
  await shot('sales')
  await page.keyboard.press('/')
  await page.locator('#salesSearch:focus').waitFor()
  await page.locator('#salesSearch').fill('Wireless')
  await button('Inventory').click()
  assert.equal(await page.getByLabel('Filter by category').inputValue(), 'Electronics')
  await page.getByLabel('Filter by category').selectOption('')
  await button('Overview').click()
  assert.equal(await page.locator('#salesSearch').inputValue(), 'Wireless')
  await page.locator('#salesSearch').fill('')
  await page.getByRole('button', { name: /^Sell · Wireless earbuds/ }).click()
  await page.locator('#sale-price').fill('12')
  await page.locator('dialog button[type=submit]').click()
  await page.getByText('Sale recorded').waitFor()
  await button('Record sale').first().click()
  const dialog = page.locator('dialog[open]')
  const lines = dialog.locator('.saleLine')
  const pick = async name => {
    const field = lines.last().getByRole('combobox').first()
    await field.fill(name)
    await field.press('Enter')
  }
  await pick('Canvas tote')
  await dialog.locator('#sale-price').fill('12')
  await dialog.getByText('Add item', { exact: false }).click()
  await pick('Desk lamp')
  await lines.last().locator('[name=qty]').fill('99')
  await lines.last().getByText('Per unit', { exact: true }).click()
  await lines.last().locator('[id^=sale-price]').fill('20.555')
  assert(await dialog.locator('[type=submit]').isDisabled())
  await lines.last().locator('[name=qty]').fill('2')
  assert.match(await dialog.locator('.preview').innerText(), /53.11/)
  await dialog.getByText('Sale total', {exact:true}).click()
  await dialog.locator('#sale-total').fill('50')
  await dialog.locator('.fees input').fill('1')
  await shot('combined')
  assert.match(await lines.first().innerText(), /16.67/)
  assert.match(await lines.last().innerText(), /33.33/)
  await dialog.getByText('By item', {exact:true}).click()
  assert.match(await dialog.locator('.preview').innerText(), /53.11/)
  await dialog.getByText('Sale total', {exact:true}).click()
  await dialog.locator('[type=submit]').click()
  await page.locator('.saleLink').first().click()
  assert.equal(await page.locator('.orderEntry').count(), 2)
  await page.locator('#salesSearch').fill('')
  await page.locator('.gear').click()
  assert.equal(await page.getByText('Danger zone').count(), 0)
  assert.equal(await button('Restore JSON').count(), 0)
  await page.keyboard.press('Escape')
  await button('Management').click()
  await page.locator('.chipToggle').click()
  assert((await page.locator('.management section').first().locator('.entry').count()) >= 2)
  await page.locator('.chipToggle').click()

  await button('Exit sample').click()
  await button('Add your first item').waitFor()
  assert.deepEqual(fs.readFileSync(primary), beforeSample)
  assert.deepEqual(snapshots(), beforePoints)
  await closeApp()
  await launch()
  await button('Add your first item').waitFor()
  await page.keyboard.press('Control+k')
  assert.equal(await page.getByText('Undo last change').count(), 0)
  await page.keyboard.press('Escape')
  await page.getByTitle(/^Settings/).click()
  await page.getByText('Danger zone').click()
  await button('Wipe all data').click()
  await page.getByPlaceholder('Type WIPE to confirm').fill('WIPE')
  await button('Permanently wipe data').click()
  await button('Add your first item').waitFor()
  await dismiss()

  // 3. Full On the Way workflow: Add -> Filter -> Search Tracking -> 1-click Deliver -> Undo -> 2nd batch opens drawer
  await button('Add your first item').click()
  await field('Item name').fill('אוזניות Pro Max')
  await field('Qty bought').fill('2')
  const cost = field('Cost each ($)')
  await cost.pressSequentially('26.2859')
  assert.equal(await cost.inputValue(), '26.285')
  await page.locator('dialog').getByText('$52.57', { exact: true }).waitFor()
  await page.locator('dialog[open]').screenshot({ path: path.join(outDir, 'purchase-precision.png') })
  await field('Shipping / Extra ($)').fill('0.0019')
  assert.equal(await field('Shipping / Extra ($)').inputValue(), '0.001')
  await field('Shipping / Extra ($)').fill('')
  await field('Qty bought').fill('5')
  await field('Cost each ($)').fill('80')
  await dialogButton('On the Way').click()
  await field('Expected date').fill('2026-12-28')
  // Exercise the real preload and main process, stopping at the OS boundary.
  const requests = []
  page.on('request', (request) => {
    if (/^https?:/i.test(request.url())) requests.push(request.url())
  })
  await app.evaluate(({ shell }) => {
    globalThis.opened = []
    shell.openExternal = async (url) => { globalThis.opened.push(url) }
  })
  const opened = () => app.evaluate(() => globalThis.opened)
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (value) => { window.copied = value }
  })
  const tracking = field('Tracking / Note')
  const carrier = field('Tracking carrier')
  await tracking.fill('הערה פרטית 1234567890')
  assert.equal(await dialogButton('Track Package').count(), 0)
  await tracking.fill('1234 5678 9012')
  assert.equal(await carrier.locator('option:checked').innerText(), 'Auto · FedEx')
  await carrier.selectOption('DHL')
  await dialogButton('Copy').click()
  await page.waitForFunction(() => window.copied === '123456789012')
  assert.deepEqual(await opened(), [])
  await dialogButton('Track Package').click()
  await shot('tracking-form')
  assert.deepEqual(await opened(), ['https://www.dhl.com/global-en/home/tracking.html?tracking-id=123456789012'])
  await dialogButton('Add item').click()
  await page.getByText('Incoming item added').waitFor()
  await dismiss()

  await button('Management').click()
  await page.locator('#inventorySearch').fill('123456789012')
  await page.getByText('אוזניות Pro Max').waitFor()
  await page.locator('.badge.transit').waitFor()
  await page.locator('#inventorySearch').fill('')

  await page.locator('.entryMain').first().click()
  await page.locator('.trackingActions .badge').filter({ hasText: 'DHL' }).waitFor()
  await page.getByTitle('Edit purchase').click()
  assert.equal(await carrier.inputValue(), 'DHL')
  await carrier.selectOption('')
  await tracking.fill('zz123456789xy')
  await dialogButton('Save changes').click()
  await page.getByText('Purchase updated').waitFor()
  await dismiss()
  assert(await page.locator('dialog.details').isVisible())
  await dialogButton('Track Package').click()
  await shot('tracking-details')
  assert.equal((await opened())[1], 'https://www.17track.net/en#nums=ZZ123456789XY')
  await assert.rejects(page.evaluate(() => window.haultick.trackPackage('http://example.com/123456')))
  assert.equal((await opened()).length, 2)
  assert.deepEqual(requests, [])
  await page.keyboard.press('Escape')

  await page.locator('.deliverBtn').first().click()
  await page.getByText('Batch marked delivered').waitFor()
  assert.equal(await page.locator('.badge.good').count(), 1)
  await page.keyboard.press('Control+z')
  await page.getByText('Change undone').waitFor()
  await page.locator('.badge.transit').waitFor()
  await dismiss()

  await page.getByRole('button', { name: /^Restock ·/ }).first().click()
  await field('Qty bought').fill('3')
  await field('Cost each ($)').fill('75')
  await dialogButton('On the Way').click()
  await field('Tracking / Note').fill('UPS-BATCH-2')
  await dialogButton('Add stock').click()
  await page.getByText('Incoming stock added').waitFor()
  await dismiss()

  await page.locator('.deliverBtn').first().click()
  await page.locator('dialog.details').waitFor()
  await page.locator('dialog.details .deliverBtn').first().click()
  await page.getByText('Batch marked delivered').waitFor()
  assert.equal(await page.locator('dialog.details .deliverBtn').count(), 1)
  await page.keyboard.press('Control+z')
  await page.getByText('Change undone').waitFor()
  assert.equal(await page.locator('dialog.details .deliverBtn').count(), 2)
  await page.keyboard.press('Escape')
  await dismiss()

  // 4. Isolated Stackwell -> Haultick copy-only migration check
  await closeApp()
  const migParent = path.join(work, 'mig')
  const fakeLegacy = path.join(migParent, 'Stackwell')
  const fakeHaultick = path.join(migParent, 'Haultick')
  fs.mkdirSync(fakeLegacy, { recursive: true })
  fs.mkdirSync(fakeHaultick, { recursive: true })
  const legacyPayload = JSON.stringify({
    schemaVersion: 3,
    theme: 'light',
    split: 0.5,
    low: 2,
    currency: 'ILS',
    categories: ['Electronics'],
    items: [
      {
        id: 'mig-1',
        name: 'Migrated Legacy Speaker',
        category: 'Electronics',
        low: 2,
        batches: [{ id: 'mb-1', qty: 4, cost: 5000, extra: 0, date: '2026-10-01', notes: '', deliveryStatus: 'in_stock' }],
      },
    ],
    sales: [],
  })
  const legacyFile = path.join(fakeLegacy, 'inventory.json')
  fs.writeFileSync(legacyFile, legacyPayload)
  const legacyHashBefore = createHash('sha256').update(fs.readFileSync(legacyFile)).digest('hex')
  await launch(fakeHaultick)
  await button('Management').click()
  await page.getByText('Migrated Legacy Speaker').waitFor()
  const legacyHashAfter = createHash('sha256').update(fs.readFileSync(legacyFile)).digest('hex')
  assert.equal(legacyHashAfter, legacyHashBefore)
  assert.equal(fs.existsSync(path.join(fakeHaultick, '.migrated-from-stackwell')), true)
  assert.equal(fs.existsSync(path.join(fakeLegacy, '.migrated-from-stackwell')), false)

  // 5. Mixed Hebrew/English stress dataset with On the Way batches (Light, Narrow 1024x700, Dark, Settings)
  await closeApp()
  const stressProfile = path.join(work, 'stress')
  fs.mkdirSync(stressProfile, { recursive: true })
  const stressData = {
    lastBackupAt: 1,
    schemaVersion: 3,
    theme: 'light',
    split: 0.5,
    low: 2,
    currency: 'ILS',
    categories: ['Electronics', 'ציוד לבית', 'Accessories', 'מתנות', 'Clothing'],
    items: [
      {
        id: 'i1',
        name: 'אוזניות אלחוטיות Pro 2026',
        category: 'Electronics',
        low: 2,
        batches: [
          { id: 'b1', qty: 10, cost: 6800, extra: 1500, date: '2026-01-12', notes: '', deliveryStatus: 'in_stock' },
          { id: 'b2', qty: 5, cost: 6400, extra: 800, date: '2026-12-10', notes: 'משלוח אווירי', deliveryStatus: 'on_the_way', expectedDate: '2026-12-25', trackingNote: 'DHL #IL-88412' },
        ],
      },
      {
        id: 'i2',
        name: 'מארז מתנה יוקרתי Winter Edition',
        category: 'מתנות',
        low: 3,
        batches: [
          { id: 'b3', qty: 12, cost: 4200, extra: 500, date: '2026-12-15', notes: '', deliveryStatus: 'on_the_way', expectedDate: '2026-12-29', trackingNote: 'FedEx #7721' },
        ],
      },
      {
        id: 'i3',
        name: 'Canvas Tote Bag Ultra-Long Edition Name For Stress Checking 2026',
        category: 'Accessories',
        low: 4,
        batches: [
          { id: 'b4', qty: 15, cost: 1650, extra: 400, date: '2026-02-05', notes: '', deliveryStatus: 'in_stock' },
        ],
      },
      {
        id: 'i4',
        name: 'מנורת שולחן LED חכמה',
        category: 'ציוד לבית',
        low: 2,
        batches: [
          { id: 'b5', qty: 8, cost: 9100, extra: 1200, date: '2026-03-10', notes: '', deliveryStatus: 'in_stock' },
        ],
      },
    ],
    sales: [
      { id: 's1', itemId: 'i1', qty: 7, total: 98000, fees: 1500, date: '2026-05-14', channel: 'Online', notes: '' },
      { id: 's2', itemId: 'i3', qty: 13, total: 58500, fees: 900, date: '2026-07-22', channel: 'מזומן', notes: '' },
      { id: 's3', itemId: 'i4', qty: 6, total: 114000, fees: 2200, date: '2026-11-08', channel: 'Card', notes: 'הזמנה מיוחדת' },
    ],
  }
  fs.writeFileSync(path.join(stressProfile, 'inventory.json'), JSON.stringify(stressData))

  await launch(stressProfile)
  await aligned()
  await shot('03-stress-light-dashboard')
  await button('Management').click()
  await shot('04-stress-light-management')

  // Narrow 1024x700 window check
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1024, 700))
  await sleep(200)
  await shot('05-narrow-1024x700-management')
  await button('Dashboard').click()
  await aligned()
  await shot('06-narrow-1024x700-dashboard')
  for (const index of [2, 3]) {
    await page.locator('.metric').nth(index).press('Enter')
    const summary = await page.locator('.review table').innerText()
    for (const figure of ['₪1,399.53','₪427.03','₪837.00','₪135.50']) assert(summary.includes(figure))
    await shot('breakdown-' + index)
    await button('Done').click()
  }
  const plot = page.getByRole('slider')
  await plot.focus()
  await page.keyboard.press('ArrowRight')
  assert.match(await plot.getAttribute('aria-valuetext'), /Feb .*Revenue .*Profit/)
  await page.keyboard.press('Tab')
  assert(!await plot.evaluate(el => el.contains(document.activeElement)))
  await button('Table').click()
  assert.equal(await page.locator('dialog tbody tr').count(), 12)
  await button('Done').click()
  await page.locator('.metric').filter({ hasText: 'View 2 alerts →' }).press('Enter')
  await page.locator('.scope').waitFor()
  assert.equal(await page.locator('.management section').first().locator('.entry').count(), 2)
  await shot('alerts')
  await page.locator('.scope').click()
  await button('Dashboard').click()

  // Dark Mode check at full size + Settings -> About with new logo, currency dropdown & updater UI
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 895))
  await page.getByTitle('Switch to dark mode').click()
  await page.locator('.app.dark').waitFor()
  await dismiss()
  await aligned()
  await shot('07-stress-dark-dashboard')
  await button('Management').click()
  await shot('08-stress-dark-management')
  await page.getByTitle(/^Settings/).click()
  await page.locator('.modalBody').evaluate((el) => { el.scrollTop = 0 })
  await shot('09-settings-dark-top')
  await page.locator('.modalBody').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await shot('10-settings-dark-about')

  // Exercise the actual preload subscription and UI without a live update or download.
  const panel = page.getByTestId('update-panel')
  const notes = panel.getByRole('region', { name: 'Release notes' })
  await notes.getByText('What’s new in v' + expectedVersion).waitFor()
  await page.locator('.aboutBox').screenshot({ path: path.join(outDir, 'installed-notes.png') })
  const sendUpdate = async (state) => {
    await app.evaluate(({ BrowserWindow }, data) => {
      BrowserWindow.getAllWindows()[0].webContents.send('updater:state', data)
    }, { currentVersion: expectedVersion, version: '9.9.9', ...state })
  }
  const highlights = ['Faster inventory search.', 'Copy tracking numbers.', 'Improved keyboard shortcuts.']
  await sendUpdate({ status: 'available', message: 'Update v9.9.9 available', highlights })
  await panel.getByText('Download v9.9.9').waitFor()
  assert.deepEqual(await notes.locator('li').allTextContents(), highlights)
  assert.equal(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  await page.locator('.aboutBox').screenshot({ path: path.join(outDir, 'available-notes.png') })
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (url) => { globalThis.releaseLink = url }
  })
  await notes.getByText('Full notes').click()
  assert.equal(await app.evaluate(() => globalThis.releaseLink),
    'https://github.com/Dav1d17/Haultick/releases/tag/v9.9.9')
  await sendUpdate({ status: 'downloading', percent: 50, highlights })
  await panel.getByRole('progressbar').waitFor()
  assert.deepEqual(await notes.locator('li').allTextContents(), highlights)
  await sendUpdate({ status: 'downloaded', highlights })
  await panel.getByText('Restart & Install').waitFor()
  assert.match(await page.locator('.gear').getAttribute('aria-label'), /Ready to install · Backup due/)
  for (const [label, id] of [['Backup due →', 'backup'], ['Ready to install →', 'updates']]) {
    await button(label).click()
    assert.equal(await page.evaluate(() => document.activeElement.id), id)
  }
  assert.deepEqual(await notes.locator('li').allTextContents(), highlights)
  await sendUpdate({ status: 'available', highlights: [] })
  await notes.getByText('No summary provided for this update.').waitFor()
  assert.equal(await notes.locator('li').count(), 0)
  await sendUpdate({ status: 'up-to-date' })
  await notes.getByText('What’s new in v' + expectedVersion).waitFor()

  assert.deepEqual(errors, [])
  console.log('HAULTICK_V1_SMOKE_OK', { version: expectedVersion, screenshots: outDir })
} finally {
  await closeApp()
  fs.rmSync(work, { recursive: true, force: true })
}
