import fs from 'node:fs'
import { validate, UnsupportedVersion, type Data } from '../src/model'
import { atomic } from './store'

export const LIMIT = 25 * 1024 * 1024

function checkSize(size: number) {
  if (size > LIMIT)
    throw Error('Backup is ' + size + ' bytes. Limit is ' + LIMIT +
      ' bytes (25 MiB). Keep the original. Try compacting a copy offline or copy the closed app’s data folder.')
}

export function readBackup(file: string) {
  const fd = fs.openSync(file, 'r')
  try {
    const stat = fs.fstatSync(fd)
    checkSize(stat.size)
    if (!stat.isFile()) throw Error('Choose a JSON file.')
    // Bound reads even if a second process grows the file after fstat.
    const bytes = Buffer.alloc(stat.size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, null)
      if (!count) break
      offset += count
    }
    if (offset !== stat.size) throw Error('Backup changed while reading. Choose it again.')
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset))
      return { data: validate(JSON.parse(text)), modified: stat.mtimeMs }
    } catch (e) {
      if (e instanceof UnsupportedVersion) throw e
      throw Error('Invalid backup. Check the JSON and inventory records. Nothing changed.')
    }
  } finally {
    fs.closeSync(fd)
  }
}

export function writeBackup(file: string, input: Data) {
  const data = validate(input)
  const compact = JSON.stringify(data)
  checkSize(Buffer.byteLength(compact))
  const pretty = JSON.stringify(data, null, 2)
  const bytes = Buffer.byteLength(pretty) <= LIMIT ? pretty : compact
  atomic(file, bytes, tmp => {
    if (JSON.stringify(readBackup(tmp).data) !== compact)
      throw Error('Backup verification failed. Nothing changed.')
  })
}
