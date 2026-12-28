import { SCHEMA_VERSION } from '../src/model'
import type { Action, Format } from '../src/api'

const ALLOWED_ACTIONS = new Set<Action>(['minimize', 'maximize', 'close', 'folder', 'ready'])
const ALLOWED_FORMATS = new Set<Format>(['xlsx', 'csv', 'json'])
const ALLOWED_REPO_ORIGIN = 'https://github.com'
const ALLOWED_REPO_PREFIX = '/Dav1d17/Haultick'

export function isSafeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 512 || /[\r\n\t\0]/.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') return null
    if (parsed.origin !== ALLOWED_REPO_ORIGIN || parsed.username || parsed.password) return null
    const pathname = parsed.pathname
    const isExactRepo = pathname === ALLOWED_REPO_PREFIX || pathname === ALLOWED_REPO_PREFIX + '/'
    const isAllowedSubpath =
      pathname.startsWith(ALLOWED_REPO_PREFIX + '/blob/') ||
      pathname.startsWith(ALLOWED_REPO_PREFIX + '/releases') ||
      pathname.startsWith(ALLOWED_REPO_PREFIX + '/issues')
    if (!isExactRepo && !isAllowedSubpath) return null
    return parsed.href
  } catch {
    return null
  }
}

export function validateSavePayload(input: unknown, wipe: unknown, revision: unknown) {
  if (
    typeof wipe !== 'boolean' ||
    typeof revision !== 'string' ||
    revision.length === 0 ||
    revision.length > 200 ||
    !input ||
    typeof input !== 'object' ||
    ![3, 4, 5, SCHEMA_VERSION].includes((input as Record<string, unknown>).schemaVersion as number)
  ) {
    throw Error('Invalid request')
  }
}

export function validateAction(action: unknown): Action {
  if (typeof action !== 'string' || !ALLOWED_ACTIONS.has(action as Action)) {
    throw Error('Unknown window action')
  }
  return action as Action
}

export function validateFormat(format: unknown): Format {
  if (typeof format !== 'string' || !ALLOWED_FORMATS.has(format as Format)) {
    throw Error('Unknown format')
  }
  return format as Format
}

export class QuitFlusher {
  private inFlight = new Set<Promise<unknown>>()
  private debounced = new Map<string, { timer: ReturnType<typeof setTimeout>; fn: () => void }>()

  get hasPending() {
    return this.inFlight.size > 0 || this.debounced.size > 0
  }

  track<T>(promise: Promise<T>): Promise<T> {
    this.inFlight.add(promise)
    promise.finally(() => {
      this.inFlight.delete(promise)
    })
    return promise
  }

  schedule(key: string, fn: () => void, delayMs: number) {
    const existing = this.debounced.get(key)
    if (existing) clearTimeout(existing.timer)
    const timer = setTimeout(() => {
      this.debounced.delete(key)
      try {
        fn()
      } catch {
        /* Debounced background persistence is best-effort. */
      }
    }, delayMs)
    this.debounced.set(key, { timer, fn })
  }

  flushSync() {
    for (const [key, entry] of [...this.debounced.entries()]) {
      clearTimeout(entry.timer)
      this.debounced.delete(key)
      try {
        entry.fn()
      } catch {
        /* Ignore optional persistence errors during shutdown. */
      }
    }
  }

  async flush(timeoutMs = 5000) {
    this.flushSync()
    if (this.inFlight.size === 0) return
    const deadline = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
    const drain = (async () => {
      while (this.inFlight.size > 0) {
        await Promise.allSettled([...this.inFlight])
      }
    })()
    await Promise.race([drain, deadline])
  }
}
