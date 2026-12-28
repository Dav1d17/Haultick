import type { Data } from './model'

export type Receipt = { saved: number; warning: string; snapshots: number; revision: string }
export type Snapshot = Receipt & { data: Data; blocked?: boolean }
export type Format = 'xlsx' | 'csv' | 'json'
export type Action = 'minimize' | 'maximize' | 'close' | 'folder' | 'ready'

export type AppInfo = {
  version: string
  platform: string
  arch: string
  osRelease: string
  electron: string
  isPortable: boolean
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error'
  | 'portable'
  | 'unavailable'

export type UpdateState = {
  status: UpdateStatus
  currentVersion: string
  version?: string
  highlights?: string[]
  percent?: number
  message?: string
  releasesUrl: string
}

export type RecoveryPoint = {
  id: string
  reason: string
  modified?: number
  products?: number
  sales?: number
}

export interface API {
  history: () => Promise<RecoveryPoint[]>
  read: () => Promise<Snapshot>
  save: (data: Data, wipe: boolean, revision: string, restore?: boolean) => Promise<Receipt>
  restore: (id?: string, title?: string) => Promise<{ data: Data; modified: number; name: string } | null>
  download: (data: Data, format: Format, period?: import('./reporting').Period) => Promise<boolean>
  action: (a: Action) => Promise<void>
  appInfo: () => Promise<AppInfo>
  openExternal: (url: string) => Promise<boolean>
  trackPackage: (input: string) => Promise<boolean>
  updaterState: () => Promise<UpdateState>
  checkUpdates: () => Promise<UpdateState>
  downloadUpdate: () => Promise<UpdateState>
  installUpdate: () => Promise<void>
  onUpdaterState: (cb: (state: UpdateState) => void) => () => void
}

declare global {
  interface Window {
    haultick?: API
  }
}
