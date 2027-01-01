import { categoryText, tr, translatedMessage } from './i18n'
import { language, languages, locale, isLanguage, type Language } from './language'
import { count, BackupSummary, backupError, type Ask } from './Review'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Moon,
  Sun,
  Monitor,
  FolderOpen,
  Download,
  Upload,
  FileSpreadsheet,
  FileText,
  Plus,
  X,
  Trash2,
  Check,
  Copy,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
  ChevronDown,
  RefreshCw,
  ArrowDownToLine,
  RotateCcw,
} from 'lucide-react'
import {
  currencyName,
  CURRENCY_MAP,
  formatCurrencyOption,
  formatDebugInfo,
  needsBackupNudge,
  categoryName,
  categoryKey,
  categoryLabel,
  searchCurrencies,
  type Currency,
  type Data,
} from './model'
import { api } from './storage'
import type { Commit } from './session'
import type { RecoveryPoint, AppInfo, Format, UpdateState } from './api'
import logo from './logo.svg'
import changelog from '../CHANGELOG.md?raw'
import { installedHighlights } from './releaseNotes'

const CHANGELOG_URL = 'https://github.com/Dav1d17/Haultick/blob/main/CHANGELOG.md'
const BUG_REPORT_URL = 'https://github.com/Dav1d17/Haultick/issues/new'
const RELEASES_URL = 'https://github.com/Dav1d17/Haultick/releases'

function UpdateBulletin({ state, openLink }: {
  state: UpdateState
  openLink: (url: string) => void
}) {
  const pending = ['available', 'downloading', 'downloaded'].includes(state.status)
  const version = pending ? state.version : state.currentVersion
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) return null
  const items = pending ? state.highlights : installedHighlights(changelog, version)
  if (!pending && !items?.length) return null

  return (
    <div className="updateBulletin" role="region" aria-label={tr("Release notes")}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <strong>{tr("What’s new in v")}{version}</strong>
        <button type="button" className="link" onClick={() => openLink(RELEASES_URL + '/tag/v' + version)}>
          {tr("Full notes ")}<ExternalLink aria-hidden="true" />
        </button>
      </div>
      {items?.length ? (
        <ul className="selectable">
          {items.map((item) => <li key={item} dir="auto">{pending ? item : tr(item)}</li>)}
        </ul>
      ) : (
        <small>{tr("No summary provided for this update.")}</small>
      )}
    </div>
  )
}

function CurrencyCombobox({
  value,
  onSelect,
}: {
  value: Currency
  onSelect: (code: Currency) => void
}) {
  const current = CURRENCY_MAP[value]
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const matches = useMemo(() => searchCurrencies(query), [query, language])

  const displayText = open ? query : formatCurrencyOption(current)

  const choose = (code: Currency) => {
    setOpen(false)
    setQuery('')
    if (code !== value) onSelect(code)
  }

  return (
    <div className="currencyCombo">
      <div className="picker">
        <input
          id="currency"
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? 'currency-options' : undefined}
          aria-activedescendant={open && matches[index] ? 'currency-opt-' + matches[index].code : undefined}
          aria-label={tr("Display currency (symbol only — no FX conversion)")}
          placeholder={tr("Search currency (USD, EUR, ILS, JPY…)")}
          value={displayText}
          onFocus={() => {
            setOpen(true)
            setQuery('')
            setIndex(Math.max(0, matches.findIndex((c) => c.code === value)))
          }}
          onBlur={() => {
            setOpen(false)
            setQuery('')
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.preventDefault()
              e.stopPropagation()
              setOpen(false)
              setQuery('')
              return
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (!open) {
                setOpen(true)
                setIndex(0)
                return
              }
              const next = Math.max(
                0,
                Math.min(matches.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)),
              )
              setIndex(next)
              document
                .getElementById('currency-opt-' + matches[next]?.code)
                ?.scrollIntoView({ block: 'nearest' })
            }
            if (e.key === 'Enter' && open) {
              e.preventDefault()
              if (matches[index]) choose(matches[index].code)
            }
          }}
        />
        <ChevronDown size={15} aria-hidden="true" />
      </div>
      {open && (
        <div id="currency-options" role="listbox" className="results scroll">
          {!matches.length && <p className="px-2 py-1.5">{tr("No matching currencies")}</p>}
          {matches.map((c, k) => (
            <button
              type="button"
              role="option"
              aria-selected={c.code === value}
              id={'currency-opt-' + c.code}
              key={c.code}
              className={k === index ? 'selected' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(c.code)}
            >
              <span className="truncate">
                <b>{c.code}</b> — {currencyName(c)}
              </span>
              <small className="num">{c.symbol}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function updateLabel(state: UpdateState | null) {
  return state?.status === 'downloaded' ? tr('Ready to install')
    : state?.status === 'available' ? tr('Update available')
    : state?.status === 'downloading' ? tr('Downloading update') : ''
}

function RecoveryHistory({ inspect }: { inspect: (replace: boolean, id: string) => void }) {
  const [points, setPoints] = useState<RecoveryPoint[]>()
  const [error, setError] = useState(false)
  return <details onToggle={e => {
    if (!e.currentTarget.open) return
    setPoints(undefined)
    setError(false)
    void api!.history().then(setPoints).catch(() => setError(true))
  }}>
    <summary>{tr("Recovery history")}</summary>
    <p>{tr("Local copies on this device. Preview is read-only. Choose Restore and check both inventories before replacing.")}</p>
    {error ? <p role="alert">{tr("Cannot read recovery history. Check the data folder.")}</p>
      : !points ? <p role="status">{tr("Reading local copies…")}</p>
      : !points.length ? <p>{tr("No local snapshots yet.")}</p>
      : points.map(p => <div className="reviewBlock" key={p.id}>
        <b>{tr(p.reason)}</b>
        {p.products === undefined ? <p>{tr("Unavailable · unreadable, too large or incompatible")}</p> : <>
          <p>{new Date(p.modified!).toLocaleString(locale())} · {count(p.products, 'product')} · {count(p.sales!, 'sale')}</p>
          <div className="flex gap-2">
            <button onClick={() => inspect(false, p.id)}>{tr("Preview")}</button>
            <button onClick={() => inspect(true, p.id)}>{tr("Restore")}</button>
          </div>
        </>}
      </div>)}
  </details>
}

export function Settings({
  changeLanguage,
  sample, startRestore, period,
  ask,
  data: d,
  commit,
  saved,
  snapshots,
  appInfo,
  updateState,
  onCheckUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  notify,
}: {
  changeLanguage: (code: Language) => void
  sample: boolean
  period: import('./reporting').Period
  startRestore: boolean
  ask: Ask
  data: Data
  commit: Commit
  saved: number
  snapshots: number
  appInfo: AppInfo | null
  updateState: UpdateState | null
  onCheckUpdates: () => void
  onDownloadUpdate: () => void
  onInstallUpdate: () => void
  notify: (s: string, issue?: boolean) => void
}) {
  const [category, set] = useState(''),
    [edit, rename] = useState('')
  const [wiping, setWiping] = useState(false),
    [word, type] = useState('')
  const confirmation = useRef<HTMLFormElement>(null)
  const categoryInput = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    const form = confirmation.current
    if (!form) return
    form.querySelector('input')?.focus({ preventScroll: true })
    form.scrollIntoView({ block: 'nearest' })
  }, [wiping])

  const applyPref = (patch: Partial<Data>, msg = tr('Settings updated')) =>
    commit({ ...d, ...patch }, msg, 'pref')
  const applyData = (patch: Partial<Data>, msg = tr('Settings updated')) =>
    commit({ ...d, ...patch }, msg, 'stay')

  const [source, chooseSource] = useState('')
  const [target, setTarget] = useState('')
  const members = (name: string) => d.items.filter(i => categoryKey(i.category) === categoryKey(name))
  const preview = (from: string, to: string) => ask({
    title: tr('Review category change'), accept: tr('Apply change'),
    content: <>
      <p>{tr("Move ")}{count(members(from).length, 'product')}{tr(" from ")}<bdi>{categoryText(categoryLabel(from))}</bdi>{tr(" to ")}<bdi>{categoryText(categoryLabel(to))}</bdi>?</p>
      <p>{tr("Past sales and purchases will appear together with ")}{count(members(to).filter(i => categoryKey(i.category) !== categoryKey(from)).length, 'other product')}{tr(" in this category. Amounts stay the same. You can Undo this change.")}</p>
      {members(from).map(i => <p key={i.id}><bdi>{i.name}</bdi></p>)}
    </>,
  })
  const add = async () => {
    const name = categoryName(category)
    const duplicate = d.categories.some(c => categoryKey(c) === categoryKey(name) && c !== edit)
    if (!name || (duplicate && !edit)) return notify(tr('Enter a unique category name.'), true)
    if (edit && !await preview(edit, name)) return
    if (
      await applyData(
        {
          categories: duplicate ? d.categories.filter(c => c !== edit) : edit ? d.categories.map((c) => (c === edit ? name : c)) : [...d.categories, name],
          items: edit
            ? d.items.map((i) => (categoryKey(i.category) === categoryKey(edit) ? { ...i, category: name } : i))
            : d.items,
        },
        edit ? tr('Category renamed') : tr('Category added'),
      )
    ) {
      set('')
      rename('')
    }
  }

  const inspect = async (replace: boolean, id?: string) => {
    try {
      const preview = await api!.restore(id, tr('Choose a Haultick backup to review'))
      if (!preview) return
      const approved = await ask({
        title: replace ? tr('Review restore') : tr('Backup verified'),
        accept: replace ? tr('Replace inventory') : tr('Done'),
        cancel: replace ? tr('Cancel') : tr('Close'),
        content: <>
          <bdi>{preview.name}</bdi>
          <p>{tr("File modified ")}{new Date(preview.modified).toLocaleString(locale())}</p>
          <BackupSummary data={preview.data} label={tr("Selected")} />
          <BackupSummary data={d} label={tr("Current")} />
          {preview.data.schemaVersion >= 5 && d.schemaVersion < preview.data.schemaVersion && <p>{tr("Restoring format ")}{preview.data.schemaVersion}{tr(" means older versions cannot open this inventory.")}</p>}
          {replace ? <p>{tr("This replaces all records and settings, including layout and backup reminders. Undo will be cleared. We’ll save a local checkpoint first if a profile exists.")}</p>
            : <p>{tr("Read-only check passed. Your inventory and backup reminder are unchanged.")}</p>}
        </>,
      })
      if (replace && approved) await commit(preview.data, tr('Backup restored'), 'restore')
    } catch (e) {
      notify(backupError(e), true)
    }
  }

  useLayoutEffect(() => {
    if (startRestore && !sample) void inspect(true)
  }, [])

  const download = async (f: Format) => {
    try {
      if (await api!.download(d, f, f === 'json' ? undefined : period)) {
        if (f === 'json') {
          if (!await commit(
            { ...d, lastBackupAt: Date.now(), entriesSinceBackup: 0 },
            tr('Export saved'),
            'meta',
          )) return notify(tr('Backup verified. The reminder could not be reset.'), true)
        }
        notify(f === 'json' ? tr('Backup verified and saved') : tr('Export saved'))
      }
    } catch (e) {
      notify(backupError(e), true)
    }
  }

  const copyDebug = async () => {
    const info: AppInfo = appInfo ?? {
      version: 'unknown',
      platform: 'unknown',
      arch: 'unknown',
      osRelease: 'unknown',
      electron: 'unknown',
      isPortable: false,
    }
    try {
      await navigator.clipboard.writeText(formatDebugInfo(d, info))
      notify(tr('Debug info copied (no private data)'))
    } catch {
      notify(tr('Could not copy debug info.'), true)
    }
  }

  const openLink = (url: string) => {
    void api?.openExternal(url).catch(() => notify(tr('Could not open external link.'), true))
  }

  const nudge = needsBackupNudge(d)
  const update = updateLabel(updateState)
  const jump = (id: string) => {
    const el = document.getElementById(id)!
    el.scrollIntoView({ block: 'start' })
    el.focus({ preventScroll: true })
  }
  const isPortable = updateState?.status === 'portable' || appInfo?.isPortable
  const canCheck =
    updateState &&
    updateState.status !== 'portable' &&
    updateState.status !== 'unavailable' &&
    updateState.status !== 'checking' &&
    updateState.status !== 'downloading'

  return (
    <div className="settings">
      <div className="flex flex-wrap gap-2">
        {update && <button onClick={() => jump('updates')}>{update} →</button>}
        {!sample && nudge.needed && <button onClick={() => jump('backup')}>{tr("Backup due →")}</button>}
      </div>
      {sample && <p>{tr("Sample only. Changes disappear when you exit. Backups and wipe are disabled.")}</p>}
      <h4>{tr("Preferences")}</h4>
      <div className="settingRow">
        <label htmlFor="language">{tr('Language')}</label>
        <select id="language" value={language}
          onChange={e => { if (isLanguage(e.target.value)) changeLanguage(e.target.value) }}>
          {Object.entries(languages).map(([code, name]) =>
            <option key={code} lang={code} value={code}>{'\u2068' + name + '\u2069'}</option>)}
        </select>
      </div>
      <div className="settingRow">
        {tr("Appearance")}
        <div className="toggle">
          {[Sun, Moon, Monitor].map((Icon, k) => (
            <button
              key={k}
              aria-pressed={d.theme === ['light', 'dark', 'system'][k]}
              className={d.theme === ['light', 'dark', 'system'][k] ? 'active' : ''}
              onClick={() => applyPref({ theme: (['light', 'dark', 'system'] as const)[k] })}
            >
              <Icon />
              {tr(['Light', 'Dark', 'System'][k])}
            </button>
          ))}
        </div>
      </div>
      <div className="settingBlock">
        <label htmlFor="currency">
          {tr("Display currency (symbol only — no FX conversion)")}
        </label>
        <CurrencyCombobox
          value={d.currency}
          onSelect={(code) =>
            void applyPref(
              { currency: code },
              tr('Display currency set to ') + `${code} (${CURRENCY_MAP[code].symbol})`,
            )
          }
        />
      </div>
      <div className="settingRow">
        <label htmlFor="low">
          {tr("Default low stock alert")}<small className="block">{tr("For new items")}</small>
        </label>
        <input
          id="low"
          type="number"
          min={0}
          max={99999999}
          required
          key={d.low}
          defaultValue={d.low}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={(e) => {
            const el = e.target
            if (!el.validity.valid) {
              el.value = String(d.low)
              notify(tr('Use a whole number from 0 to 99,999,999.'), true)
            } else if (+el.value !== d.low) void applyPref({ low: +el.value })
          }}
        />
      </div>

      <h4>{tr("Category suggestions")}</h4>
      <p>{tr("Choose a name to rename it. Removing a suggestion leaves its products and reports unchanged.")}</p>
      <div className="chips">
        {d.categories.map((c) => (
          <div key={c}>
            <button
              title={tr("Click to rename category")}
              aria-label={tr('Rename ') + c}
              onClick={() => {
                rename(c)
                set(c)
                requestAnimationFrame(() => {
                  categoryInput.current?.focus()
                  categoryInput.current?.select()
                })
              }}
            >
              <bdi dir="auto">{categoryText(categoryLabel(c))}</bdi> · {members(c).length}
            </button>
            <button
              title={tr("Remove preset")}
              aria-label={tr('Remove ') + c}
              onClick={() => {
                if (edit === c) {
                  rename('')
                  set('')
                }
                void applyData({ categories: d.categories.filter((x) => x !== c) }, tr('Suggestion removed · Products unchanged'))
              }}
            >
              <X />
            </button>
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
        className="flex gap-2 mt-2.5"
      >
        <input
          ref={categoryInput}
          dir="auto"
          required
          placeholder={edit ? tr('Rename category') : tr('New category')}
          maxLength={120}
          value={category}
          onChange={(e) => set(e.target.value)}
        />
        {edit && (
          <button
            type="button"
            onClick={() => {
              rename('')
              set('')
            }}
          >
            {tr("Cancel")}
          </button>
        )}
        <button>
          {edit ? <Check /> : <Plus />}
          {edit ? tr('Save') : tr('Add')}
        </button>
      </form>

      <details>
        <summary>{tr("Reassign products")}</summary>
        <label>{tr("From category")}
          <select value={source} onChange={e => chooseSource(e.target.value)}>
            <option value="">{tr("Choose category")}</option>
            {[...new Map(d.items.map(i => [categoryKey(i.category), i.category])).values()].map(c =>
              <option key={c} value={c || ' '}>{categoryText(categoryLabel(c))} · {members(c).length}</option>)}
          </select>
        </label>
        <label>{tr("New category (blank clears it)")}
          <input dir="auto" maxLength={120} value={target} onChange={e => setTarget(e.target.value)} />
        </label>
        <button disabled={!source || !members(source).length || categoryKey(source) === categoryKey(target)}
          onClick={async () => {
            if (!await preview(source, categoryName(target))) return
            if (await applyData({ items: d.items.map(i => categoryKey(i.category) === categoryKey(source)
              ? { ...i, category: categoryName(target) } : i) }, tr('Products reassigned'))) {
              chooseSource('')
              setTarget('')
            }
          }}>{tr("Review reassignment")}</button>
      </details>

      {!sample && <>
        <h4 tabIndex={-1} id="backup">{tr("Backup & export")}</h4>
        {nudge.needed && (
          <div className="backupNudge" role="status">
            <AlertCircle size={15} className="shrink-0 attention" aria-hidden="true" />
            <span>
              {nudge.reason === 'age'
                ? tr("It has been ") + (nudge.daysSince) + tr(" days since your last manual JSON backup.")
                : (nudge.entriesSince) + tr(" new entries since your last manual JSON backup.")}{' '}
              {tr("Consider exporting a copy.")}
            </span>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <p className="col-span-2 hint">{tr("Excel and CSV include ")}{tr(period)}{tr(" movements and all-time records. JSON always includes the full inventory.")}</p>
          <button onClick={() => download('json')}>
            <Download />
            {tr("Export JSON")}
          </button>
          <button onClick={() => inspect(true)}>
            <Upload />
            {tr("Restore JSON")}
          </button>
          <button onClick={() => download('xlsx')}>
            <FileSpreadsheet />
            Excel (.xlsx)
          </button>
          <button onClick={() => download('csv')}>
            <FileText />
            CSV
          </button>
        </div>
        <button className="w-full mt-2.5" onClick={() => inspect(false)}><ShieldCheck />{tr("Verify backup")}</button>
        <p>{tr("Restoring replaces records and settings and clears Undo. Export a backup first.")}</p>
        <button
          className="w-full mt-2.5"
          onClick={() => api!.action('folder').catch(() => notify(tr('Cannot open data folder.'), true))}
        >
          <FolderOpen />
          {tr("Open data folder")}
        </button>
        <p>
          {tr("Last saved ")}{saved ? new Date(saved).toLocaleString(locale()) : tr('· No changes yet')}
          <br />
          {snapshots}{tr(" of 20 local backup snapshots (auto-rotated)")}
        </p>

        <p>{tr("Last verified manual JSON export · ")}{d.lastBackupAt ? new Date(d.lastBackupAt).toLocaleString(locale()) : tr('None recorded')}{tr(". Keep a copy on another device.")}</p>
        <RecoveryHistory key={saved} inspect={inspect} />
      </>}

      <h4 id="updates" tabIndex={-1}>{tr("About & updates")}</h4>
      <div className="aboutBox">
        <div className="flex items-center gap-2.5">
          <img src={logo} alt="" className="aboutLogo" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <b data-testid="app-version">
                Haultick {appInfo ? 'v' + appInfo.version : ''}
              </b>
              {isPortable && <span className="badge sold">{tr("Portable")}</span>}
            </div>
            <span className="aboutPrivacy">
              <ShieldCheck size={13} aria-hidden="true" />
              {tr("100% local — no cloud, no tracking")}
            </span>
          </div>
        </div>

        <div className="updateBox" data-testid="update-panel">
          {isPortable ? (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <small>{tr("Portable build — check GitHub Releases for newer versions.")}</small>
              <button
                type="button"
                className="link"
                onClick={() => openLink(updateState?.releasesUrl || RELEASES_URL)}
              >
                {tr("Releases")}
                <ExternalLink size={12} />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <small
                  className={
                    updateState?.status === 'error'
                      ? 'negative'
                      : updateState?.status === 'available' || updateState?.status === 'downloaded'
                        ? 'positive'
                        : ''
                  }
                  data-testid="update-status"
                >
                  {translatedMessage(updateState?.message || '') || tr('Ready to check for updates')}
                </small>
                <div className="flex items-center gap-1.5">
                  {updateState?.status === 'available' && (
                    <button type="button" className="primary smallBtn" onClick={onDownloadUpdate}>
                      <ArrowDownToLine size={13} />
                      {tr("Download v")}{updateState.version}
                    </button>
                  )}
                  {updateState?.status === 'downloaded' && (
                    <button type="button" className="primary smallBtn" onClick={onInstallUpdate}>
                      <RotateCcw size={13} />
                      {tr("Restart & Install")}
                    </button>
                  )}
                  {updateState?.status !== 'available' && updateState?.status !== 'downloaded' && (
                    <button
                      type="button"
                      className="smallBtn"
                      disabled={!canCheck}
                      onClick={onCheckUpdates}
                    >
                      <RefreshCw size={13} />
                      {updateState?.status === 'checking' ? tr('Checking…') : tr('Check for Updates')}
                    </button>
                  )}
                </div>
              </div>
              {updateState?.status === 'downloading' && (
                <div
                  className="progressTrack"
                  role="progressbar"
                  aria-label={tr("Update download")}
                  aria-valuenow={updateState.percent ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="progressBar"
                    style={{ width: `${updateState.percent ?? 0}%` }}
                  />
                </div>
              )}
            </>
          )}
          {updateState && <UpdateBulletin state={updateState} openLink={openLink} />}
          {!isPortable && (
            <label className="autoCheckToggle">
              <input
                type="checkbox"
                checked={Boolean(d.autoCheckUpdates)}
                onChange={(e) =>
                  void applyPref(
                    { autoCheckUpdates: e.target.checked },
                    e.target.checked
                      ? tr('Automatic update checks enabled')
                      : tr('Automatic update checks disabled'),
                  )
                }
              />
              <span>{tr("Check for updates on launch (read-only GitHub check)")}</span>
            </label>
          )}
        </div>

        <div className="aboutActions">
          <button type="button" onClick={copyDebug}>
            <Copy />
            {tr("Copy Debug Info")}
          </button>
          <button type="button" className="link" onClick={() => openLink(CHANGELOG_URL)}>
            {tr("Changelog")}
            <ExternalLink size={12} />
          </button>
          <button type="button" className="link" onClick={() => openLink(BUG_REPORT_URL)}>
            {tr("Report a Bug")}
            <ExternalLink size={12} />
          </button>
        </div>
      </div>
      {!sample && <details className="dangerZone" onToggle={e => {
        if (!e.currentTarget.open) { setWiping(false); type('') }
      }}>
        <summary>{tr("Danger zone")}</summary>
        {!wiping ? (
          <button className="danger w-full" onClick={() => setWiping(true)}>
            <Trash2 />
            {tr("Wipe all data")}
          </button>
        ) : (
          <form
            ref={confirmation}
            className="space-y-2.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (word === 'WIPE') void commit(d, tr('All data wiped'), 'wipe')
            }}
          >
            <b className="negative">{tr("Delete all items, sales, settings and local snapshots?")}</b>
            <input
              placeholder={tr("Type WIPE to confirm")}
              aria-label={tr("Type WIPE to confirm")}
              autoComplete="off"
              spellCheck={false}
              value={word}
              onChange={(e) => type(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setWiping(false)
                  type('')
                }}
              >
                {tr("Cancel")}
              </button>
              <button className="danger" type="submit" disabled={word !== 'WIPE'}>
                {tr("Permanently wipe data")}
              </button>
            </div>
          </form>
        )}

      </details>}
    </div>
  )
}
