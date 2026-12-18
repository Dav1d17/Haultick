import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { atomic } from './store'
import { validate } from '../src/model'

export const LEGACY_FOLDER_NAME = 'Stackwell'
export const MIGRATION_MARKER = '.migrated-from-stackwell'

const ALLOWED_SNAPSHOT_RE = /^(inventory-[0-9a-f-]+|pre-migration-v\d+-[0-9a-f]+)\.json$/

export type LegacyMigrationResult =
  | { status: 'migrated'; snapshotsCopied: number; windowCopied: boolean; sha256: string }
  | {
      status: 'skipped'
      reason:
        | 'already-migrated'
        | 'destination-has-data'
        | 'same-directory'
        | 'no-legacy-save'
        | 'corrupt-legacy-save'
    }

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

function isRegularFile(filePath: string) {
  try {
    return fs.lstatSync(filePath).isFile()
  } catch {
    return false
  }
}

/**
 * One-time, strictly COPY-ONLY legacy data migration from a sibling `Stackwell`
 * userData directory into `Haultick`.
 *
 * Safety invariants:
 * - Never writes to, renames from, deletes, or modifies anything in `Stackwell`.
 * - Resolves the legacy source ONLY as a sibling directory of `targetDir`, so
 *   isolated `--user-data-dir` profiles never touch real `%AppData%\Stackwell`.
 * - Skips immediately if `targetDir` already has an `inventory.json`, snapshots,
 *   or a migration marker.
 * - Verifies `inventory.json` parses cleanly and matches SHA-256 after copy,
 *   writing the completion marker last for crash-safe idempotency.
 */
export function migrateLegacyStackwellData(
  targetDir: string,
  legacySourceDir = path.join(path.dirname(path.resolve(targetDir)), LEGACY_FOLDER_NAME),
): LegacyMigrationResult {
  const destRoot = path.resolve(targetDir)
  const srcRoot = path.resolve(legacySourceDir)

  if (destRoot === srcRoot) {
    return { status: 'skipped', reason: 'same-directory' }
  }

  const markerPath = path.join(destRoot, MIGRATION_MARKER)
  if (fs.existsSync(markerPath)) {
    return { status: 'skipped', reason: 'already-migrated' }
  }

  const destInventory = path.join(destRoot, 'inventory.json')
  const destSnapshotsDir = path.join(destRoot, 'snapshots')
  const destHasSnapshots =
    fs.existsSync(destSnapshotsDir) &&
    fs.readdirSync(destSnapshotsDir).some((f) => ALLOWED_SNAPSHOT_RE.test(f))

  if (fs.existsSync(destInventory) || destHasSnapshots) {
    return { status: 'skipped', reason: 'destination-has-data' }
  }

  const srcInventory = path.join(srcRoot, 'inventory.json')
  if (!isRegularFile(srcInventory)) {
    return { status: 'skipped', reason: 'no-legacy-save' }
  }

  let rawBytes: Buffer
  try {
    rawBytes = fs.readFileSync(srcInventory)
    const parsed = JSON.parse(rawBytes.toString('utf8').replace(/^\uFEFF/, ''))
    validate(parsed)
  } catch {
    return { status: 'skipped', reason: 'corrupt-legacy-save' }
  }

  const expectedHash = sha256(rawBytes)
  fs.mkdirSync(destSnapshotsDir, { recursive: true })

  // 1. Copy allowlisted snapshot JSON files first (read-only on source).
  let snapshotsCopied = 0
  const srcSnapshotsDir = path.join(srcRoot, 'snapshots')
  if (fs.existsSync(srcSnapshotsDir)) {
    for (const name of fs.readdirSync(srcSnapshotsDir)) {
      if (!ALLOWED_SNAPSHOT_RE.test(name)) continue
      const srcSnap = path.join(srcSnapshotsDir, name)
      if (!isRegularFile(srcSnap)) continue
      try {
        const snapBytes = fs.readFileSync(srcSnap)
        atomic(path.join(destSnapshotsDir, name), snapBytes)
        snapshotsCopied++
      } catch {
        /* Best-effort snapshot copy; primary inventory.json integrity is verified below. */
      }
    }
  }

  // 2. Copy optional window.json if present and valid JSON.
  let windowCopied = false
  const srcWindow = path.join(srcRoot, 'window.json')
  if (isRegularFile(srcWindow)) {
    try {
      const winBytes = fs.readFileSync(srcWindow)
      JSON.parse(winBytes.toString('utf8'))
      atomic(path.join(destRoot, 'window.json'), winBytes)
      windowCopied = true
    } catch {
      /* Window geometry is optional. */
    }
  }

  // 3. Atomically copy primary inventory.json verbatim and verify SHA-256 readback.
  atomic(destInventory, rawBytes)
  const copiedBytes = fs.readFileSync(destInventory)
  const actualHash = sha256(copiedBytes)
  if (actualHash !== expectedHash) {
    throw Error('Legacy migration integrity verification failed.')
  }

  // 4. Write completion marker last so partial runs retry cleanly on next launch.
  atomic(
    markerPath,
    JSON.stringify(
      {
        migratedAt: new Date().toISOString(),
        sourceFolder: LEGACY_FOLDER_NAME,
        snapshotsCopied,
        windowCopied,
        sha256: actualHash,
      },
      null,
      2,
    ) + '\n',
  )

  return { status: 'migrated', snapshotsCopied, windowCopied, sha256: actualHash }
}
