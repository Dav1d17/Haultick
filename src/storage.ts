import type { API, Snapshot, UpdateState } from './api'
import { blank, validate } from './model'

const RELEASES_URL = 'https://github.com/Dav1d17/Haultick/releases'

function browserStore(): API {
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('haultick-dev', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('state')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  const desktop = async () => {
    throw Error('Available in the desktop app.')
  }
  const unavailableUpdate: UpdateState = {
    status: 'unavailable',
    currentVersion: '0.0.0-dev',
    message: 'Auto-updates are available in the installed desktop app.',
    releasesUrl: RELEASES_URL,
  }
  return {
    async read() {
      const database = await db
      return new Promise<Snapshot>((resolve, reject) => {
        const req = database.transaction('state').objectStore('state').get(1)
        req.onsuccess = () => {
          try {
            resolve({
              data: validate(req.result?.data ?? blank()),
              saved: req.result?.saved || 0,
              warning: '',
              snapshots: 0,
              revision: '',
            })
          } catch (e) {
            reject(e)
          }
        }
        req.onerror = () => reject(req.error)
      })
    },
    async save(data, wipe) {
      const database = await db,
        saved = Date.now()
      return new Promise<import('./api').Receipt>((resolve, reject) => {
        const tx = database.transaction('state', 'readwrite')
        tx.objectStore('state').put({ data: wipe ? blank() : validate(data), saved }, 1)
        tx.oncomplete = () => resolve({ saved, warning: '', snapshots: 0, revision: '' })
        tx.onabort = () => reject(tx.error)
      })
    },
    action: desktop,
    history: desktop,
    restore: desktop,
    download: desktop,
    appInfo: async () => ({
      version: '0.0.0-dev',
      platform: 'browser',
      arch: 'web',
      osRelease: 'dev',
      electron: 'browser',
      isPortable: false,
    }),
    openExternal: async () => false,
    trackPackage: async () => false,
    updaterState: async () => unavailableUpdate,
    checkUpdates: async () => unavailableUpdate,
    downloadUpdate: async () => unavailableUpdate,
    installUpdate: async () => {},
    onUpdaterState: () => () => {},
  }
}

export const api =
  window.haultick ??
  (import.meta.env.DEV || import.meta.env.MODE === 'test' ? browserStore() : undefined)
