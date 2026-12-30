import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  nativeTheme,
  screen,
  type IpcMainInvokeEvent,
} from 'electron'
import { autoUpdater } from 'electron-updater'
import { Worker } from 'node:worker_threads'
import { createHash } from 'node:crypto'
import { selectPoint } from './history'
import type { RecoveryPoint } from '../src/api'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { readBackup, writeBackup } from './backup'
import { Store, atomic } from './store'
import { migrateLegacyStackwellData } from './migration'
import { loadWindow, saveWindow, clampWindow } from './window'
import { xlsx, csv } from './export'
import {
  QuitFlusher,
  isSafeHttpsUrl,
  validateAction,
  validateFormat,
  validateSavePayload,
} from './security'
import { UpdateController, defaultUpdateConfigPath, isPortableRuntime } from './updater'
import { today, validate } from '../src/model'
import { trackingInfo } from '../src/tracking'

// Lock userData folder name and exact casing consistently across installed, portable, and macOS builds,
// while preserving --user-data-dir overrides for isolated tests.
app.setName('Haultick')
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Haultick'))
}

const flusher = new QuitFlusher()
let win: BrowserWindow | undefined
let flushingQuit = false
let installingUpdate = false

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  })
  app.on('before-quit', (e) => {
    if (installingUpdate) {
      flusher.flushSync()
      return
    }
    if (flusher.hasPending && !flushingQuit) {
      e.preventDefault()
      flushingQuit = true
      void flusher.flush(5000).finally(() => {
        flushingQuit = false
        app.quit()
      })
    } else {
      flusher.flushSync()
    }
  })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(create)
}

function create() {
  const root = app.getPath('userData')
  const file = path.join(root, 'window.json')

  // Safe one-time copy-only migration from legacy sibling `Stackwell` userData folder.
  // Never deletes, moves, or modifies the legacy folder.
  try {
    migrateLegacyStackwellData(root)
  } catch {
    /* Non-fatal: continue startup even if legacy migration encounters an unexpected I/O error. */
  }

  const store = new Store(root)
  // The store hash detects external edits. Also distinguish successive writes
  // of identical data (e.g. blank -> demo -> blank) within this process.
  let generation = 0
  // Bind a restore to the validated preview, even if the source file is replaced.
  let reviewed: string | undefined
  const fingerprint = (data: ReturnType<typeof validate>) =>
    generation + ':' + createHash('sha256').update(JSON.stringify(data)).digest('hex')
  let listing: Promise<RecoveryPoint[]> | undefined
  ipcMain.handle('history', e => {
    check(e)
    return listing ??= new Promise<RecoveryPoint[]>((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'historyWorker.cjs'), { workerData: store.folder })
      worker.once('message', resolve)
      worker.once('error', reject)
      worker.once('exit', () => reject(Error('Unable to load recovery history')))
    }).finally(() => { listing = undefined })
  })
  const prior = loadWindow(file)
  const display = prior ? screen.getDisplayMatching(prior) : screen.getPrimaryDisplay()
  const url = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href

  let initialAutoCheck = false
  try {
    const initial = store.read().data
    nativeTheme.themeSource = initial.theme
    initialAutoCheck = Boolean(initial.autoCheckUpdates)
  } catch {
    nativeTheme.themeSource = 'system'
  }

  const background = () => (nativeTheme.shouldUseDarkColors ? '#111521' : '#f6f7fb')
  const w = (win = new BrowserWindow({
    ...clampWindow(display.workArea, prior),
    frame: process.platform === 'darwin',
    backgroundColor: background(),
    show: false,
    title: 'Haultick',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      devTools: !app.isPackaged,
    },
  }))
  if (process.platform !== 'darwin') w.setMenu(null)
  w.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    const safeUrl = isSafeHttpsUrl(targetUrl)
    if (safeUrl) void shell.openExternal(safeUrl)
    return { action: 'deny' }
  })
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  w.webContents.on('will-redirect', (e) => e.preventDefault())
  w.webContents.on('will-attach-webview', (e) => e.preventDefault())
  w.webContents.session.setPermissionRequestHandler((_contents, _permission, reply) => reply(false))
  w.webContents.session.setPermissionCheckHandler(
    (_contents, permission) => permission === 'clipboard-sanitized-write',
  )
  nativeTheme.on('updated', () => {
    if (!w.isDestroyed()) w.setBackgroundColor(background())
  })
  const persistBounds = () => {
    if (!w.isDestroyed()) saveWindow(file, w.getNormalBounds(), w.isMaximized())
  }
  const scheduleBounds = () => flusher.schedule('window-bounds', persistBounds, 300)
  w.on('resize', scheduleBounds)
  w.on('move', scheduleBounds)
  w.on('close', () => {
    flusher.flushSync()
    try {
      persistBounds()
    } catch {
      /* Window geometry is optional. */
    }
  })

  const portable = isPortableRuntime()
  // Only Windows installers have a published update feed.
  const supportsUpdates = process.platform === 'win32' && app.isPackaged
  const updater = new UpdateController({
    currentVersion: app.getVersion(),
    isPackaged: supportsUpdates,
    isPortable: portable,
    updateConfigPath: defaultUpdateConfigPath(),
    adapter: supportsUpdates && !portable ? autoUpdater : undefined,
    onStateChange: (next) => {
      if (!w.isDestroyed()) w.webContents.send('updater:state', next)
    },
    onBeforeInstall: async () => {
      await flusher.flush(5000)
      installingUpdate = true
    },
  })

  if (initialAutoCheck && supportsUpdates && !portable) {
    const timer = setTimeout(() => {
      if (!w.isDestroyed()) void updater.checkForUpdates()
    }, 6000)
    timer.unref()
  }

  let shown = false
  function check(event: IpcMainInvokeEvent) {
    if (
      event.sender !== w.webContents ||
      event.senderFrame !== w.webContents.mainFrame ||
      event.senderFrame.url !== url
    )
      throw Error('Unexpected frame')
  }
  ipcMain.handle('appInfo', (e) => {
    check(e)
    return {
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      electron: process.versions.electron,
      isPortable: portable,
    }
  })
  ipcMain.handle('openExternal', async (e, rawUrl: unknown) => {
    check(e)
    const safeUrl = isSafeHttpsUrl(rawUrl)
    if (!safeUrl) throw Error('Invalid external URL')
    await shell.openExternal(safeUrl)
    return true
  })
  ipcMain.handle('trackPackage', async (e, input: unknown) => {
    check(e)
    // Build the destination here. Never trust a renderer-supplied URL.
    const tracking = trackingInfo(input)
    if (!tracking) throw Error('Invalid tracking number')
    await shell.openExternal(tracking.url)
    return true
  })
  ipcMain.handle('updater:state', (e) => {
    check(e)
    return updater.getState()
  })
  ipcMain.handle('updater:check', (e) => {
    check(e)
    return updater.checkForUpdates()
  })
  ipcMain.handle('updater:download', (e) => {
    check(e)
    return updater.downloadUpdate()
  })
  ipcMain.handle('updater:install', (e) => {
    check(e)
    return updater.installUpdate()
  })
  ipcMain.handle('read', (e) => {
    check(e)
    const snapshot = store.read()
    return { ...snapshot, revision: generation + ':' + snapshot.revision }
  })
  ipcMain.handle('save', (event, input: unknown, wipe: unknown, revision: unknown, restore: unknown = false) => {
    if (typeof restore !== 'boolean' || (restore && wipe)) throw Error('Invalid operation')
    check(event)
    validateSavePayload(input, wipe, revision)
    const rev = revision as string
    const isWipe = wipe as boolean
    const prefix = generation + ':'
    if (!rev.startsWith(prefix)) throw Error('Inventory changed since this save was prepared.')
    if (restore && reviewed !== fingerprint(validate(input))) throw Error('Preview changed')
    // Store validates before writing. Use the persisted theme without replaying a large shop twice.
    const { theme, ...receipt } = store.save(input, isWipe, rev.slice(prefix.length), restore)
    generation++
    nativeTheme.themeSource = theme
    return { ...receipt, revision: generation + ':' + receipt.revision }
  })
  ipcMain.handle('action', async (e, rawAction: unknown) => {
    check(e)
    const a = validateAction(rawAction)
    switch (a) {
      case 'ready':
        if (!shown) {
          shown = true
          if (prior?.maximized) w.maximize()
          w.show()
        }
        break
      case 'close':
        w.close()
        break
      case 'minimize':
        w.minimize()
        break
      case 'maximize':
        w.isMaximized() ? w.unmaximize() : w.maximize()
        break
      case 'folder':
        if (await shell.openPath(root)) throw Error('Unable to open data folder')
        break
    }
  })
  ipcMain.handle('restore', async (e, id?: unknown, title?: unknown) => {
    check(e)
    reviewed = undefined
    if (id !== undefined) {
      const snapshot = selectPoint(store.folder, id)
      reviewed = fingerprint(snapshot.data)
      return snapshot
    }
    const result = await dialog.showOpenDialog(w, {
      title: typeof title === 'string' && title.length <= 120 ? title : 'Choose a Haultick backup to review',
      properties: ['openFile'],
      filters: [{ name: 'Haultick JSON', extensions: ['json'] }],
    })
    const file = result.canceled ? undefined : result.filePaths[0]
    if (!file) return null
    const preview = readBackup(file)
    reviewed = fingerprint(preview.data)
    return { ...preview, name: path.basename(file) }
  })
  ipcMain.handle('download', async (e, input: unknown, rawFormat: unknown, period?:unknown) => {
    if (period !== undefined && period !== 'All time' && period !== 'Today' && period !== 'This month' && period !== 'This year')
      throw Error('Invalid reporting period.')
    check(e)
    const format = validateFormat(rawFormat)
    const data = validate(input)
    const result = await dialog.showSaveDialog(w, {
      defaultPath: path.join(app.getPath('downloads'), 'Haultick-' + today() + '.' + format),
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    })
    const target = result.canceled ? undefined : result.filePath
    if (!target) return false
    const destination = path.join(fs.realpathSync(path.dirname(target)), path.basename(target))
    const relative = path.relative(fs.realpathSync(root), destination)
    if (!relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
      throw Error('Export outside the app data directory.')
    if (format === 'json') writeBackup(target, data)
    else atomic(target, format === 'xlsx' ? await xlsx(data,period) : csv(data,period))
    return true
  })
  w.loadURL(url)
}
