import { useLayoutEffect, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  Package,
  Settings as Gear,
  Plus,
  Minus,
  Square,
  X,
  Search,
  CheckCircle2,
  Undo2,
  Moon,
  Sun,
  ArrowRight,
  TriangleAlert,
  FolderOpen,
} from 'lucide-react'
import { blank, demo, categoryLabel, money, batchCost, calculate, markBatchDelivered, needsBackupNudge, norm, today } from './model'
import { conversion } from './ledger'
import { trackingMatches } from './tracking'
import { changes, count, Review, Impact, backupError, type Question, type Ask } from './Review'
import { periodReport, periods, type Period } from './reporting'
import { Dashboard } from './Dashboard'
import { Management, Details, type Panel, type Remove, type Scope } from './Management'
import { ReturnForm } from './ReturnForm'
import { OrderForm } from './OrderForm'
import { ItemForm, SaleForm } from './Forms'
import { InventorySession, replacesInventory, type Commit, type State } from './session'
import { Settings, updateLabel } from './Settings'
import { api } from './storage'
import type { AppInfo, UpdateState } from './api'
import logo from './logo.svg'
import '@fontsource-variable/inter/wght.css'
import './style.css'

const isMac = /Mac/i.test(navigator.platform)
const modKey = isMac ? '⌘' : 'Ctrl '

function Modal({
  title,
  close,
  drawer,
  recording,
  children,
}: {
  title: string
  close: () => void
  drawer: boolean
  recording: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const field =
      dialog.querySelector<HTMLInputElement>('[data-initial]') ??
      dialog.querySelector<HTMLInputElement>('input:not([readonly])')
    if (!drawer && field) {
      field.focus()
      field.select()
    }
    return () => dialog.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className={drawer ? 'drawer' + (title === 'Settings' ? '' : ' details') : ''}
      ref={ref}
      data-recording={recording || undefined}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return
        const b = ref.current.getBoundingClientRect()
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
          close()
      }}
    >
      <div className="modalHeader">
        <h2 dir="auto" title={title} className="dialogTitle selectable">
          {title}
        </h2>
        <button title="Close panel" aria-label="Close panel" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      <div className="modalBody scroll">{children}</div>
    </dialog>
  )
}

const media = window.matchMedia('(prefers-color-scheme: dark)')
function draftState() {
  const form = document.querySelector('dialog[data-recording] form')
  if (!form) return ''
  return JSON.stringify([form.getAttribute('data-state'), ...Array.from(
    form.querySelectorAll<HTMLInputElement>('input,textarea,select,button[aria-pressed]'),
    el => [el.value, el.checked, el.getAttribute('aria-pressed')],
  )])
}

type Choice = { batches?: { trackingNote?: string }[]; label: string; search?: string; run: () => void; hint?: string; tag?: string }

function Commands({ actions, items }: { actions: Choice[]; items: Choice[] }) {
  const [query, search] = useState(''),
    [index, pick] = useState(0)
  const q = norm(query).replace(/\s+/gu, ' ')
  const matches = [...actions, ...items]
    .filter((a) => norm(a.label + ' ' + (a.search || '')).includes(q) ||
      a.batches?.some(b => trackingMatches(b.trackingNote, q)))
    .slice(0, q ? undefined : 50)
  useLayoutEffect(() => {
    document.getElementById('command-' + index)?.scrollIntoView({ block: 'nearest' })
  }, [index, query])
  return (
    <div className="commands">
      <div className="commandsSearch">
        <input
          dir="auto"
          role="combobox" aria-label="Quick actions" aria-controls="command-list"
          aria-expanded="true" aria-autocomplete="list"
          aria-activedescendant={matches[index] ? 'command-' + index : undefined}
          placeholder="Find an item, category, tracking #, or action…"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            pick(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              matches[index]?.run()
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next = Math.max(
                0,
                Math.min(matches.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)),
              )
              pick(next)
              document.getElementById('command-' + next)?.scrollIntoView({ block: 'nearest' })
            }
          }}
        />
      </div>
      {!matches.length && <p>{q.includes('undo')
        ? 'Nothing to undo. Save a change first.' : 'No items or actions match your search.'}</p>}
      <div id="command-list" role="listbox" aria-label="Actions and items">
      {matches.map(({ label, run, hint, tag }, j) => (
        <button role="option" tabIndex={-1} aria-selected={j === index} onMouseDown={e => e.preventDefault()} id={'command-' + j} key={j} className={j === index ? 'selected' : ''} onClick={run}>
          <bdi className="truncate">{label}</bdi>
          {hint ? <kbd>{hint}</kbd> : tag ? <small className="cmdTag">{tag}</small> : <ArrowRight />}
        </button>
      ))}
      </div>
    </div>
  )
}

function App() {
  const session = useRef<InventorySession | null>(null)
  const [state, syncState] = useState<State>(() => ({
    data: blank(),
    saved: 0,
    snapshots: 0,
    revision: '',
    generation: 0,
    warning: '',
    blocked: true,
  }))
  const { data: d, saved, snapshots, blocked, warning, previous, generation } = state
  const renderedSession = session.current
  const [ready, start] = useState(false)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [updateState, setUpdateState] = useState<UpdateState | null>(null)
  const [page, navigate] = useState(0),
    [panel, open] = useState<Panel | null>(null),
    [scope, setScope] = useState<Scope>({})
  const real = useRef<InventorySession | null>(null)
  const [sample, setSample] = useState(false)
  const [parent, setParent] = useState<string>()
  const detailId = panel?.kind === 'detail' ? panel.id : parent
  const [chartYear, setChartYear] = useState('')
  const [inventoryKey, resetViews] = useState(0)
  const [toast, message] = useState<{ text: string; undo?: boolean; issue?: boolean } | null>(null)
  const [date, day] = useState(today()),
    [system, updateSystem] = useState(media.matches)
  const dark = d.theme === 'system' ? system : d.theme === 'dark'
  const r = useMemo(() => calculate(d), [d])
  const fmt = (n: number) => money(n, d.currency)
  const [period, setPeriod] = useState<Period>('All time')
  const report = useMemo(() => periodReport(r,period,date), [r,period,date])
  const [question, setQuestion] = useState<Question>()
  const pending = useRef<((yes: boolean) => void) | null>(null)
  const ask: Ask = prompt => new Promise(resolve => {
    if (pending.current) return resolve(false)
    pending.current = resolve
    setQuestion(prompt)
  })
  const answer = (yes: boolean) => {
    const resolve = pending.current
    pending.current = null
    setQuestion(undefined)
    resolve?.(yes)
  }
  const recording = panel?.kind === 'return' || panel?.kind === 'metadata' || panel?.kind === 'item' || panel?.kind === 'sale'
  const initial = useRef('')
  const writing = useRef(0)
  const origin = useRef<HTMLElement | null>(null)
  const lastField = useRef<HTMLElement | null>(null)
  const close = () => {
    open(parent ? { kind: 'detail', id: parent } : null)
    setParent(undefined)
  }
  const dismiss = async (exit = false) => {
    if (writing.current) return
    const dirty = recording && !!document.querySelector('dialog[data-recording]') && initial.current !== draftState()
    if (dirty && !await ask({
      title: 'Discard changes?', cancel: 'Keep editing', accept: 'Discard changes',
      content: 'Your unsaved entries will be lost. Undo only works after saving.',
    })) {
      requestAnimationFrame(() => lastField.current?.focus({ preventScroll: true }))
      return
    }
    initial.current = ''
    close()
    if (exit) requestAnimationFrame(() => void api?.action('close'))
  }
  useLayoutEffect(() => {
    if (recording) initial.current = draftState()
    else lastField.current = null
    if (!panel) {
      if (origin.current && !origin.current.isConnected && page) {
        if (origin.current.classList.contains('entryMain'))
          message({ text: 'This row is no longer in the filtered list. Check the search or clear filters.' })
        document.getElementById('inventorySearch')?.focus()
      } else origin.current?.focus({ preventScroll: true })
      origin.current = null
    }
  }, [panel])
  useLayoutEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (writing.current || pending.current || (recording && document.querySelector('dialog[data-recording]') && initial.current !== draftState())) {
        e.preventDefault()
        e.returnValue = false
        if (!pending.current && !writing.current) void dismiss(true)
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  })
  const notify = (text: string, issue = false) => message({ text, issue })
  const add = () => open({ kind: 'item' })
  const sell = () => open({ kind: 'sale' })
  const go = (n: number, initial: Scope = {}) => {
    navigate(n)
    setScope(initial)
    close()
    if (n && Object.keys(initial).length)
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.scope')?.focus())
  }
  const toggleSample = () => {
    if (writing.current || blocked || !session.current) return
    if (real.current) {
      session.current = real.current
      real.current = null
    } else {
      if (d.items.length || d.sales.length) return
      real.current = session.current
      session.current = new InventorySession({
        data: demo({ ...blank(), theme: d.theme, currency: d.currency }),
        revision: 'sample', warning: '', saved: 0, snapshots: 0,
      }, {
        restore: async () => null,
        save: async () => ({ revision: 'sample', saved: Date.now(), warning: '', snapshots: 0 }),
      })
    }
    syncState(session.current.current)
    setChartYear('')
    setSample(!!real.current)
    message(null)
    resetViews(k => k + 1)
    go(0)
  }
  const quick = () => open((cur) => (cur?.kind === 'quick' ? null : { kind: 'quick' }))
  const settings = () => open({ kind: 'settings' })

  useEffect(() => {
    const sync = () => {
      day(today())
      updateSystem(media.matches)
    }
    let midnight: ReturnType<typeof setTimeout>
    const schedule = () => {
      const next = new Date()
      next.setHours(24,0,0,0)
      midnight = setTimeout(() => { sync(); schedule() }, Math.max(1,next.getTime()-Date.now()))
    }
    schedule()
    const clock = setInterval(sync, 10000)
    window.addEventListener('focus', sync)
    media.addEventListener('change', sync)
    const warn = (w: string) => syncState((old) => ({ ...old, warning: w }))
    let unsubscribeUpdater: (() => void) | undefined
    if (!api) {
      warn('Desktop storage unavailable. Restart Haultick.')
      start(true)
    } else {
      api
        .appInfo()
        .then(setAppInfo)
        .catch(() => {})
      api
        .updaterState()
        .then(setUpdateState)
        .catch(() => {})
      unsubscribeUpdater = api.onUpdaterState(setUpdateState)
      api
        .read()
        .then((snapshot) => {
          session.current = new InventorySession(snapshot, api!)
          syncState(session.current.current)
        })
        .catch((e) => {
          warn(
            String(e).includes('Unsupported data version')
              ? 'Newer data version detected. Update Haultick before saving.'
              : 'Could not read local data. Check the data folder and restart.',
          )
        })
        .finally(() => start(true))
    }
    return () => {
      clearTimeout(midnight)
      clearInterval(clock)
      window.removeEventListener('focus', sync)
      media.removeEventListener('change', sync)
      unsubscribeUpdater?.()
    }
  }, [])

  useEffect(() => {
    if (ready && window.haultick) requestAnimationFrame(() => void window.haultick!.action('ready'))
  }, [ready])

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => message(null), 9000)
      return () => clearTimeout(timer)
    }
  }, [toast])

  const commit: Commit = async (next, text, mode = 'edit') => {
    if (renderedSession !== session.current) return false
    if (sample && ['meta', 'restore', 'wipe', 'demo'].includes(mode)) return false
    if (!session.current || (blocked && mode !== 'wipe' && mode !== 'restore')) {
      notify('Local data is protected. Check the recovery message.', true)
      return false
    }
    if (mode === 'edit' && d.schemaVersion === 4 &&
        (next.sales.some(s => s.returns) || next.items.some(i => i.sku || i.variant))) {
      next = {...next,schemaVersion:5}
      let proposed
      try { proposed = calculate(next) }
      catch (e) { notify((e as Error).message,true); return false }
      if (!await ask({title:'Use format 5?', accept:'Upgrade and continue',content:<>
        <p>Format 4 → 5 adds variants, SKUs and returns. Older apps cannot open this inventory. Moving-average costing stays the same.</p>
        <p>Haultick verifies a checkpoint of the original file before saving. Restore it to roll back and lose subsequent changes.</p>
        <Impact before={r} after={proposed} /></>})) return false
    }
    if (panel?.kind !== 'return' && (mode === 'edit' || mode === 'stay') && (d.sales.length || panel?.kind === 'item' && panel.batch)) {
      try {
        const proposed = calculate(next)
        if (r.legacy && proposed.items.some(i => i.unmatched >
          (r.items.find(old => old.id === i.id)?.unmatched ?? 0))) {
          notify('This would add unmatched units. Review stock and purchase dates first.', true)
          return false
        }
        const purchase = panel?.kind === 'item' && panel.batch
        const corrected = purchase && (proposed.spent !== r.spent || proposed.left !== r.left ||
          proposed.onTheWay !== r.onTheWay || proposed.stock !== r.stock)
        if ((corrected || changes(r, proposed).affected.length) &&
            !await ask({ title: 'Review correction', accept: 'Apply correction',
              content: <Impact before={r} after={proposed} /> })) return false
      } catch (e) {
        notify((e as Error).message, true)
        return false
      }
    }
    writing.current++
    try {
      if (renderedSession !== session.current) return false
      const result = await session.current.save(generation, next, mode)
      if (!result) {
        if (mode === 'restore') notify('Inventory changed. Review the backup again before restoring.', true)
        return false
      }
      // The main process can deliver a close request between the IPC receipt
      // and React unmounting this form. The accepted draft is already durable.
      if (recording && mode === 'edit') initial.current = draftState()
      syncState(result)
      if (mode === 'layout' || mode === 'meta') return true
      if (
        mode !== 'stay' &&
        mode !== 'pref' &&
        !(
          mode === 'undo' &&
          panel?.kind === 'detail' &&
          result.data.items.some((i) => i.id === panel.id)
        )
      )
        close()
      if (replacesInventory(mode) || (mode === 'undo' && !result.data.items.length)) {
        setScope({})
        resetViews(result.generation)
      }
      message({ text, undo: mode !== 'pref' && !!result.previous })
      return true
    } catch (e) {
      const reason = String(e)
      if (reason.includes('Preview changed')) notify('The preview expired. Review the backup again.', true)
      else if (reason.includes('Checkpoint limit')) notify('Archive older named checkpoints in the snapshots folder before retrying.', true)
      else if (reason.includes('changed')) notify('Data changed on disk. Reopen Haultick.', true)
      else if (reason.includes('Still saving')) notify('Still saving. Please retry.', true)
      else if (reason.includes('Inventory is not empty')) notify('Demo requires empty inventory.', true)
      else if (reason.includes('Invalid backup'))
        notify('Invalid or unreadable backup. No changes made.', true)
      else if (reason.includes('Invalid inventory'))
        notify('Check names, dates, quantities and amounts.', true)
      else notify('Save failed. Check free space and permissions.', true)
      return false
    } finally {
      writing.current--
    }
  }

  const upgrade = async () => {
    if (!window.haultick) return notify('Use the desktop app to save a verified checkpoint.', true)
    try {
      const next = conversion(d)
      const proposed = calculate(next)
      const undated = d.items.flatMap(i => i.batches).filter(b => b.deliveryStatus === 'in_stock' && !b.deliveredDate)
      if (await ask({
        title: 'Review moving average', accept: 'Apply moving average',
        content: <>
          <p>Costs follow receipt and fulfillment dates. IDs, entered amounts, dates, notes and settings stay unchanged.</p>
          <p>Same-day receipts come first, then sales by ID.</p>
          {!!undated.length && <details>
            <summary>Confirm purchase date as receipt date for {count(undated.length, 'batch', 'batches')}</summary>
            {d.items.map(i => i.batches.filter(b => b.deliveryStatus === 'in_stock' && !b.deliveredDate)
              .map(b => <p key={b.id}><bdi>{i.name}</bdi> · {b.date} · {count(b.qty, 'unit')}</p>))}
          </details>}
          {!!proposed.reserved && <p className="warning">Needs review · {count(proposed.reserved, 'unit')} sold before receipt will be reserved.
            Confirm these orders were paid in full and still await fulfillment.</p>}
          <Impact before={r} after={proposed} />
          <p>A verified local checkpoint will be saved first. Older apps cannot open this format.
            Use Undo or restore the checkpoint to roll back.</p>
        </>,
      })) await commit(next, 'Moving average enabled', 'upgrade')
    } catch (e) {
      notify('Needs review · ' + (e as Error).message, true)
    }
  }

  const undo = () => {
    if (session.current?.canUndo) void commit(d, 'Change undone', 'undo')
  }
  const deliver = (itemId: string, batchId: string, qty?: number) => {
    const next = markBatchDelivered(d, itemId, batchId, date, qty)
    void commit(next, 'Batch marked delivered', panel?.kind === 'detail' ? 'stay' : 'edit')
  }
  const changeTheme = () =>
    commit({ ...d, theme: dark ? 'light' : 'dark' }, dark ? 'Light theme' : 'Dark theme', 'pref')
  const backup = async () => {
    close()
    try {
      if (await api!.download(d, 'json')) {
        if (await commit({ ...d, lastBackupAt: Date.now(), entriesSinceBackup: 0 }, 'Export saved', 'meta'))
          notify('Backup verified and saved')
        else notify('Backup verified. The reminder could not be reset.', true)
      }
    } catch (e) {
      notify(backupError(e), true)
    }
  }
  const handleCheckUpdates = () => {
    void api
      ?.checkUpdates()
      .then(setUpdateState)
      .catch(() => notify('Could not check for updates.', true))
  }
  const handleDownloadUpdate = () => {
    void api
      ?.downloadUpdate()
      .then(setUpdateState)
      .catch(() => notify('Could not download update.', true))
  }
  const handleInstallUpdate = () => {
    if (writing.current) return notify('Wait for the current save to finish.', true)
    void api?.installUpdate().catch(() => notify('Could not restart to install update.', true))
  }

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (pending.current || !ready || blocked || e.defaultPrevented || e.isComposing) return
      const typing =
        e.target instanceof HTMLElement && !!e.target.closest('input,textarea,select,[contenteditable]')
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.code === 'KeyK') {
        if (!panel || panel.kind === 'quick') {
          e.preventDefault()
          quick()
          return
        }
      }
      if (
        ctrl &&
        e.code === 'KeyZ' &&
        !e.shiftKey &&
        !typing &&
        session.current?.canUndo &&
        (!panel || panel.kind === 'settings' || panel.kind === 'detail')
      ) {
        e.preventDefault()
        undo()
        return
      }
      if (panel) return
      if ((ctrl && e.code === 'KeyI') || (!isMac && e.altKey && e.code === 'KeyN')) {
        e.preventDefault()
        add()
      }
      if ((ctrl && e.code === 'KeyJ') || (!isMac && e.altKey && e.code === 'KeyS')) {
        e.preventDefault()
        if (d.items.length) sell()
        else notify('Add an inventory item first.')
      }
      if (e.key === '/' && !typing && !ctrl && !e.altKey) {
        e.preventDefault()
        if (!page) go(1)
        else if (!document.getElementById('inventorySearch')?.getClientRects().length)
          document.getElementById('showInventory')?.click()
        requestAnimationFrame(() => {
          const input = document.getElementById('inventorySearch') as HTMLInputElement
          input?.focus()
          input?.select()
        })
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })

  const remove: Remove = async (kind, id) => {
    const mode = panel?.kind === 'detail' ? 'stay' : 'edit'
    const fmt = (n: number) => money(n, d.currency)
    if (kind === 'sale') {
      const s = r.sales.find(s => s.id === id)
      if (!s) return
      if (s.returns) return notify('Keep the original sale. Correct its latest return first.',true)
      if (s.order) return notify('Keep this order’s payment and fulfillment history. Manage the order to cancel outstanding units.', true)
      await commit({ ...d, sales: d.sales.filter(s => s.id !== id) },
        'Deleted ' + s.name + ' sale · ' + fmt(s.total) + ' · ' + s.date, mode)
      return
    }
    const item = r.items.find(i => kind === 'item' ? i.id === id : i.batches.some(b => b.id === id))
    if (!item) return
    const linked = r.sales.filter(s => s.itemId === item.id &&
      (kind === 'item' || s.returns || s.order?.holds.some(h => h.batchId === id)))
    if (linked.length) {
      await ask({ title: 'Keep linked records', accept: 'Got it', cancel: 'Close', content: <>
        <p>Deleting this {kind} would remove purchase history used by {count(linked.length, 'sale')}. Correct the purchase or review the linked sales first.</p>
        {linked.map(s => <p key={s.id}><bdi>{s.name}</bdi> · {s.date} · {s.qty} units · {fmt(s.total)} · {s.reserved} reserved</p>)}
      </> })
      return
    }
    const batches = item.batches.filter(b => kind === 'item' || b.id === id)
    if (!await ask({ title: kind === 'item' ? 'Delete item?' : 'Delete purchase?', accept: 'Delete',
      content: <><p>Remove {count(batches.length, 'purchase')} from stock and spending for <bdi>{item.name}</bdi>?</p>
        {batches.map(b => <p key={b.id}>{b.date} · {count(b.qty, 'unit')} · {fmt(batchCost(b))}</p>)}</> })) return
    if (kind === 'item') await commit({ ...d, items: d.items.filter(i => i.id !== id) },
      'Deleted ' + item.name + ' · ' + fmt(item.spent))
    else await commit({ ...d, items: d.items.map(i => i.id !== item.id ? i :
      { ...i, batches: i.batches.filter(b => b.id !== id) }) },
      'Deleted ' + item.name + ' purchase · ' + fmt(batchCost(batches[0])) + ' · ' + batches[0].date, mode)
  }

  const title =
    panel?.kind === 'return' ? 'Returns & refunds' :
    panel?.kind === 'metadata' ? 'Edit item' :
    panel?.kind === 'item'
      ? panel.batch
        ? 'Edit purchase · ' + panel.batch.date + ' · ' + count(panel.batch.qty, 'unit')
        : panel.id
          ? 'Restock item'
          : 'Add item'
      : panel?.kind === 'sale'
        ? panel.sale
          ? panel.sale.order ? 'Manage order' : 'Edit sale'
          : panel.copy
            ? 'Duplicate sale'
            : 'Record sale'
        : panel?.kind === 'detail'
          ? (r.items.find((i) => i.id === panel.id)?.name ?? 'Item')
          : panel?.kind === 'settings'
            ? 'Settings'
            : 'Quick actions'
  const props = { data: d, r, commit, close: () => void dismiss() }
  const empty = !d.items.length && !d.sales.length
  const backupNeeded = useMemo(() => needsBackupNudge(d).needed, [d])
  const update = updateLabel(updateState)
  const gearBadge = (!sample && backupNeeded) || !!update
  const gearName = ['Settings', update, !sample && backupNeeded && 'Backup due'].filter(Boolean).join(' · ')
  const actions: Choice[] = [
    { label: 'Add item', run: add, hint: modKey + 'I' },
    ...(empty ? [] : [{ label: 'Record sale', run: sell, hint: modKey + 'J' }]),
    ...(previous ? [{ label: 'Undo last change', run: undo, hint: modKey + 'Z' }] : []),
    ...(sample ? [] : [{ label: 'Export JSON backup', run: backup }]),
    { label: 'Toggle theme · ' + (dark ? 'Light' : 'Dark'), run: changeTheme },
    { label: 'Dashboard', run: () => go(0) },
    { label: 'Management', run: () => go(1) },
    { label: 'Settings', run: settings },
  ]
  const notice = toast && (
    <div className="toast" role="status">
      {toast.issue ? <TriangleAlert size={17} /> : <CheckCircle2 size={17} />}
      {toast.text}
      {toast.undo && previous && (
        <button onClick={undo} title={`Undo (${modKey}Z)`}>
          <Undo2 />
          Undo
        </button>
      )}
      <button title="Dismiss" aria-label="Dismiss notification" onClick={() => message(null)}>
        <X />
      </button>
    </div>
  )
  return (
    <div className={'app' + (dark ? ' dark' : '')} onFocusCapture={e => {
      if (recording && e.target.matches('input,textarea,select')) lastField.current = e.target
    }} onClickCapture={e => {
      if (!panel && e.target instanceof Element) origin.current = e.target.closest('button')
    }}>
      {question && <Review question={question} answer={answer} />}
      <header>
        <div className="brand">
          <img src={logo} alt="" />
          Haultick
        </div>
        <nav aria-label="Main navigation">
          {[LayoutDashboard, Package].map((Icon, k) => (
            <button key={k} aria-current={page === k ? "page" : undefined} className={page === k ? 'current' : ''} onClick={() => go(k)}>
              <Icon />
              {k ? 'Management' : 'Dashboard'}
            </button>
          ))}
        </nav>
        <div className="drag" />
        <span role="status" className="sr-only">{update || updateState?.status}</span>
        {sample && <button className="sampleExit" onClick={toggleSample}>Exit sample</button>}
        <button disabled={blocked} className="quick" aria-label="Quick actions" onClick={quick} title="Quick actions">
          <Search />
          <span className="quickLabel">Quick actions</span> <kbd>{modKey}K</kbd>
        </button>
        <button
          className="icon theme"
          title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-description={'Selected theme · ' + d.theme}
          onClick={changeTheme}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
        <button
          className="icon gear"
          title={gearName}
          aria-label={gearName}
          onClick={settings}
        >
          <Gear />
          {gearBadge && <i className="gearDot" aria-hidden="true" />}
        </button>
        <div className="window">
          {[Minus, Square, X].map((Icon, k) => {
            const label = ['Minimize', 'Maximize / Restore', 'Close'][k]
            return (
              <button
                key={k}
                title={label}
                aria-label={label}
                onClick={() => api?.action((['minimize', 'maximize', 'close'] as const)[k])}
              >
                <Icon />
              </button>
            )
          })}
        </div>
      </header>
      <main className={'scroll' + (page ? ' managePage' : '')} key={page + '-' + inventoryKey}>
        <div className="content">
          {sample && <p className="policy">Sample inventory · Changes disappear when you exit or close Haultick.</p>}
          {warning && <div className="warning">{warning}</div>}
          {blocked && ready && (
            <div className="flex gap-2.5 flex-wrap">
              {session.current && <button onClick={settings}>Open Settings</button>}
              {api && (
                <button
                  onClick={() =>
                    api?.action('folder').catch(() => notify('Cannot open data folder.', true))
                  }
                >
                  <FolderOpen />
                  Open data folder
                </button>
              )}
            </div>
          )}
          {ready && !blocked && (
            <>
              {r.legacy && <div className="policy">
                <span>Legacy lifetime average{r.sales.some(s => s.review) && ' · Needs review · Pending cost'}</span>
                <button onClick={upgrade}>Review moving average</button>
              </div>}
              <div className="heading">
                <div>
                  <h1>{page ? 'Management' : 'Dashboard'}</h1>
                  <p>
                    {page
                      ? 'Manage purchases, restocks, and individual sales.'
                      : empty ? 'Start with a purchase or explore a sample shop.' : period + ' · Earnings by fulfillment and return date. Cash, stock and holds are current.'}
                  </p>
                </div>
                {!(empty && !page) && (
                  <div className="flex gap-2.5">
                    <button onClick={add}>
                      <Plus />
                      Add item
                    </button>
                    <button className="primary" disabled={empty} onClick={sell}>
                      <Plus />
                      Record sale
                    </button>
                  </div>
                )}
              </div>
              {page ? (
                <Management
                  key={JSON.stringify(scope)}
                  r={r}
                  open={open}
                  remove={remove}
                  deliver={deliver}
                  date={date}
                  report={report} initial={scope}
                  split={d.split}
                  setSplit={(v) => commit({ ...d, split: v }, 'Layout saved', 'layout')}
                />
              ) : (
                <>
                {!empty && <div className="periodBar">
                  <select aria-label="Reporting period" value={period} onChange={e => setPeriod(e.target.value as Period)}>
                    {periods.map(p => <option key={p}>{p}</option>)}
                  </select>
                  <span>{report.prefix && report.prefix + ' · '}{report.ordered} ordered · {report.sold + report.returned} fulfilled · {report.returned} returned · {report.sold} net · Fees {fmt(report.fees)}</span>
                  <button className="link" onClick={() => ask({title:period + ' · Fulfillments and returns',accept:'Done',informational:true,
                    content:<><p>{report.prefix} · Revenue {fmt(report.revenue)} · Fees {fmt(report.fees)} · COGS {fmt(report.cogs)} · Write-offs {fmt(report.writeOff)} · Profit {fmt(report.profit)}</p>
                    {report.movements.map((m,k) => <div className="reviewBlock" key={k}>
                      <bdi>{m.name}</bdi> · {m.date} · {m.adjustment ? 'Adjustment' : 'Fulfillment'} · {m.qty} units
                      <p>Order {m.sale} · {m.orderDate}</p>
                      <p>Revenue {fmt(m.revenue)} · Fees {fmt(m.fees)} · Cost {fmt(m.cogs)} · Write-off {fmt(m.writeOff ?? 0)} · Profit {fmt(m.profit)}</p>
                    </div>)}</>})}>View movements</button>
                </div>}
                <Dashboard
                  r={report} full={r} period={period}
                  add={add}
                  choice={chartYear} set={setChartYear}
                  ask={ask}
                  sample={sample ? undefined : toggleSample}
                  restore={sample ? undefined : () => open({ kind: 'settings', restore: true })}
                  manage={(s) => go(1, s)}
                  select={(id) => open({ kind: 'detail', id })}
                /></>
              )}
            </>
          )}
        </div>
      </main>
      {detailId && (
        <Modal title={r.items.find(i => i.id === detailId)?.name ?? 'Item'} drawer
          close={() => void dismiss()} recording={false}>
          <Details r={r} id={detailId}
            open={child => { setParent(detailId); open(child) }}
            remove={remove} deliver={deliver} notify={notify} />
          {panel?.kind === 'detail' && notice}
        </Modal>
      )}
      {panel && panel.kind !== 'detail' ? (
        <Modal
          title={title}
          key={panel.kind}
          drawer={panel.kind === 'settings'}
          close={() => void dismiss()}
          recording={recording}
        >
          {panel.kind === 'return' && <ReturnForm {...props} saleId={panel.id} ask={ask} />}
          {panel.kind === 'metadata' && <ItemForm {...props} itemId={panel.id} metadata />}
          {panel.kind === 'item' && <ItemForm {...props} itemId={panel.id} batch={panel.batch} />}
          {panel.kind === 'sale' && (
            panel.sale?.order ? <OrderForm {...props} id={panel.sale.id} /> :
              <SaleForm {...props} itemId={panel.id} sale={panel.sale} copy={panel.copy} />
          )}
          {panel.kind === 'settings' && (
            <Settings
              ask={ask}
              sample={sample}
              period={period} startRestore={!!panel.restore}
              data={d}
              saved={saved}
              snapshots={snapshots}
              appInfo={appInfo}
              updateState={updateState}
              onCheckUpdates={handleCheckUpdates}
              onDownloadUpdate={handleDownloadUpdate}
              onInstallUpdate={handleInstallUpdate}
              commit={commit}
              notify={notify}
            />
          )}
          {panel.kind === 'quick' && (
            <Commands
              actions={actions}
              items={r.items.map((i) => ({
                label: i.name,
                search: categoryLabel(i.groupName),
                batches: i.batches,
                tag: i.left + ' available · ' + money(i.unit, d.currency),
                run: () => open({ kind: 'detail', id: i.id }),
              }))}
            />
          )}
          {(panel.kind === 'settings' || toast?.issue) && notice}
        </Modal>
      ) : (
        !panel && notice
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
