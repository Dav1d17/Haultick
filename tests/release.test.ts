import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import Excel from 'exceljs'
import { Readable } from 'node:stream'
import { Store } from '../desktop/store'
import { migrateLegacyStackwellData, MIGRATION_MARKER } from '../desktop/migration'
import {
  UpdateController,
  formatUpdaterError,
  hasHttpsSafeUpdateConfig,
  RELEASES_URL,
  type AutoUpdaterLike,
} from '../desktop/updater'
import { csv, xlsx } from '../desktop/export'
import {
  QuitFlusher,
  isSafeHttpsUrl,
  validateAction,
  validateFormat,
  validateSavePayload,
} from '../desktop/security'
import { InventorySession } from '../src/session'
import {
  CURRENCIES,
  CURRENCY_CODES,
  SCHEMA_VERSION,
  blank,
  calculate,
  decimal,
  demo,
  formatDebugInfo,
  markBatchDelivered,
  money,
  moneyCompact,
  needsBackupNudge,
  nextEntriesSinceBackup,
  searchCurrencies,
  today,
  validate,
  type Data,
} from '../src/model'

function temp(run: (root: string) => void | Promise<void>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haultick-rel-'))
  return Promise.resolve(run(root)).finally(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })
}

const sha256File = (p: string) => createHash('sha256').update(fs.readFileSync(p)).digest('hex')

class MockAutoUpdater extends EventEmitter implements AutoUpdaterLike {
  autoDownload = true
  autoInstallOnAppQuit = true
  autoRunAppAfterInstall = false
  allowPrerelease = true
  checkCalls = 0
  downloadCalls = 0
  installCalls: Array<[boolean | undefined, boolean | undefined]> = []
  onCheck?: () => Promise<void> | void
  onDownload?: () => Promise<void> | void

  async checkForUpdates() {
    this.checkCalls++
    await this.onCheck?.()
  }
  async downloadUpdate() {
    this.downloadCalls++
    await this.onDownload?.()
  }
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean) {
    this.installCalls.push([isSilent, isForceRunAfter])
  }
}

test('Top 30 currencies: exact BIS list, USD default, search/filter, fixed x100 formatting (no 100x shift on JPY/KRW/CLP)', async () => {
  const expected30 = [
    'USD', 'EUR', 'JPY', 'GBP', 'CNY', 'CHF', 'AUD', 'CAD', 'HKD', 'SGD',
    'INR', 'KRW', 'SEK', 'MXN', 'NZD', 'NOK', 'TWD', 'BRL', 'ZAR', 'PLN',
    'DKK', 'IDR', 'TRY', 'THB', 'ILS', 'HUF', 'CZK', 'CLP', 'PHP', 'COP',
  ]
  assert.deepEqual([...CURRENCY_CODES], expected30)
  assert.equal(CURRENCIES.length, 30)
  assert.equal(blank().currency, 'USD')

  // Search by ISO code, currency name, and symbol
  assert(searchCurrencies('ILS').some((c) => c.code === 'ILS'))
  assert(searchCurrencies('shekel').some((c) => c.code === 'ILS'))
  assert(searchCurrencies('₪').some((c) => c.code === 'ILS'))
  assert(searchCurrencies('yen').some((c) => c.code === 'JPY'))
  assert(searchCurrencies('franc').some((c) => c.code === 'CHF'))
  assert.equal(searchCurrencies('').length, 30)

  // Every currency must format 10000 minor units as 100.00 (NEVER 10,000!) and 12345 as 123.45
  for (const code of CURRENCY_CODES) {
    const whole = money(10000, code)
    const frac = money(12345, code)
    const neg = money(-12345, code)
    const compact = moneyCompact(150000, code)
    assert(whole.includes('100.00'), `${code}: expected 100.00, got ${whole}`)
    assert(!whole.includes('10,000'), `${code}: detected 100x shift bug in ${whole}`)
    assert(frac.includes('123.45'), `${code}: expected 123.45, got ${frac}`)
    assert(neg.startsWith('−') && neg.includes('123.45'), `${code}: bad negative ${neg}`)
    assert(compact.includes('1.5K'), `${code}: bad compact ${compact}`)
  }

  // Explicitly assert zero-decimal ISO currencies have zero 100x shift
  for (const zeroDec of ['JPY', 'KRW', 'CLP', 'HUF', 'IDR', 'COP'] as const) {
    assert(money(10000, zeroDec).includes('100.00'))
    assert(!money(10000, zeroDec).includes('10,000'))
  }

  // Dynamic export currency labels for non-ILS currencies (JPY, CHF)
  for (const code of ['JPY', 'CHF'] as const) {
    const d: Data = {
      ...blank(),
      currency: code,
      items: [
        {
          id: 'i1',
          name: 'Watch',
          category: 'Accessories',
          low: 1,
          batches: [{ id: 'b1', qty: 2, cost: 10000, extra: 0, date: '2026-12-01', notes: '', deliveryStatus: 'in_stock' }],
        },
      ],
    }
    const csvText = csv(d)
    assert(csvText.includes(`Cost each ${code}`))
    assert(!csvText.includes('₪'))
    const book = new Excel.Workbook()
    await book.xlsx.load((await xlsx(d)) as unknown as Excel.Buffer)
    const purchases = book.getWorksheet('Purchases')!
    assert.equal(purchases.getCell('D1').value, `Cost each (${code})`)
    assert.equal(purchases.getCell('D2').value, 100)
    assert(!String(purchases.getCell('D2').numFmt).includes('₪'))
  }
})

test('One-time Stackwell -> Haultick copy-only migration copies safely and leaves Stackwell 100% untouched', async () => {
  await temp((root) => {
    const legacyDir = path.join(root, 'Stackwell')
    const haultickDir = path.join(root, 'Haultick')
    fs.mkdirSync(path.join(legacyDir, 'snapshots'), { recursive: true })
    fs.mkdirSync(haultickDir, { recursive: true })

    const realData: Data = {
      ...blank(),
      currency: 'ILS',
      items: [
        {
          id: 'real-1',
          name: 'אוזניות Pro',
          category: 'Electronics',
          low: 2,
          batches: [
            { id: 'b1', qty: 5, cost: 8000, extra: 500, date: '2026-11-10', notes: 'Real batch', deliveryStatus: 'in_stock' },
          ],
        },
      ],
    }
    const invPath = path.join(legacyDir, 'inventory.json')
    const snapPath = path.join(legacyDir, 'snapshots', 'inventory-1797553785843-89308bdb-deb3-4940-b41d-f58178132987.json')
    const preMigPath = path.join(legacyDir, 'snapshots', 'pre-migration-v2-e61911c759a9.json')
    const winPath = path.join(legacyDir, 'window.json')
    const cachePath = path.join(legacyDir, 'Preferences')

    fs.writeFileSync(invPath, JSON.stringify(realData))
    fs.writeFileSync(snapPath, JSON.stringify(blank()))
    fs.writeFileSync(preMigPath, JSON.stringify(blank()))
    fs.writeFileSync(winPath, JSON.stringify({ x: 100, y: 100, width: 1200, height: 800, maximized: false }))
    fs.writeFileSync(cachePath, '{"chromium":true}')

    const beforeHashes = {
      inv: sha256File(invPath),
      snap: sha256File(snapPath),
      preMig: sha256File(preMigPath),
      win: sha256File(winPath),
      cache: sha256File(cachePath),
    }

    // First run migrates cleanly
    const res1 = migrateLegacyStackwellData(haultickDir)
    assert.equal(res1.status, 'migrated')
    if (res1.status === 'migrated') {
      assert.equal(res1.snapshotsCopied, 2)
      assert.equal(res1.windowCopied, true)
      assert.equal(res1.sha256, beforeHashes.inv)
    }

    // Verify copied files match SHA-256 and non-allowlisted Chromium files were NOT copied
    assert.equal(sha256File(path.join(haultickDir, 'inventory.json')), beforeHashes.inv)
    assert.equal(sha256File(path.join(haultickDir, 'window.json')), beforeHashes.win)
    assert.equal(fs.existsSync(path.join(haultickDir, 'Preferences')), false)
    assert.equal(fs.existsSync(path.join(haultickDir, MIGRATION_MARKER)), true)
    assert.equal(fs.existsSync(path.join(legacyDir, MIGRATION_MARKER)), false)

    // Verify source Stackwell folder is 100% unchanged!
    assert.equal(sha256File(invPath), beforeHashes.inv)
    assert.equal(sha256File(snapPath), beforeHashes.snap)
    assert.equal(sha256File(preMigPath), beforeHashes.preMig)
    assert.equal(sha256File(winPath), beforeHashes.win)
    assert.equal(sha256File(cachePath), beforeHashes.cache)

    // Second run is idempotent and skipped
    const res2 = migrateLegacyStackwellData(haultickDir)
    assert.deepEqual(res2, { status: 'skipped', reason: 'already-migrated' })

    // Verify Store reads the migrated Haultick profile cleanly
    const store = new Store(haultickDir)
    assert.deepEqual(store.read().data, realData)
  })
})

test('Legacy migration skips if destination already exists or source is missing/corrupt', async () => {
  await temp((root) => {
    // Missing legacy folder -> skipped cleanly
    const freshHaultick = path.join(root, 'a', 'Haultick')
    fs.mkdirSync(freshHaultick, { recursive: true })
    assert.deepEqual(migrateLegacyStackwellData(freshHaultick), {
      status: 'skipped',
      reason: 'no-legacy-save',
    })
    assert.equal(fs.existsSync(path.join(freshHaultick, MIGRATION_MARKER)), false)

    // Corrupt legacy save -> skipped without writing partial files
    const corruptBase = path.join(root, 'b')
    fs.mkdirSync(path.join(corruptBase, 'Stackwell'), { recursive: true })
    fs.mkdirSync(path.join(corruptBase, 'Haultick'), { recursive: true })
    fs.writeFileSync(path.join(corruptBase, 'Stackwell', 'inventory.json'), '{not valid json')
    assert.deepEqual(migrateLegacyStackwellData(path.join(corruptBase, 'Haultick')), {
      status: 'skipped',
      reason: 'corrupt-legacy-save',
    })
    assert.equal(fs.existsSync(path.join(corruptBase, 'Haultick', 'inventory.json')), false)

    // Destination already has inventory.json -> never overwritten
    const existingBase = path.join(root, 'c')
    fs.mkdirSync(path.join(existingBase, 'Stackwell'), { recursive: true })
    fs.mkdirSync(path.join(existingBase, 'Haultick'), { recursive: true })
    fs.writeFileSync(path.join(existingBase, 'Stackwell', 'inventory.json'), JSON.stringify(demo(blank())))
    fs.writeFileSync(path.join(existingBase, 'Haultick', 'inventory.json'), JSON.stringify(blank()))
    assert.deepEqual(migrateLegacyStackwellData(path.join(existingBase, 'Haultick')), {
      status: 'skipped',
      reason: 'destination-has-data',
    })
    assert.deepEqual(
      JSON.parse(fs.readFileSync(path.join(existingBase, 'Haultick', 'inventory.json'), 'utf8')),
      blank(),
    )
  })
})

test('Updater controller: portable guard, HTTPS config check, state transitions, error fallback, and no-forced-restart rule', async () => {
  await temp(async (root) => {
    const validYml = path.join(root, 'app-update.yml')
    fs.writeFileSync(validYml, 'provider: github\nowner: Dav1d17\nrepo: Haultick\n')
    assert.equal(hasHttpsSafeUpdateConfig(validYml), true)

    const insecureYml = path.join(root, 'bad-update.yml')
    fs.writeFileSync(insecureYml, 'provider: github\nurl: http://example.com\nrepo: Haultick\n')
    assert.equal(hasHttpsSafeUpdateConfig(insecureYml), false)

    // Portable mode guard
    const portableUpdater = new UpdateController({
      currentVersion: '1.0.0',
      isPackaged: true,
      isPortable: true,
      updateConfigPath: validYml,
    })
    assert.equal(portableUpdater.getState().status, 'portable')
    assert.equal(portableUpdater.getState().releasesUrl, RELEASES_URL)
    assert.equal((await portableUpdater.checkForUpdates()).status, 'portable')

    // Unpackaged mode guard
    const devUpdater = new UpdateController({
      currentVersion: '1.0.0',
      isPackaged: false,
      isPortable: false,
      updateConfigPath: validYml,
    })
    assert.equal(devUpdater.getState().status, 'unavailable')

    // Installed NSIS lifecycle: idle -> checking -> available -> downloading -> downloaded -> manual Restart & Install
    const mock = new MockAutoUpdater()
    const seen: string[] = []
    let flushedBeforeInstall = false
    const ctrl = new UpdateController({
      currentVersion: '1.0.0',
      isPackaged: true,
      isPortable: false,
      updateConfigPath: validYml,
      adapter: mock,
      onStateChange: (s) => seen.push(s.status),
      onBeforeInstall: async () => {
        flushedBeforeInstall = true
      },
    })
    assert.equal(mock.autoDownload, false)
    assert.equal(mock.autoInstallOnAppQuit, false)

    // Cannot install before download completes
    await ctrl.installUpdate()
    assert.equal(mock.installCalls.length, 0)

    const highlights = ['Add tracking links', 'Improve search']
    mock.onCheck = () => {
      mock.emit('checking-for-update')
      assert.equal(ctrl.getState().highlights, undefined)
      mock.emit('update-available', {
        version: '1.1.0',
        releaseNotes: '<ul><li>Add tracking links</li><li>Improve search</li></ul>',
      })
    }
    const avail = await ctrl.checkForUpdates()
    assert.equal(avail.status, 'available')
    assert.equal(avail.version, '1.1.0')
    assert.deepEqual(avail.highlights, highlights)
    assert.equal(mock.installCalls.length, 0) // Never auto-restarts!

    mock.onDownload = () => {
      assert.deepEqual(ctrl.getState().highlights, highlights)
      mock.emit('download-progress', { percent: 42.4 })
      assert.deepEqual(ctrl.getState().highlights, highlights)
      mock.emit('update-downloaded', { version: '1.1.0' })
    }
    const dl = await ctrl.downloadUpdate()
    assert.equal(dl.status, 'downloaded')
    assert.equal(dl.percent, 100)
    assert.deepEqual(dl.highlights, highlights)
    assert.equal(mock.installCalls.length, 0) // Still waiting for user click!

    await ctrl.installUpdate()
    assert.equal(flushedBeforeInstall, true)
    assert.deepEqual(mock.installCalls, [[false, true]])
    mock.emit('update-available', { version: '1.2.0' })
    assert.deepEqual(ctrl.getState().highlights, [])
    mock.emit('update-not-available', { version: '1.0.0' })
    assert.equal(ctrl.getState().highlights, undefined)
    assert(seen.includes('checking') && seen.includes('available') && seen.includes('downloading') && seen.includes('downloaded'))

    // Graceful offline / rate-limit error messages
    assert.match(formatUpdaterError(Error('net::ERR_INTERNET_DISCONNECTED')), /internet connection/i)
    assert.match(formatUpdaterError(Error('HttpError: 403 rate limit exceeded')), /rate limit/i)
    assert.match(formatUpdaterError(Error('404 Not Found')), /Releases/i)
  })
})

test('On the Way batch accounting, Mark Delivered, Undo, and preorder reconciliation invariant', async () => {
  await temp(async (root) => {
    const initial: Data = {
      ...blank(),
      items: [
        {
          id: 'item-mix',
          name: 'USB-C Hub',
          category: 'Electronics',
          low: 2,
          batches: [
            {
              id: 'b1',
              qty: 3,
              cost: 3333,
              extra: 1,
              date: '2026-12-01',
              notes: '',
              deliveryStatus: 'in_stock',
            },
            {
              id: 'b2',
              qty: 5,
              cost: 3100,
              extra: 257,
              date: '2026-12-12',
              notes: 'Restock',
              deliveryStatus: 'on_the_way',
              expectedDate: '2026-12-24',
              trackingNote: 'UPS #1Z555',
            },
          ],
        },
      ],
      sales: [
        {
          id: 's1',
          itemId: 'item-mix',
          qty: 1,
          total: 7000,
          fees: 200,
          date: '2026-12-05',
          channel: 'Card',
          notes: '',
        },
      ],
    }

    const r1 = calculate(validate(initial))
    assert.equal(r1.spent, 25757)
    assert.equal(r1.net, 7000 - 200 - 25757)
    assert.equal(r1.stock + r1.inTransitValue + r1.cogs, r1.spent)

    const store = new Store(root)
    const session = new InventorySession(store.read(), {
      save: async (d, w, rev) => store.save(d, w, rev),
      restore: async () => null,
    })
    await session.save(0, initial, 'edit')
    const delivered = markBatchDelivered(session.current.data, 'item-mix', 'b2', '2026-12-18')
    await session.save(1, delivered, 'stay')

    const r2 = calculate(session.current.data)
    assert.equal(r2.bought, 8)
    assert.equal(r2.onTheWay, 0)
    assert.equal(r2.left, 7)
    assert.equal(r2.inTransitValue, 0)
    assert.equal(r2.stock + r2.inTransitValue + r2.cogs, r2.spent)
    assert.equal(r2.items[0].batches[1].deliveredDate, '2026-12-18')

    await session.save(2, session.current.data, 'undo')
    const r3 = calculate(session.current.data)
    assert.equal(r3.left, 2)
    assert.equal(r3.onTheWay, 5)
    assert.equal(r3.stock + r3.inTransitValue + r3.cogs, r3.spent)

    // Preorder sale on pure On the Way item does NOT double-count in-transit value!
    const preorder: Data = {
      ...blank(),
      schemaVersion: 3, // Historical preorders remain readable.
      items: [
        {
          id: 'i1',
          name: 'Preorder Item',
          category: 'Home',
          low: 2,
          batches: [
            { id: 'b1', qty: 4, cost: 2500, extra: 400, date: '2026-12-01', notes: '', deliveryStatus: 'on_the_way' },
          ],
        },
      ],
      sales: [
        { id: 's1', itemId: 'i1', qty: 1, total: 5000, fees: 0, date: '2026-12-02', channel: 'Cash', notes: '' },
      ],
    }
    const rp = calculate(validate(preorder))
    assert.equal(rp.cogs, 2600)
    assert.equal(rp.inTransitValue, 7800)
    assert.equal(rp.stock + rp.inTransitValue + rp.cogs, rp.spent)
    assert.equal(rp.items[0].status, 'Check Qty')
  })
})

test('Demo data uses global channels, has no future sales, and Insert Demo -> Wipe works cleanly', async () => {
  await temp(async (root) => {
    const d = demo(blank())
    const nowStr = today()
    assert(d.sales.every((s) => s.date <= nowStr))
    assert(d.sales.every((s) => s.channel !== 'Bit'))
    const r = calculate(d)
    assert(r.inTransitBatches >= 2)
    assert.equal(r.stock + r.inTransitValue + r.cogs, r.spent)

    const store = new Store(root)
    const session = new InventorySession(store.read(), {
      save: async (data, wipe, rev) => store.save(data, wipe, rev),
      restore: async () => null,
    })
    await session.save(0, blank(), 'demo')
    assert.equal(session.current.data.items.length, 8)
    await session.save(1, blank(), 'wipe')
    assert.deepEqual(session.current.data, blank())
    assert.equal(session.canUndo, false)
  })
})

test('Security allowlist, decimal negative bug fix, backup nudge counter, debug info privacy & QuitFlusher', async () => {
  // decimal() negative handling
  assert.equal(decimal(-1055), '-10.55')
  assert.equal(decimal(-55), '-0.55')
  assert.equal(decimal(0), '0.00')
  assert.equal(decimal(1005), '10.05')

  // IPC validation
  assert.throws(() => validateSavePayload(null, false, '0:abc'))
  assert.throws(() => validateSavePayload({ schemaVersion: 2 }, false, '0:abc'))
  assert.throws(() => validateSavePayload({ schemaVersion: SCHEMA_VERSION }, 'yes', '0:abc'))
  assert.throws(() => validateSavePayload({ schemaVersion: SCHEMA_VERSION }, false, ''))
  assert.doesNotThrow(() => validateSavePayload({ schemaVersion: SCHEMA_VERSION }, false, '0:abc'))
  assert.equal(validateAction('folder'), 'folder')
  assert.throws(() => validateAction('eval'))
  assert.equal(validateFormat('xlsx'), 'xlsx')
  assert.throws(() => validateFormat('exe'))

  // Strict GitHub repo allowlist for external URLs
  assert.equal(
    isSafeHttpsUrl('https://github.com/Dav1d17/Haultick/releases'),
    'https://github.com/Dav1d17/Haultick/releases',
  )
  assert.equal(
    isSafeHttpsUrl('https://github.com/Dav1d17/Haultick/blob/main/CHANGELOG.md'),
    'https://github.com/Dav1d17/Haultick/blob/main/CHANGELOG.md',
  )
  assert.equal(
    isSafeHttpsUrl('https://github.com/Dav1d17/Haultick/issues/new'),
    'https://github.com/Dav1d17/Haultick/issues/new',
  )
  for (const bad of [
    'https://evil.com/payload.exe',
    'https://github.com/other/repo',
    'http://github.com/Dav1d17/Haultick',
    'file:///C:/Windows/System32/cmd.exe',
    'javascript:alert(1)',
    'https://user:pass@github.com/Dav1d17/Haultick',
    '',
    123,
  ]) {
    assert.equal(isSafeHttpsUrl(bad), null)
  }

  // Backup nudge counter does not reset to 1 on unbacked-up profile
  const d = demo(blank())
  const totalEntries = d.items.reduce((n, i) => n + i.batches.length, 0) + d.sales.length
  assert.equal(nextEntriesSinceBackup(d), totalEntries + 1)
  assert.equal(needsBackupNudge(blank()).needed, false)

  // Debug info excludes private fields and uses Haultick branding
  const sensitive: Data = {
    ...blank(),
    items: [
      {
        id: 'i1',
        name: 'SECRET_ITEM_ALPHA',
        category: 'SECRET_CAT',
        low: 2,
        batches: [
          {
            id: 'b1',
            qty: 3,
            cost: 98765,
            extra: 0,
            date: '2026-12-01',
            notes: 'PRIVATE_NOTE_XYZ',
            deliveryStatus: 'on_the_way',
            trackingNote: 'TRACKING_99999',
          },
        ],
      },
    ],
  }
  const dbg = formatDebugInfo(sensitive, {
    version: '1.0.0',
    platform: 'win32',
    arch: 'x64',
    osRelease: '10.0.26300',
    electron: '43.10.0',
    isPortable: false,
  })
  assert.match(dbg, /Haultick v1\.0\.0/)
  for (const forbidden of ['SECRET_ITEM_ALPHA', 'SECRET_CAT', 'PRIVATE_NOTE_XYZ', 'TRACKING_99999', '98765']) {
    assert.equal(dbg.includes(forbidden), false)
  }

  // QuitFlusher waits for in-flight saves and respects bounded timeout
  const flusher = new QuitFlusher()
  let debouncedRan = false
  flusher.schedule('bounds', () => { debouncedRan = true }, 60_000)
  let done = false
  let release!: () => void
  flusher.track(new Promise<void>((r) => { release = () => { done = true; r() } }))
  setTimeout(release, 20)
  await flusher.flush(1000)
  assert.equal(debouncedRan, true)
  assert.equal(done, true)
  assert.equal(flusher.hasPending, false)
})

test('Exports (CSV BOM & XLSX) include Delivery Status, Expected Date, Delivered Date, Tracking Note & formula guard', async () => {
  const d: Data = {
    ...blank(),
    currency: 'USD',
    items: [
      {
        id: 'i1',
        name: 'אוזניות Pro',
        category: 'Electronics',
        low: 2,
        batches: [
          {
            id: 'b1',
            qty: 2,
            cost: 5000,
            extra: 0,
            date: '2026-12-01',
            notes: '',
            deliveryStatus: 'in_stock',
            deliveredDate: '2026-12-04',
          },
          {
            id: 'b2',
            qty: 4,
            cost: 4800,
            extra: 200,
            date: '2026-12-10',
            notes: 'Air freight',
            deliveryStatus: 'on_the_way',
            expectedDate: '2026-12-22',
            trackingNote: '=DHL-777',
          },
        ],
      },
    ],
  }
  const csvOut = csv(d)
  assert.deepEqual([...Buffer.from(csvOut).subarray(0, 3)], [239, 187, 191])
  const csvSheet = await new Excel.Workbook().csv.read(Readable.from([csvOut]), { map: (v: string) => v })
  assert.equal(csvSheet.getCell('R2').value, 'In Stock')
  assert.equal(csvSheet.getCell('T2').value, '2026-12-04')
  assert.equal(csvSheet.getCell('R3').value, 'On the Way')
  assert.equal(csvSheet.getCell('S3').value, '2026-12-22')
  assert.equal(csvSheet.getCell('U3').value, "'=DHL-777")

  const book = new Excel.Workbook()
  await book.xlsx.load((await xlsx(d)) as unknown as Excel.Buffer)
  const purchases = book.getWorksheet('Purchases')!
  assert.equal(purchases.getCell('G2').value, 'In Stock')
  assert.equal(purchases.getCell('I2').value, '2026-12-04')
  assert.equal(purchases.getCell('G3').value, 'On the Way')
  assert.equal(purchases.getCell('H3').value, '2026-12-22')
  assert.equal(purchases.getCell('J3').value, '=DHL-777')
  assert.match(purchases.getCell('D2').numFmt, /\$/)
})

test('Large dataset performance: 500 items and 2,000 sales compute and reconcile quickly', () => {
  const items = Array.from({ length: 500 }, (_, j) => ({
    id: 'item-' + j,
    name: (j % 2 ? 'מוצר ' : 'Product ') + j + ' ' + 'X'.repeat(j % 20),
    category: ['Electronics', 'Clothing', 'Accessories', 'Home', 'Collectibles'][j % 5],
    low: 2,
    batches: [
      {
        id: 'b-' + j + '-1',
        qty: 20,
        cost: 4500 + j * 13,
        extra: 175,
        date: '2026-01-15',
        notes: '',
        deliveryStatus: 'in_stock' as const,
      },
      ...(j % 5 === 0
        ? [
            {
              id: 'b-' + j + '-2',
              qty: 10,
              cost: 4200 + j * 11,
              extra: 250,
              date: '2026-12-10',
              notes: '',
              deliveryStatus: 'on_the_way' as const,
              expectedDate: '2026-12-25',
              trackingNote: 'TRK-' + j,
            },
          ]
        : []),
    ],
  }))
  const sales = Array.from({ length: 2000 }, (_, k) => ({
    id: 's-' + k,
    itemId: 'item-' + (k % 500),
    qty: 1 + (k % 3),
    total: 99999999,
    fees: 500,
    date: '2026-' + String(1 + (k % 12)).padStart(2, '0') + '-15',
    channel: k % 2 ? 'Online' : 'Cash',
    notes: '',
  }))
  const data: Data = { ...blank(), items, sales }

  const start = performance.now()
  const report = calculate(validate(data))
  const elapsedMs = performance.now() - start

  assert.equal(report.items.length, 500)
  assert.equal(report.sales.length, 2000)
  assert.equal(report.inTransitBatches, 100)
  assert.equal(report.stock + report.inTransitValue + report.cogs, report.spent)
  assert(elapsedMs < 500, `Expected < 500ms, got ${elapsedMs.toFixed(1)}ms`)
})
