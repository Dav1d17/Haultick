import type { API, Snapshot } from './api'
import { blank, demo, validate, type Data } from './model'

export type Mode =
  | 'edit'
  | 'stay'
  | 'pref'
  | 'layout'
  | 'meta'
  | 'undo'
  | 'demo'
  | 'wipe'
  | 'restore'
export type Commit = (data: Data, message: string, mode?: Mode) => Promise<boolean>
const destructive = (mode?: Mode) => mode === 'wipe' || mode === 'restore'
export const replacesInventory = (mode: Mode) => destructive(mode) || mode === 'demo'

export type State = Snapshot & { generation: number; previous?: Data }

// One writer per renderer. A command built from an old render must never borrow
// the revision of a newer inventory, even when both contain identical bytes.
export class InventorySession {
  current: State
  private pending?: Promise<State | undefined>
  private active?: Mode

  constructor(snapshot: Snapshot, private api: Pick<API, 'save' | 'restore'>) {
    this.current = { ...snapshot, generation: 0 }
  }

  get canUndo() {
    if (!this.active) return !!this.current.previous
    return !destructive(this.active) && this.active !== 'undo'
  }

  async save(generation: number, next: Data, mode: Mode): Promise<State | undefined> {
    if (generation !== this.current.generation || destructive(this.active)) return
    if (this.pending && !destructive(mode)) {
      if (mode === 'undo' && !this.canUndo) return
      if (mode === 'demo' && this.active === 'demo') return
      if (mode !== 'undo' && mode !== 'demo') throw Error('Still saving')
    }
    const task = this.publish(this.pending, next, mode)
    this.active = mode
    this.pending = task
    try {
      return await task
    } finally {
      if (this.pending === task) {
        this.pending = undefined
        this.active = undefined
      }
    }
  }

  private async publish(prior: Promise<State | undefined> | undefined, next: Data, mode: Mode) {
    // Drain the outstanding IPC write before using its receipt. A failed
    // edit must not cause Undo to undo an unrelated earlier edit.
    if (prior) {
      try {
        await prior
      } catch {
        if (mode === 'undo') return
      }
    }
    const { data, previous, revision, blocked } = this.current
    if (blocked && (!destructive(mode) || !revision)) throw Error('Protected inventory')
    if (mode === 'undo') {
      if (!previous) return
      next = previous
    }
    if (mode === 'demo') {
      if (data.items.length || data.sales.length) throw Error('Inventory is not empty')
      next = demo(data)
    }
    if (mode === 'restore') {
      try {
        const backup = await this.api.restore()
        if (!backup) return
        next = backup
      } catch (cause) {
        throw Error('Invalid backup', { cause })
      }
    }
    let clean: Data
    try {
      clean = mode === 'wipe' ? blank() : validate(next)
    } catch (cause) {
      throw Error('Invalid inventory', { cause })
    }
    let undo: Data | undefined = data
    if (mode === 'layout') undo = previous && { ...previous, split: clean.split }
    if (mode === 'pref')
      undo = previous && {
        ...previous,
        theme: clean.theme,
        currency: clean.currency,
        low: clean.low,
        autoCheckUpdates: clean.autoCheckUpdates,
      }
    if (mode === 'meta')
      undo = previous && {
        ...previous,
        lastBackupAt: clean.lastBackupAt,
        entriesSinceBackup: clean.entriesSinceBackup,
      }
    if (destructive(mode) || mode === 'undo') undo = undefined
    const receipt = await this.api.save(clean, mode === 'wipe', revision)
    this.current = {
      ...receipt,
      data: clean,
      previous: undo,
      generation: this.current.generation + 1,
    }
    return this.current
  }
}
