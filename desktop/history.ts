import { saleCount } from '../src/saleGroup'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import type { RecoveryPoint } from '../src/api'
import { readBackup } from './backup'

function points(folder: string) {
  if (fs.lstatSync(folder).isSymbolicLink()) throw Error('Invalid snapshot folder')
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const name = entry.name
    const reason = /^inventory-[0-9a-f-]+\.json$/.test(name) ? 'Rolling snapshot'
      : /^pre-restore-[0-9a-f-]+\.json$/.test(name) ? 'Before restore'
      : /^pre-migration-v\d+-[0-9a-f]+\.json$/.test(name) ? 'Before migration' : ''
    if (!reason || !entry.isFile()) return []
    const id = createHash('sha256').update(name).digest('hex')
    return [{ file: path.join(folder, name), id, reason }]
  })
}

export function history(folder: string): RecoveryPoint[] {
  return points(folder).map(({ file, id, reason }) => {
    try {
      const { data, modified } = readBackup(file)
      return { id, reason, modified, products: data.items.length, sales: saleCount(data.sales) }
    } catch {
      return { id, reason, modified: undefined }
    }
  }).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0))
}

export function selectPoint(folder: string, id: unknown) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid snapshot')
  const point = points(folder).find(p => p.id === id)
  if (!point || !fs.lstatSync(point.file).isFile()) throw Error('Invalid snapshot')
  return { ...readBackup(point.file), name: point.reason }
}
