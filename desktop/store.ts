import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { randomUUID, createHash } from 'node:crypto'
import type { Receipt, Snapshot } from '../src/api'
import {
  SCHEMA_VERSION,
  UnsupportedVersion,
  blank,
  detectSchemaVersion,
  validate,
} from '../src/model'

const RETRYABLE_FS_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])

function sleepSync(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function renameWithRetry(src: string, dest: string) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      fs.renameSync(src, dest)
      return
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (!code || !RETRYABLE_FS_CODES.has(code) || attempt === 5) throw e
      sleepSync(15 * (attempt + 1))
    }
  }
}

export function atomic(file: string, bytes: string | Uint8Array, verify?: (tmp: string) => void) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.writeFileSync(tmp, bytes, { flag: 'wx', flush: true })
    verify?.(tmp)
    renameWithRetry(tmp, file)
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    } catch {
      /* Preserve the original write/rename error if cleanup also fails. */
    }
  }
}

function parseRaw(bytes: Buffer): { data: ReturnType<typeof validate>; rawVersion?: number } | null {
  try {
    const raw = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))
    const rawVersion = detectSchemaVersion(raw)
    return { data: validate(raw), rawVersion }
  } catch (e) {
    if (e instanceof UnsupportedVersion) throw e
    return null
  }
}

const revision = (bytes?: Buffer) => (bytes ? createHash('sha256').update(bytes).digest('hex') : 'empty')

export class Store {
  file: string
  folder: string
  constructor(root: string) {
    this.file = path.join(root, 'inventory.json')
    this.folder = path.join(root, 'snapshots')
    fs.mkdirSync(this.folder, { recursive: true })
  }

  list() {
    return fs
      .readdirSync(this.folder)
      .filter((f) => /^inventory-[0-9a-f-]+\.json$/.test(f))
      .sort()
      .reverse()
  }

  preMigrationBackups() {
    return fs
      .readdirSync(this.folder)
      .filter((f) => /^pre-migration-v\d+-[0-9a-f]+\.json$/.test(f))
      .sort()
      .reverse()
  }

  private ensurePreMigrationBackup(bytes: Buffer, rawVersion: number | undefined) {
    if (rawVersion === undefined || rawVersion >= SCHEMA_VERSION) return
    const hash8 = revision(bytes).slice(0, 12)
    const name = `pre-migration-v${rawVersion}-${hash8}.json`
    const target = path.join(this.folder, name)
    this.checkpoint(target, bytes)
  }

  private checkpoint(target: string, bytes: Buffer) {
    const verify = (file: string) => {
      if (!fs.readFileSync(file).equals(bytes)) throw Error('Checkpoint verification failed.')
    }
    if (fs.existsSync(target)) verify(target)
    else {
      // Never evict a named checkpoint to make room for another one.
      const named = path.basename(target).startsWith('pre-restore-')
        ? this.restorePoints() : this.preMigrationBackups()
      if (named.length >= 50) throw Error('Checkpoint limit reached. Archive older checkpoints first.')
      atomic(target, bytes, verify)
    }
  }

  private restorePoints() {
    return fs.readdirSync(this.folder).filter(name => /^pre-restore-[0-9a-f-]+\.json$/.test(name))
  }

  private current() {
    try {
      return fs.readFileSync(this.file)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return
      throw e
    }
  }

  read(): Snapshot {
    const bytes = this.current(),
      files = this.list()
    const state = { revision: revision(bytes), snapshots: files.length }
    const primary = bytes && parseRaw(bytes)
    if (primary) {
      if ((primary.rawVersion ?? 3) < 3) this.ensurePreMigrationBackup(bytes, primary.rawVersion)
      return {
        ...state,
        data: primary.data,
        saved: fs.statSync(this.file).mtimeMs,
        warning: '',
      }
    }
    for (const name of [...files, ...this.preMigrationBackups()]) {
      const file = path.join(this.folder, name)
      try {
        const parsed = parseRaw(fs.readFileSync(file))
        if (parsed)
          return {
            ...state,
            data: parsed.data,
            saved: fs.statSync(file).mtimeMs,
            warning: 'Recovered the last valid snapshot. Check your latest changes.',
          }
      } catch {
        /* Skip individual unreadable or incompatible fallback snapshots. */
      }
    }
    return {
      ...state,
      data: blank(),
      saved: 0,
      warning: files.length || bytes ? 'Unreadable local data. Restore a valid backup in Settings.' : '',
      blocked: !!(files.length || bytes),
    }
  }

  save(input: unknown, wipe = false, expected?: string, restore = false): Receipt & { theme: Snapshot['data']['theme'] } {
    const bytes = this.current()
    if (expected !== undefined && expected !== revision(bytes))
      throw Error('The local inventory changed. Reopen Haultick before saving.')
    const valid = bytes && parseRaw(bytes)
    const data = wipe ? blank() : validate(input)
    const files = this.list()
    if (bytes && !wipe) {
      if (restore) this.checkpoint(path.join(this.folder,
        'pre-restore-' + Date.now() + '-' + randomUUID() + '.json'), bytes)
      if (valid) {
        if (!restore && valid.data.sales.some(s => s.returns)) {
          const nextSales = new Map(data.sales.map(s => [s.id,s]))
          for (const original of valid.data.sales) {
            if (!original.returns) continue
            const {returns: history,...sale} = original
            const next = nextSales.get(sale.id)
            if (!next) throw Error('Cannot delete a sale with linked returns.')
            const {returns: adjustments,...updated} = next
            if (!isDeepStrictEqual(sale,updated) ||
                !isDeepStrictEqual(history.slice(0,-1), (adjustments ?? []).slice(0,history.length-1)))
              throw Error('Keep the original sale and earlier adjustments intact.')
          }
        }
        if (valid.rawVersion !== data.schemaVersion) this.ensurePreMigrationBackup(bytes, valid.rawVersion)
        if (valid.data.legacyCosting && !data.legacyCosting && !restore)
          this.checkpoint(path.join(this.folder, 'pre-migration-v6-' + revision(bytes).slice(0, 12) + '.json'), bytes)
        // Compare validated records. A preference label from the renderer is never trusted.
        const business = ({ schemaVersion, legacyCosting, categories, items, sales }: typeof data) =>
          [schemaVersion, legacyCosting, categories, items, sales]
        if (restore || valid.rawVersion !== data.schemaVersion ||
            !isDeepStrictEqual(business(valid.data), business(data))) {
          const seq = Math.max(Date.now(), Number(files[0]?.split('-')[1] || 0) + 1)
          const name = 'inventory-' + seq + '-' + randomUUID() + '.json'
          atomic(path.join(this.folder, name), bytes)
          files.unshift(name)
        }
      } else atomic(this.file + '.damaged-' + randomUUID(), bytes)
    }
    const next = Buffer.from(JSON.stringify(data))
    atomic(this.file, next)
    let warning = '',
      snapshots = files.length
    try {
      for (const file of files.slice(wipe ? 0 : 20)) {
        fs.unlinkSync(path.join(this.folder, file))
        snapshots--
      }
      if (wipe) {
        for (const file of [...this.preMigrationBackups(), ...this.restorePoints()]) {
          fs.unlinkSync(path.join(this.folder, file))
        }
        const root = path.dirname(this.file)
        for (const file of fs.readdirSync(root))
          if (/^inventory\.json\.damaged(?:-[\da-f-]+)?$/.test(file))
            fs.unlinkSync(path.join(root, file))
      }
    } catch {
      warning = 'Inventory saved. Some old backups could not be removed. Check the data folder.'
    }
    return { saved: Date.now(), snapshots, revision: revision(next), warning, theme: data.theme }
  }
}
