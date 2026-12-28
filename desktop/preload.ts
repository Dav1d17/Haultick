import { contextBridge, ipcRenderer as ipc } from 'electron'
import type { API, UpdateState } from '../src/api'

const api: API = {
  read: () => ipc.invoke('read'),
  save: (data, wipe, revision, restore = false) => ipc.invoke('save', data, wipe, revision, restore),
  history: () => ipc.invoke('history'),
  restore: (id, title) => ipc.invoke('restore', id, title),
  download: (data, format, period) => ipc.invoke('download', data, format, period),
  action: (a) => ipc.invoke('action', a),
  appInfo: () => ipc.invoke('appInfo'),
  openExternal: (url) => ipc.invoke('openExternal', url),
  trackPackage: (input) => ipc.invoke('trackPackage', input),
  updaterState: () => ipc.invoke('updater:state'),
  checkUpdates: () => ipc.invoke('updater:check'),
  downloadUpdate: () => ipc.invoke('updater:download'),
  installUpdate: () => ipc.invoke('updater:install'),
  onUpdaterState: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => cb(state)
    ipc.on('updater:state', listener)
    return () => ipc.removeListener('updater:state', listener)
  },
}

contextBridge.exposeInMainWorld('haultick', api)
