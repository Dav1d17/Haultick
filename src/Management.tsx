import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Plus,
  Search,
  Package,
  ReceiptText,
  ChevronRight,
  Trash2,
  Pencil,
  ShoppingBag,
  Copy,
  SlidersHorizontal,
  X,
  Truck,
  PackageCheck,
} from 'lucide-react'
import {
  type Report,
  type Sale,
  type Batch,
  type Row,
  money,
  percent,
  norm,
  batchCost,
  repeatSale,
  recovery,
  today,
} from './model'
import { trackingInfo, trackingMatches } from './tracking'
import { outstanding } from './ledger'
import { Badge } from './Dashboard'
import { TrackingActions } from './TrackingActions'

export type Panel =
  | { kind: 'settings' | 'quick' }
  | { kind: 'item'; id?: string; batch?: Batch }
  | { kind: 'sale'; id?: string; sale?: Sale; copy?: Sale }
  | { kind: 'detail'; id: string }
export type Open = (panel: Panel | null) => void
export type Remove = (kind: 'sale' | 'item' | 'batch', id: string) => void
export type Deliver = (itemId: string, batchId: string, qty?: number) => void
export type Scope = { item?: string; category?: string; alerts?: boolean; onTheWay?: boolean }

const dates = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const dateCache = new Map<string, string>()
const showDate = (s: string) => {
  let cached = dateCache.get(s)
  if (!cached) {
    cached = dates.format(new Date(s + 'T12:00:00'))
    if (dateCache.size > 2000) dateCache.clear()
    dateCache.set(s, cached)
  }
  return cached
}

function SearchField({
  value,
  set,
  what,
  id,
}: {
  value: string
  set: (s: string) => void
  what: string
  id: string
}) {
  return (
    <div className="search">
      <Search size={16} aria-hidden="true" />
      <input
        dir="auto"
        type="search"
        id={id}
        aria-label={'Search ' + what}
        placeholder={'Search ' + what + '…'}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  )
}

function Filter({
  title,
  active,
  clear,
  children,
}: {
  title: string
  active: boolean
  clear: () => void
  children: ReactNode
}) {
  const [shown, show] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!shown) return
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) show(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        show(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [shown])
  return (
    <div ref={ref} className="filter">
      <button
        title={title}
        aria-label={title}
        className={active ? 'selected' : ''}
        aria-expanded={shown}
        onClick={() => show(!shown)}
      >
        <SlidersHorizontal />
        {active ? 'Filtered' : 'Filter'}
      </button>
      {shown && (
        <div className="popover scroll">
          {children}
          <div className="flex justify-between">
            <button onClick={clear}>Reset</button>
            <button className="primary" onClick={() => show(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Options({
  label,
  value,
  set,
  choices,
  empty,
}: {
  label: string
  value: string
  set: (v: string) => void
  choices: string[]
  empty?: string
}) {
  return (
    <label>
      {label}
      <select dir="auto" aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        {empty && <option value="">{empty}</option>}
        {choices.map((c) => (
          <option dir="auto" key={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  )
}

function List<T>({ rows, render, empty }: { rows: T[]; render: (r: T) => ReactNode; empty: ReactNode }) {
  const [limit, set] = useState(50)
  return (
    <div
      className="list scroll"
      onScroll={(e) => {
        const list = e.currentTarget
        if (limit < rows.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 160)
          set(limit + 50)
      }}
    >
      {!rows.length ? empty : rows.slice(0, limit).map(render)}
      {rows.length > limit && (
        <button className="w-full" onClick={() => set(limit + 50)}>
          Show more
        </button>
      )}
    </div>
  )
}

const itemDefaults = { q: '', category: '', status: '', onTheWayOnly: false, sort: 'Recently added' }
const saleDefaults = { q: '', from: '', to: '', channel: '', sort: 'Recently added', relative: '' }

type Props = {
  r: Report
  open: Open
  remove: Remove
  deliver: Deliver
  initial: Scope
  split: number
  setSplit: (v: number) => void
  date: string
}

function OrderStatus({ sale: s, r }: { sale: Report['sales'][number]; r: Report }) {
  if (s.review) return <small className="negative">Needs review · Pending cost</small>
  if (!s.order) return null
  return <small className="block">
    {s.fulfilled} fulfilled · {s.ready} ready · {s.reserved - s.ready} waiting
    {!!s.cancelled && ' · ' + s.cancelled + ' cancelled'} · {money(s.earned, r.currency)} earned
    {' · '}{s.order.paidDate ? money(s.advance, r.currency) + ' advance' : money(s.due, r.currency) + ' due'}
    {' · '}Manage order
  </small>
}

export function Management({ r, open, remove, deliver, initial, split, setSplit, date }: Props) {
  const fmt = (n: number) => money(n, r.currency)
  const [scope, filter] = useState(initial)
  const [a, setA] = useState(() => ({ ...itemDefaults, onTheWayOnly: !!initial.onTheWay }))
  const [b, setB] = useState(saleDefaults)
  const [drag, resize] = useState<number>()
  const dragStart = useRef<number | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const [width, measure] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver((entries) => measure(entries[0].contentRect.width))
    observer.observe(area.current!)
    return () => observer.disconnect()
  }, [])
  const from = useMemo(() => {
    if (!b.relative) return b.from
    const day = new Date(date + 'T12:00:00')
    if (b.relative === 'Yesterday') day.setDate(day.getDate() - 1)
    return today(day)
  }, [b, date])
  const to = b.relative ? from : b.to
  const byId = useMemo(() => new Map(r.items.map((i) => [i.id, i])), [r])
  const inScope = (i: Row) =>
    (!scope.item || i.id === scope.item) &&
    (!scope.category || i.groupName === scope.category) &&
    (!scope.alerts || (i.status !== 'In Stock' && i.status !== 'On the Way'))
  const scoped = !!(scope.item || scope.category || scope.alerts)
  const items = useMemo(() => {
    const q = norm(a.q)
    const rows = r.items
      .filter((i) => {
        if (!inScope(i)) return false
        if (a.category && (a.category === ' ' ? i.category : norm(a.category) !== norm(i.category)))
          return false
        if (a.onTheWayOnly && i.onTheWay <= 0) return false
        if (a.status && a.status !== i.status) return false
        if (!q) return true
        return norm(i.name + ' ' + i.category).includes(q) ||
          i.batches.some(bt => trackingMatches(bt.trackingNote, q))
      })
      .reverse()
    if (a.sort === 'Name') rows.sort((x, y) => x.name.localeCompare(y.name))
    if (a.sort === 'Lowest stock') rows.sort((x, y) => x.left - y.left)
    if (a.sort === 'Highest profit') rows.sort((x, y) => y.profit - x.profit)
    return rows
  }, [a, scope, r])
  const sales = useMemo(() => {
    const q = norm(b.q)
    const rows = r.sales
      .filter(
        (s) =>
          inScope(byId.get(s.itemId)!) &&
          (!from || s.date >= from) &&
          (!to || s.date <= to) &&
          (!b.channel || norm(s.channel) === norm(b.channel)) &&
          (!q || norm([s.name, s.channel, s.notes, s.date, showDate(s.date)].join(' ')).includes(q)),
      )
      .reverse()
    if (b.sort === 'Newest date') rows.sort((x, y) => y.date.localeCompare(x.date))
    if (b.sort === 'Oldest date') rows.sort((x, y) => x.date.localeCompare(y.date))
    if (b.sort === 'Highest profit') rows.sort((x, y) => y.profit - x.profit)
    if (b.sort === 'Highest price') rows.sort((x, y) => y.total - x.total)
    return rows
  }, [b, from, to, scope, r, byId])
  const scopedItem = scope.item ? byId.get(scope.item) : undefined
  const itemSummary = useMemo(() => {
    let spent = 0,
      bought = 0,
      left = 0,
      onTheWay = 0
    for (const i of items) {
      spent += i.spent
      bought += i.bought
      left += i.left
      onTheWay += i.onTheWay
    }
    return { spent, bought, left, onTheWay }
  }, [items])
  const saleSummary = useMemo(() => {
    let total = 0,
      profit = 0,
      qty = 0
    for (const s of sales) {
      total += s.earned
      profit += s.profit
      qty += s.fulfilled
    }
    return { total, profit, qty }
  }, [sales])
  const categories = useMemo(
    () =>
      Array.from(
        new Map(r.items.filter((i) => i.category).map((i) => [norm(i.category), i.category])).values(),
      ).sort(),
    [r.items],
  )
  const channels = useMemo(
    () =>
      Array.from(
        new Map(
          r.sales
            .map((s) => s.channel.trim())
            .filter(Boolean)
            .map((ch) => [norm(ch), ch]),
        ).values(),
      ).sort(),
    [r.sales],
  )
  const min = Math.max(0.25, Math.min(0.5, 404 / Math.max(1, width - 16)))
  const clamp = (v: number) => Math.max(min, Math.min(1 - min, v))
  const fraction = clamp(drag ?? split)
  const ratio = (e: React.PointerEvent) =>
    clamp((e.clientX - area.current!.getBoundingClientRect().left - 8) / (width - 16))
  // Popover Reset preserves the search box query.
  const resetItemFilters = () => setA((old) => ({ ...itemDefaults, q: old.q }))
  const resetSaleFilters = () => setB((old) => ({ ...saleDefaults, q: old.q }))
  const clearItemsPane = () => {
    setA(itemDefaults)
    if (scoped) filter({})
  }
  const clearSalesPane = () => {
    setB(saleDefaults)
    if (scoped) filter({})
  }
  const resetAll = () => {
    setA(itemDefaults)
    setB(saleDefaults)
    filter({})
  }
  const aActive = a.category || a.status || a.sort !== itemDefaults.sort
  const bActive = from || to || b.channel || b.sort !== saleDefaults.sort
  const handleRowDeliver = (i: Row) => {
    const incoming = i.batches.filter((bt) => bt.deliveryStatus === 'on_the_way')
    if (incoming.length === 1) {
      deliver(i.id, incoming[0].id)
    } else if (incoming.length > 1) {
      open({ kind: 'detail', id: i.id })
    }
  }
  return (
    <div className="workspace">
      {scoped && (
        <button className="scope selected" title="Clear dashboard filter" onClick={resetAll}>
          <bdi>
            {scope.item ? (scopedItem?.name ?? 'Removed item') : scope.category || 'Stock alerts'}
          </bdi>
          <X />
        </button>
      )}
      <div
        className="management"
        ref={area}
        style={{
          gridTemplateColumns: 'minmax(0,' + fraction + 'fr) 16px minmax(0,' + (1 - fraction) + 'fr)',
        }}
      >
        <section>
          <h3>
            <Package /> Items &amp; Costs{' '}
            <span className="counter">
              {items.length === r.items.length ? items.length : items.length + ' / ' + r.items.length}
            </span>
          </h3>
          <div className="tools">
            <SearchField
              id="inventorySearch"
              value={a.q}
              set={(q) => setA({ ...a, q })}
              what="items or tracking"
            />
            <button
              type="button"
              className={'chipToggle' + (a.onTheWayOnly ? ' selected' : '')}
              aria-pressed={a.onTheWayOnly}
              title="Filter items with batches on the way"
              onClick={() => setA({ ...a, onTheWayOnly: !a.onTheWayOnly })}
            >
              <Truck size={14} />
              On the Way{r.inTransitItems.length > 0 ? ` (${r.inTransitItems.length})` : ''}
            </button>
            <Filter title="Item filters" active={!!aActive} clear={resetItemFilters}>
              <label>
                Category
                <select
                  dir="auto"
                  value={a.category}
                  onChange={(e) => setA({ ...a, category: e.target.value })}
                >
                  <option value="">All categories</option>
                  <option value=" ">Uncategorized</option>
                  {categories.map((c) => (
                    <option dir="auto" key={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <Options
                label="Status"
                value={a.status}
                set={(status) => setA({ ...a, status })}
                choices={['In Stock', 'Low Stock', 'Sold Out', 'Check Qty']}
                empty="All statuses"
              />
              <Options
                label="Sort items"
                value={a.sort}
                set={(sort) => setA({ ...a, sort })}
                choices={[itemDefaults.sort, 'Name', 'Lowest stock', 'Highest profit']}
              />
            </Filter>
          </div>
          {r.items.length > 0 && (
            <div
              className="summary"
              title="Totals for visible items"
              aria-label="Visible inventory totals"
            >
              <span>
                Spent{' '}
                <b className="num" title={fmt(itemSummary.spent)}>
                  {fmt(itemSummary.spent)}
                </b>
              </span>
              <span>
                {itemSummary.onTheWay > 0 ? 'Delivered' : 'Bought'} <b>{itemSummary.bought}</b>
              </span>
              <span>
                Left{' '}
                <b>
                  {itemSummary.left}
                  {itemSummary.onTheWay > 0 ? ` (+${itemSummary.onTheWay})` : ''}
                </b>
              </span>
            </div>
          )}
          <List
            key={JSON.stringify([a, scope])}
            rows={items}
            empty={
              <div className="emptyList">
                <Package size={30} />
                {r.items.length ? 'No matching items' : 'No inventory yet'}
                {r.items.length ? (
                  <button onClick={clearItemsPane}>Clear filters</button>
                ) : (
                  <button className="primary" onClick={() => open({ kind: 'item' })}>
                    <Plus />
                    Add your first item
                  </button>
                )}
              </div>
            }
            render={(i) => (
              <div key={i.id} className="entry">
                <button
                  className="entryMain"
                  title={i.name}
                  onClick={() => open({ kind: 'detail', id: i.id })}
                >
                  <div className="entryTop">
                    <bdi title={i.name}>{i.name}</bdi>
                    <Badge item={i} />
                    <ChevronRight size={16} className="ml-auto" />
                  </div>
                  <small className="meta">
                    <bdi title={i.category}>{i.category || 'Uncategorized'}</bdi>
                    <span>
                      {i.bought} {i.onTheWay > 0 ? 'delivered' : 'bought'} · {i.sold} sold ·{' '}
                      <b>{i.left} available</b>
                      {!!i.reserved && ` · ${i.reserved} reserved`}
                      {!!i.unmatched && ' · Needs review'}
                      {i.onTheWay > 0 && ` · +${i.onTheWay} on the way`}
                    </span>
                  </small>
                </button>
                <div className="entryFoot">
                  <div className="fine">
                    <span>
                      Total <b className="num">{fmt(i.spent)}</b>
                    </span>
                    <span>
                      Avg cost <b className="num">{fmt(i.unit)}</b>
                    </span>
                  </div>
                  <div className="actions">
                    {i.incomingBatches > 0 && (
                      <button
                        className="link deliverBtn"
                        title={
                          i.incomingBatches === 1
                            ? 'Mark incoming batch delivered'
                            : `Choose which of ${i.incomingBatches} shipments arrived`
                        }
                        onClick={() => handleRowDeliver(i)}
                      >
                        <PackageCheck />
                        {i.incomingBatches === 1 ? 'Delivered' : `Deliver (${i.incomingBatches})`}
                      </button>
                    )}
                    <button className="link" onClick={() => open({ kind: 'item', id: i.id })}>
                      <Plus />
                      Restock
                    </button>
                    <button
                      className={'link' + (i.left <= 0 ? ' mutedLink' : '')}
                      onClick={() => open({ kind: 'sale', id: i.id })}
                    >
                      <ShoppingBag />
                      Sell
                    </button>
                  </div>
                </div>
              </div>
            )}
          />
        </section>
        <div
          className="split"
          role="separator"
          tabIndex={0}
          aria-label="Resize panels"
          aria-orientation="vertical"
          aria-valuemin={Math.round(100 * min)}
          aria-valuemax={Math.round(100 * (1 - min))}
          aria-valuenow={Math.round(fraction * 100)}
          title="Drag to resize · Double-click to reset"
          onPointerDown={(e) => {
            dragStart.current = e.clientX
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (dragStart.current !== null && e.currentTarget.hasPointerCapture(e.pointerId))
              resize(ratio(e))
          }}
          onPointerUp={(e) => {
            if (dragStart.current !== null && e.clientX !== dragStart.current) setSplit(ratio(e))
            dragStart.current = null
            resize(undefined)
          }}
          onLostPointerCapture={() => {
            dragStart.current = null
            resize(undefined)
          }}
          onDoubleClick={() => setSplit(0.5)}
          onKeyDown={(e) => {
            if (['ArrowRight', 'ArrowLeft', 'Home', 'Enter'].includes(e.key)) {
              e.preventDefault()
              setSplit(
                e.key === 'ArrowLeft'
                  ? clamp(fraction - 0.03)
                  : e.key === 'ArrowRight'
                    ? clamp(fraction + 0.03)
                    : 0.5,
              )
            }
          }}
        />
        <section>
          <h3>
            <ReceiptText /> Sales Log{' '}
            <span className="counter">
              {sales.length === r.sales.length ? sales.length : sales.length + ' / ' + r.sales.length}
            </span>
          </h3>
          <div className="tools">
            <SearchField
              id="salesSearch"
              value={b.q}
              set={(q) => setB({ ...b, q })}
              what="sales, dates or channels"
            />
            <Filter title="Sale filters" active={!!bActive} clear={resetSaleFilters}>
              <div className="flex gap-2">
                {['Today', 'Yesterday'].map((relative) => (
                  <button
                    key={relative}
                    className={b.relative === relative ? 'selected' : ''}
                    onClick={() =>
                      setB({ ...b, relative: b.relative === relative ? '' : relative })
                    }
                  >
                    {relative}
                  </button>
                ))}
              </div>
              <label>
                From
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setB({ ...b, from: e.target.value, to, relative: '' })}
                />
              </label>
              <label>
                To
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setB({ ...b, from, to: e.target.value, relative: '' })}
                />
              </label>
              {to && from > to && <small className="negative">End date precedes start date.</small>}
              <Options
                label="Channel"
                value={b.channel}
                set={(channel) => setB({ ...b, channel })}
                empty="All channels"
                choices={channels}
              />
              <Options
                label="Sort sales"
                value={b.sort}
                set={(sort) => setB({ ...b, sort })}
                choices={[
                  saleDefaults.sort,
                  'Newest date',
                  'Oldest date',
                  'Highest profit',
                  'Highest price',
                ]}
              />
            </Filter>
          </div>
          {r.sales.length > 0 && (
            <div className="summary" title="Totals for visible sales" aria-label="Visible sales totals">
              <span>
                Earned <b className="num">{fmt(saleSummary.total)}</b>
              </span>
              <span>
                Profit <b className="num">{fmt(saleSummary.profit)}</b>
              </span>
              <span>
                Units <b>{saleSummary.qty}</b>
              </span>
            </div>
          )}
          <List
            key={JSON.stringify([b, scope])}
            rows={sales}
            empty={
              <div className="emptyList">
                <ReceiptText size={30} />
                {r.sales.length ? 'No matching sales' : 'No sales yet'}
                {!r.items.length ? (
                  <p>Add an inventory item first to enable Record sale.</p>
                ) : r.sales.length ? (
                  <button onClick={clearSalesPane}>Clear filters</button>
                ) : (
                  <button className="primary" onClick={() => open({ kind: 'sale' })}>
                    <Plus />
                    Record sale
                  </button>
                )}
              </div>
            }
            render={(s) => (
              <div className="entry" key={s.id}>
                <button className="entryMain" onClick={() => open({ kind: 'sale', sale: s })}>
                  <div className="flex gap-2 items-center">
                    <bdi title={s.name}>{s.name}</bdi>
                    <small className="shrink-0">× {s.qty}</small>
                    <b className="ml-auto pl-3 shrink-0 num">{fmt(s.total)}</b>
                  </div>
                  <small className="meta">
                    <span>{showDate(s.date)}</span>
                    {s.channel && (
                      <span className="channel">
                        <bdi title={s.channel}>{s.channel}</bdi>
                      </span>
                    )}
                    <span className="num">{fmt(s.unit)} each</span>
                  </small>
                  <OrderStatus sale={s} r={r} />
                </button>
                <div className="entryFoot">
                  <div className="fine">
                    <span>
                      COGS <b className="num">{fmt(s.cogs)}</b>
                    </span>
                    <span>
                      Fees <b className="num">{fmt(s.earnedFees)}</b>
                    </span>
                    <strong className={'num ' + (s.profit < 0 ? 'negative' : 'positive')}>
                      {fmt(s.profit)} profit · {percent(s.margin)}
                    </strong>
                  </div>
                  <div className="actions">
                    <button
                      className="icon"
                      title="Duplicate sale"
                      aria-label="Duplicate sale"
                      onClick={() => open({ kind: 'sale', copy: repeatSale(s) })}
                    >
                      <Copy />
                    </button>
                    <button
                      className="icon"
                      title="Edit sale"
                      aria-label="Edit sale"
                      onClick={() => open({ kind: 'sale', sale: s })}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icon dangerHover"
                      title="Delete sale"
                      aria-label="Delete sale"
                      onClick={() => remove('sale', s.id)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              </div>
            )}
          />
        </section>
      </div>
    </div>
  )
}

export function Details({
  r,
  id,
  open,
  remove,
  deliver,
  notify,
}: {
  r: Report
  id: string
  open: Open
  remove: Remove
  deliver: Deliver
  notify: (s: string, issue?: boolean) => void
}) {
  const fmt = (n: number) => money(n, r.currency)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const i = r.items.find((item) => item.id === id)
  if (!i) return null
  const sales = r.sales.filter((s) => s.itemId === id).reverse()
  const rec = recovery(i)

  const copyTracking = (text: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => notify('Tracking note copied'))
      .catch(() => notify('Could not copy tracking note.', true))
  }

  return (
    <>
      <div className="flex items-center gap-3 flex-wrap">
        <Badge item={i} />
        <small>
          <bdi>{i.category || 'Uncategorized'}</bdi> · Alert at {i.low} left
        </small>
        <button className="link ml-auto" onClick={() => open({ kind: 'item', id, batch: i.batches[0] })}>
          <Pencil />
          Edit item
        </button>
      </div>
      <p>{r.legacy ? 'Legacy lifetime average' : 'Moving average at fulfillment'} · {i.physical} on hand · {i.ready} held here · {i.reserved - i.ready} reserved incoming
        {!!i.unmatched && ' · Needs review · ' + i.unmatched + ' pending cost'}</p>
      <div className="facts selectable">
        <div>
          {i.onTheWay > 0 ? 'Delivered' : 'Bought'}
          <b>
            {i.bought}
            {i.onTheWay > 0 ? ` (+${i.onTheWay})` : ''}
          </b>
        </div>
        <div>
          Sold
          <b>{i.sold}</b>
        </div>
        <div>
          Available
          <b>{i.left}</b>
        </div>
        <div>
          Total cost
          <b className="num">{fmt(i.spent)}</b>
        </div>
        <div>
          Avg unit cost
          <b className="num">{fmt(i.unit)}</b>
        </div>
        <div>
          Profit
          <b className={'num ' + (i.profit < 0 ? 'negative' : i.profit > 0 ? 'positive' : '')}>
            {fmt(i.profit)}
          </b>
        </div>
      </div>
      <p>
        {i.sold ? (
          <>
            Sold per unit · Min <span className="num">{fmt(i.min)}</span> / Avg{' '}
            <span className="num">{fmt(i.avg)}</span> / Max <span className="num">{fmt(i.max)}</span>
          </>
        ) : (
          'No sales yet'
        )}
      </p>
      <div className="payoff">
        <b>
          {rec.paid ? (
            <>
              Costs covered · <span className="num">{fmt(rec.surplus)}</span> ahead
            </>
          ) : !rec.units ? (
            'Costs not yet recovered'
          ) : (
            rec.units.toString() + ' more units to break even'
          )}
        </b>
        <small>
          {!rec.paid && rec.units ? (
            <>
              At <span className="num">{fmt(rec.price)}</span> average after fees
              {rec.units > i.left ? ' · Exceeds stock left' : ''}
            </>
          ) : (
            <>
              Net receipts <span className="num">{fmt(i.collected - i.paidFees)}</span> · Cost{' '}
              <span className="num">{fmt(i.spent)}</span>
            </>
          )}
        </small>
      </div>
      <div className="flex justify-between items-center mt-5">
        <h3>Purchase batches</h3>
        <button className="link" onClick={() => open({ kind: 'item', id })}>
          <Plus />
          Restock
        </button>
      </div>
      <small>
        {r.legacy ? i.bought > 0 ? (
          <>
            <span className="num">{fmt(i.deliveredSpent)}</span> ÷ {i.bought} delivered units ={' '}
            <span className="num">{fmt(i.unit)}</span> avg cost
            {i.onTheWay > 0 && (
              <>
                {' '}
                · +{i.onTheWay} on the way (<span className="num">{fmt(i.inTransitValue)}</span>)
              </>
            )}
          </>
        ) : (
          <>
            <span className="num">{fmt(i.inTransitValue)}</span> ÷ {i.onTheWay} incoming units ={' '}
            <span className="num">{fmt(i.unit)}</span> est. avg cost
          </>
        ) : <>{fmt(i.stock)} on hand · {fmt(i.inTransitValue)} incoming · {fmt(i.cogs)} assigned to sales</>}
      </small>
      {i.batches
        .slice()
        .reverse()
        .map((b) => (
          <div className="batch purchaseBatch" key={b.id}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <b className="num">
                  {b.qty} × {fmt(b.cost)} + {fmt(b.extra)} extra
                </b>
                {b.deliveryStatus === 'on_the_way' && (
                  <span className="badge transit">On the Way</span>
                )}
              </div>
              <small className="block">
                Purchased {showDate(b.date)} · <span className="num">{fmt(batchCost(b))}</span> total
                {b.deliveryStatus === 'on_the_way' && b.expectedDate
                  ? ` · Expected ${showDate(b.expectedDate)}`
                  : ''}
                {b.deliveryStatus === 'in_stock' && b.deliveredDate
                  ? ` · Delivered ${showDate(b.deliveredDate)}`
                  : ''}
              </small>
              {b.partial?.map((p,k) => <small className="block" key={k}>{p.qty} received · {showDate(p.date)}</small>)}
              {b.deliveryStatus === 'on_the_way' && !r.legacy && <>
                <small className="block">Batch {b.id.slice(0, 8)} · {outstanding(b)} incoming · {r.waiting.get(b.id)} reserved</small>
                {outstanding(b) > 1 && <details>
                  <summary>Receive part</summary>
                  <form className="flex gap-2 mt-2" onSubmit={e => {
                    e.preventDefault()
                    deliver(id, b.id, Number(new FormData(e.currentTarget).get('units')))
                  }}>
                    <input type="number" name="units" aria-label="Units received" required min={1} max={outstanding(b) - 1} defaultValue={1} />
                    <button type="submit">Receive</button>
                  </form>
                </details>}
              </>}
              {b.trackingNote && b.deliveryStatus !== 'on_the_way' && (
                <div className="trackingNote selectable">
                  <Truck size={12} aria-hidden="true" />
                  <bdi dir="auto">{b.trackingNote}</bdi>
                  <button
                    type="button"
                    className="copyMini"
                    title="Copy tracking note"
                    aria-label="Copy tracking note"
                    onClick={() => copyTracking(trackingInfo(b.trackingNote)?.number ?? b.trackingNote!)}
                  >
                    <Copy size={11} />
                  </button>
                </div>
              )}
              {b.notes && (
                <p dir="auto" className="whitespace-pre-wrap selectable">
                  {b.notes}
                </p>
              )}
            </div>
            {b.deliveryStatus === 'on_the_way' && (
              <button
                className="link deliverBtn"
                title="Mark batch delivered"
                onClick={() => deliver(id, b.id)}
              >
                <PackageCheck />
                Mark Delivered
              </button>
            )}
            <button
              className="icon"
              title="Edit item and batch"
              aria-label="Edit item and batch"
              onClick={() => open({ kind: 'item', id, batch: b })}
            >
              <Pencil />
            </button>
            {i.batches.length > 1 && (
              <button
                className="icon dangerHover"
                title="Delete batch"
                aria-label="Delete batch"
                onClick={() => remove('batch', b.id)}
              >
                <Trash2 />
              </button>
            )}
            {b.deliveryStatus === 'on_the_way' && b.trackingNote && (
              <TrackingActions value={b.trackingNote} />
            )}
          </div>
        ))}
      <div className="flex items-center justify-between mt-5">
        <h3>Sales history · {sales.length}</h3>
        <button className="primary" onClick={() => open({ kind: 'sale', id })}>
          Record sale
        </button>
      </div>
      {sales.map((s) => (
        <div className="batch" key={s.id}>
          <div className="min-w-0 flex-1">
            <b>
              {s.qty} for <span className="num">{fmt(s.total)}</span> ·{' '}
              <span className="num">{fmt(s.profit)}</span> profit
            </b>
            <small className="block">
              {showDate(s.date)} · Fees <span className="num">{fmt(s.earnedFees)}</span>
              {s.channel && (
                <>
                  {' '}
                  · <bdi>{s.channel}</bdi>
                </>
              )}
            </small>
            <OrderStatus sale={s} r={r} />
            {s.notes && (
              <p dir="auto" className="selectable">
                {s.notes}
              </p>
            )}
          </div>
          <button
            className="icon"
            title="Duplicate sale"
            aria-label="Duplicate sale"
            onClick={() => open({ kind: 'sale', copy: repeatSale(s) })}
          >
            <Copy />
          </button>
          <button
            className="icon"
            title="Edit sale"
            aria-label="Edit sale"
            onClick={() => open({ kind: 'sale', sale: s })}
          >
            <Pencil />
          </button>
          <button
            className="icon dangerHover"
            title="Delete sale"
            aria-label="Delete sale"
            onClick={() => remove('sale', s.id)}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <footer>
        {confirmDelete ? (
          <>
            <button type="button" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
            <button className="danger" onClick={() => remove('item', id)}>
              <Trash2 />
              Confirm delete item &amp; {sales.length} {sales.length === 1 ? 'sale' : 'sales'}
            </button>
          </>
        ) : (
          <button
            className="danger"
            title={sales.length ? 'Also removes ' + sales.length + ' linked sales' : 'Delete item'}
            onClick={() => {
              if (sales.length > 0) setConfirmDelete(true)
              else remove('item', id)
            }}
          >
            <Trash2 />
            Delete item{sales.length ? ' & sales' : ''}
          </button>
        )}
      </footer>
    </>
  )
}
