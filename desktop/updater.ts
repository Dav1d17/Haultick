import fs from 'node:fs'
import path from 'node:path'
import type { UpdateState } from '../src/api'
import { releaseHighlights, type ReleaseInfo } from '../src/releaseNotes'

export const RELEASES_URL = 'https://github.com/Dav1d17/Haultick/releases'

export interface AutoUpdaterLike {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  autoRunAppAfterInstall: boolean
  allowPrerelease: boolean
  on(event: 'checking-for-update', listener: () => void): unknown
  on(event: 'update-available', listener: (info: ReleaseInfo) => void): unknown
  on(event: 'update-not-available', listener: (info: { version: string }) => void): unknown
  on(event: 'download-progress', listener: (info: { percent: number }) => void): unknown
  on(event: 'update-downloaded', listener: (info: ReleaseInfo) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
}

export function isPortableRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.PORTABLE_EXECUTABLE_FILE || env.PORTABLE_EXECUTABLE_DIR)
}

export function hasHttpsSafeUpdateConfig(configPath: string): boolean {
  try {
    if (!fs.existsSync(configPath)) return false
    const text = fs.readFileSync(configPath, 'utf8')
    if (/\bhttp:\/\//i.test(text)) return false
    return /provider:\s*github/i.test(text) && /repo:\s*Haultick/i.test(text)
  } catch {
    return false
  }
}

export function formatUpdaterError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '')
  const lower = raw.toLowerCase()
  if (
    lower.includes('enotfound') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_name_not_resolved') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('network')
  ) {
    return 'Unable to reach GitHub. Check your internet connection and try again.'
  }
  if (lower.includes('403') || lower.includes('429') || lower.includes('rate limit')) {
    return 'GitHub rate limit reached. Try checking again in a few minutes.'
  }
  if (lower.includes('404') || lower.includes('no published versions')) {
    return 'No published update feed found yet. Check GitHub Releases manually.'
  }
  if (lower.includes('sha512') || lower.includes('checksum') || lower.includes('signature')) {
    return 'Update verification failed. Download the latest installer from GitHub Releases.'
  }
  return 'Could not check for updates right now. Try again later.'
}

export type UpdateControllerOptions = {
  currentVersion: string
  isPackaged: boolean
  isPortable: boolean
  updateConfigPath: string
  adapter?: AutoUpdaterLike
  onStateChange?: (state: UpdateState) => void
  onBeforeInstall?: () => Promise<void>
}

export class UpdateController {
  private state: UpdateState
  private adapter?: AutoUpdaterLike
  private onStateChange?: (state: UpdateState) => void
  private onBeforeInstall?: () => Promise<void>
  private checking = false
  private downloading = false

  constructor(options: UpdateControllerOptions) {
    this.onStateChange = options.onStateChange
    this.onBeforeInstall = options.onBeforeInstall

    if (options.isPortable) {
      this.state = {
        status: 'portable',
        currentVersion: options.currentVersion,
        message: 'Portable build — download updates manually from GitHub Releases.',
        releasesUrl: RELEASES_URL,
      }
      return
    }

    if (!options.isPackaged || !hasHttpsSafeUpdateConfig(options.updateConfigPath)) {
      this.state = {
        status: 'unavailable',
        currentVersion: options.currentVersion,
        message: 'In-app updates are available in the installed Windows release.',
        releasesUrl: RELEASES_URL,
      }
      return
    }

    this.state = {
      status: 'idle',
      currentVersion: options.currentVersion,
      releasesUrl: RELEASES_URL,
    }

    if (options.adapter) {
      this.bindAdapter(options.adapter)
    }
  }

  private bindAdapter(adapter: AutoUpdaterLike) {
    this.adapter = adapter
    // Never download or restart behind the user's back.
    adapter.autoDownload = false
    adapter.autoInstallOnAppQuit = false
    adapter.autoRunAppAfterInstall = true
    adapter.allowPrerelease = false

    adapter.on('checking-for-update', () => {
      this.emit({
        status: 'checking',
        currentVersion: this.state.currentVersion,
        message: 'Checking for updates…',
        releasesUrl: RELEASES_URL,
      })
    })

    adapter.on('update-available', (info) => {
      this.checking = false
      this.emit({
        status: 'available',
        currentVersion: this.state.currentVersion,
        version: info.version,
        highlights: releaseHighlights(info),
        message: `Update v${info.version} available`,
        releasesUrl: RELEASES_URL,
      })
    })

    adapter.on('update-not-available', () => {
      this.checking = false
      this.emit({
        status: 'up-to-date',
        currentVersion: this.state.currentVersion,
        message: 'Up to date',
        releasesUrl: RELEASES_URL,
      })
    })

    adapter.on('download-progress', (info) => {
      const pct = Math.max(0, Math.min(100, Math.round(info.percent || 0)))
      this.emit({
        status: 'downloading',
        currentVersion: this.state.currentVersion,
        version: this.state.version,
        highlights: this.state.highlights,
        percent: pct,
        message: `Downloading update… ${pct}%`,
        releasesUrl: RELEASES_URL,
      })
    })

    adapter.on('update-downloaded', (info) => {
      this.downloading = false
      this.emit({
        status: 'downloaded',
        currentVersion: this.state.currentVersion,
        version: info.version,
        highlights: info.version === this.state.version && this.state.highlights?.length
          ? this.state.highlights
          : releaseHighlights(info),
        percent: 100,
        message: `Update v${info.version} ready to install`,
        releasesUrl: RELEASES_URL,
      })
    })

    adapter.on('error', (err) => {
      this.checking = false
      this.downloading = false
      this.emit({
        status: 'error',
        currentVersion: this.state.currentVersion,
        version: this.state.version,
        message: formatUpdaterError(err),
        releasesUrl: RELEASES_URL,
      })
    })
  }

  private emit(next: UpdateState) {
    this.state = next
    this.onStateChange?.(next)
  }

  getState(): UpdateState {
    return { ...this.state }
  }

  async checkForUpdates(): Promise<UpdateState> {
    if (!this.adapter) return this.getState()
    if (this.checking || this.downloading || this.state.status === 'downloaded') {
      return this.getState()
    }
    this.checking = true
    this.emit({
      status: 'checking',
      currentVersion: this.state.currentVersion,
      message: 'Checking for updates…',
      releasesUrl: RELEASES_URL,
    })
    try {
      await this.adapter.checkForUpdates()
    } catch (err) {
      this.checking = false
      this.emit({
        status: 'error',
        currentVersion: this.state.currentVersion,
        message: formatUpdaterError(err),
        releasesUrl: RELEASES_URL,
      })
    } finally {
      this.checking = false
    }
    return this.getState()
  }

  async downloadUpdate(): Promise<UpdateState> {
    if (!this.adapter || this.state.status !== 'available' || this.downloading) {
      return this.getState()
    }
    this.downloading = true
    this.emit({
      status: 'downloading',
      currentVersion: this.state.currentVersion,
      version: this.state.version,
      highlights: this.state.highlights,
      percent: 0,
      message: 'Downloading update… 0%',
      releasesUrl: RELEASES_URL,
    })
    try {
      await this.adapter.downloadUpdate()
    } catch (err) {
      this.downloading = false
      this.emit({
        status: 'error',
        currentVersion: this.state.currentVersion,
        version: this.state.version,
        message: formatUpdaterError(err),
        releasesUrl: RELEASES_URL,
      })
    } finally {
      this.downloading = false
    }
    return this.getState()
  }

  async installUpdate(): Promise<void> {
    if (!this.adapter || this.state.status !== 'downloaded') return
    await this.onBeforeInstall?.()
    this.adapter.quitAndInstall(false, true)
  }
}

export function defaultUpdateConfigPath(resourcesPath = process.resourcesPath): string {
  return path.join(resourcesPath || '', 'app-update.yml')
}
