import { saleCount, saleGroup } from './saleGroup'
import { categoryText, tr } from './i18n'
import { showDate } from './i18n'
import { language, rtl } from './language'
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
  purchasePrice,
  percent,
  norm,
  categoryLabel,
  categoryKey,
  batchCost,
  repeatSale,
  recovery,
  today,
} from './model'
import { trackingInfo, trackingMatches } from './tracking'
import { filterMovements, matchesInventory, shipments } from './reporting'
import { outstanding } from './ledger'
import { Badge } from './Dashboard'
import { QuickFilters, orderFilters, orderMatches, stockFilters, type ManagementView, type OrderFilter } from './ManagementViews'
import { ItemIcon } from './ItemIcon'
import { TrackingActions } from './TrackingActions'

export type Panel =
  | { kind: 'settings'; restore?: boolean }
  | { kind: 'quick' }
  | { kind: 'return'; id: string }
  | { kind: 'metadata'; id: string }
  | { kind: 'item'; id?: string; batch?: Batch }
  | { kind: 'sale'; id?: string; batchId?: string; sale?: Sale; copy?: Sale }
  | { kind: 'detail'; id: string }
export type Open = (panel: Panel | null) => void
export type Remove = (kind: 'sale' | 'item' | 'batch', id: string) => void
export type Deliver = (itemId: string, batchId: string, qty?: number) => void
export type Scope = { item?: string; category?: string; alerts?: boolean; onTheWay?: boolean }

function SaleActions({ sale: s, open, remove, r }: {
  sale: Report['sales'][number]; open: Open; remove: Remove; r: Report
}) {
  const target = [s.name, showDate(s.date), money(s.total, r.currency), s.qty + ' units'].join(' · ')
  const menu = useRef<HTMLDetailsElement>(null)
  function collapse() {
    menu.current!.open = false
    menu.current!.querySelector('summary')?.focus()
  }
  return <div className="actions saleActions">
    <button className="link" disabled={!!s.returns} title={tr("Edit sale")} aria-label={tr('Edit sale · ') + target}
      onClick={() => open(s.returns ? {kind:'return',id:s.id} : { kind: 'sale', sale: s })}><Pencil />{tr("Edit")}</button>
    <details ref={menu} onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
    }} onKeyDown={e => {
      if (e.key === 'Escape' && e.currentTarget.open) {
        e.preventDefault()
        e.stopPropagation()
        collapse()
      }
    }}>
      <summary aria-label={tr('More actions · ') + target}>{tr("More")}</summary>
      <button className="link" aria-label={tr('Duplicate sale · ') + target}
        onClick={() => { collapse(); open({ kind: 'sale', copy: repeatSale(s) }) }}><Copy />{tr("Duplicate")}</button>
      {!r.legacy && <button className="link" onClick={() => { collapse(); open({kind:'return',id:s.id}) }}>{tr("Returns & refunds")}</button>}
      {!s.order && !s.returns && <button className="link negative" aria-label={tr('Delete sale · ') + target}
        onClick={() => { collapse(); remove('sale', s.id) }}><Trash2 />{tr("Delete")}</button>}
    </details>
  </div>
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
        aria-label={tr('Search ') + what}
        placeholder={tr('Search ') + what + '…'}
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
        {active ? tr('Filtered') : tr('Filter')}
      </button>
      {shown && (
        <div className="popover scroll">
          {children}
          <div className="flex justify-between">
            <button onClick={clear}>{tr("Reset")}</button>
            <button className="primary" onClick={() => show(false)}>
              {tr("Done")}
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
          <option dir="auto" key={c} value={c}>
            {label === tr('Channel') ? c : tr(c)}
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
          {tr("Show more")}
        </button>
      )}
    </div>
  )
}

const itemDefaults = { q: '', category: '', status: '', onTheWayOnly: false, overdue: false, sort: 'Recently added' }
const saleDefaults = { queue: 'All orders' as OrderFilter, q: '', from: '', to: '', channel: '', sort: 'Recently added', relative: '' }

type Props = {
  view: ManagementView
  r: Report
  open: Open
  remove: Remove
  deliver: Deliver
  report: ReturnType<typeof import('./reporting').periodReport>
  initial: Scope
  split: number
  setSplit: (v: number) => void
  date: string
}

function OrderStatus({ sale: s, r }: { sale: Report['sales'][number]; r: Report }) {
  if (s.review) return <small className="negative">{tr("Needs review · Pending cost")}</small>
  if (!s.order) return null
  return <small className="block">
    {s.fulfilled}{tr(" fulfilled · ")}{s.ready}{tr(" ready · ")}{s.reserved - s.ready}{tr(" waiting")}
    {!!s.cancelled && ' · ' + s.cancelled + tr(' cancelled')} · {money(s.earned, r.currency)}{tr(" earned")}
    {' · '}{s.order.paidDate ? money(s.advance, r.currency) + tr(' advance') : money(s.due, r.currency) + tr(' due')}
    {' · '}{tr("Manage order")}
  </small>
}

export function Management({ view, r, report, open, remove, deliver, initial, split, setSplit, date }: Props) {
  const fmt = (n: number) => money(n, r.currency)
  const inventoryView = view === 'Inventory'
  const salesView = view === 'Sales'
  const [scope, filter] = useState(initial)
  const [salesPane, showSales] = useState(false)
  const [byMovement, setByMovement] = useState(initial.category !== undefined)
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
    (scope.category === undefined || categoryKey(i.groupName) === categoryKey(scope.category)) &&
    (!scope.alerts || (i.status !== 'In Stock' && i.status !== 'On the Way'))
  const scoped = !!(scope.item || scope.category !== undefined || scope.alerts)
  const products = useMemo(() => {
    const q = norm(a.q)
    const rows = r.items
      .filter((i) => {
        if (!inScope(i)) return false
        if (a.category && (categoryKey(a.category) !== categoryKey(i.category)))
          return false
        return matchesInventory(i, q, false) || norm(categoryText(categoryLabel(i.groupName))).includes(q)
      })
      .reverse()
    if (a.sort === 'Category') rows.sort((x, y) => categoryText(categoryLabel(x.groupName)).localeCompare(categoryText(categoryLabel(y.groupName))) || x.name.localeCompare(y.name))
    if (a.sort === 'Stock value') rows.sort((x, y) => y.stock - x.stock)
    if (a.sort === 'Name') rows.sort((x, y) => x.name.localeCompare(y.name))
    if (a.sort === 'Lowest stock') rows.sort((x, y) => x.left - y.left)
    if (a.sort === 'Highest profit') rows.sort((x, y) => y.profit - x.profit)
    return rows
  }, [a, scope, r, language])
  const shipmentsInScope = useMemo(() => inventoryView || a.onTheWayOnly
    ? shipments(products, date, norm(a.q)) : [], [inventoryView, products, a.onTheWayOnly, a.q, date])
  const incoming = useMemo(() => shipmentsInScope.filter(({item,state}) =>
    (!a.overdue || state === 'Overdue') && (!a.status || a.status === item.status)),
    [shipmentsInScope, a.overdue, a.status])
  const items = useMemo(() => {
    if (a.onTheWayOnly) {
      const ids = new Set(incoming.map(row => row.item.id))
      return products.filter(i => ids.has(i.id))
    }
    return a.status ? products.filter(i => i.status === a.status) : products
  }, [products, incoming, a.onTheWayOnly, a.status])
  const groups = useMemo(() => {
    const totals = new Map<string, { count: number; total: number }>()
    for (const s of r.sales) {
      const group = saleGroup(s.id)
      if (!group) continue
      const value = totals.get(group) ?? { count: 0, total: 0 }
      value.count++
      value.total += s.total
      totals.set(group, value)
    }
    return totals
  }, [r.sales])
  const { sales: orders, movementRows } = useMemo(() => {
    const q = norm(b.q)
    const matchesOrder = (s: Report['sales'][number]) =>
      norm([s.name, s.channel, s.notes, s.id, s.date, showDate(s.date)].join(' ')).includes(q) ||
      byId.get(s.itemId)!.batches.some(bt => trackingMatches(bt.trackingNote,q))
    const rows = r.sales
      .filter(
        (s) =>
          inScope(byId.get(s.itemId)!) &&
          (byMovement || !from || s.date >= from) &&
          (byMovement || !to || s.date <= to) &&
          (!b.channel || norm(s.channel) === norm(b.channel)) &&
          (byMovement || !q || matchesOrder(s)),
      )
      .reverse()
    if (byMovement) return { sales: rows, movementRows: filterMovements(report, rows, q, showDate, matchesOrder) }
    if (b.sort === 'Highest balance') rows.sort((x, y) => y.due - x.due)
    if (b.sort === 'Newest date') rows.sort((x, y) => y.date.localeCompare(x.date))
    if (b.sort === 'Oldest date') rows.sort((x, y) => x.date.localeCompare(y.date))
    if (b.sort === 'Highest profit') rows.sort((x, y) => y.profit - x.profit)
    if (b.sort === 'Highest price') rows.sort((x, y) => y.total - x.total)
    return { sales: rows, movementRows: [] }
  }, [b, from, to, scope, r, byId, byMovement, report, language])
  const sales = useMemo(() => byMovement || b.queue === 'All orders' ? orders
    : orders.filter(orderMatches[b.queue]), [orders, byMovement, b.queue])
  const visibleCount = useMemo(() => saleCount(sales), [sales])
  const totalCount = useMemo(() => saleCount(r.sales), [r.sales])
  const scopedItem = scope.item ? byId.get(scope.item) : undefined
  const itemSummary = useMemo(() => {
    let reserved = 0, batches = 0, stock = 0
    let spent = 0,
      bought = 0,
      left = 0,
      onTheWay = 0
    for (const i of items) {
      stock += i.stock
      spent += i.spent
      bought += i.bought
      left += i.left
      onTheWay += i.onTheWay
      reserved += i.reserved
      batches += i.incomingBatches
    }
    if (a.onTheWayOnly) {
      batches = incoming.length
      onTheWay = incoming.reduce((n,row) => n + row.qty,0)
    }
    return { stock, spent, bought, left, onTheWay, reserved, batches }
  }, [items,incoming,a.onTheWayOnly])
  const saleSummary = useMemo(() => {
    let due = 0, fees = 0, total = 0,
      profit = 0,
      qty = 0
    if (byMovement) {
      for (const m of movementRows) {
        fees += m.fees
        total += m.revenue
        profit += m.profit
        qty += m.qty
      }
      return {total,profit,qty,fees,due}
    }
    for (const s of sales) {
      due += s.due
      fees += s.earnedFees
      total += s.earned
      profit += s.profit
      qty += s.fulfilled - s.returned
    }
    return { total, profit, qty, fees, due }
  }, [sales,byMovement,movementRows])
  const categories = useMemo(
    () =>
      Array.from(
        new Map(r.items.filter((i) => i.category).map((i) => [categoryKey(i.category), i.groupName])).values(),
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
    clamp(((rtl() ? area.current!.getBoundingClientRect().right - e.clientX : e.clientX - area.current!.getBoundingClientRect().left) - 8) / (width - 16))
  // Popover Reset preserves the search box query.
  const resetItemFilters = () => setA((old) => ({ ...itemDefaults, q: old.q }))
  const resetSaleFilters = () => {
    setByMovement(false)
    setB(old => ({...saleDefaults,q:old.q}))
  }
  const clearItemsPane = () => {
    setA(itemDefaults)
    if (scoped) filter({})
  }
  const clearSalesPane = () => {
    setB(saleDefaults)
    setByMovement(false)
    if (scoped) filter({})
  }
  const aActive = a.category || a.status || a.sort !== itemDefaults.sort
  const bActive = b.queue !== 'All orders' || byMovement || from || to || b.channel || b.sort !== saleDefaults.sort
  function receiptSummary(i: Row) {
    if (i.incomingBatches !== 1 || r.legacy) return ''
    const batch = i.batches.find(b => b.deliveryStatus === 'on_the_way')!
    const held = r.waiting.get(batch.id) ?? 0
    return tr(' · On receipt, ') + (i.onTheWay - held) + tr(' more available, ') + held + tr(' held')
  }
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
      {inventoryView && <QuickFilters label={tr("Inventory filters")} options={stockFilters}
        active={a.overdue ? 'Overdue' : a.onTheWayOnly ? 'Incoming' : a.status || 'All products'}
        counts={{
          'All products': products.length,
          'Low Stock': products.filter(i => i.status === 'Low Stock').length,
          'Sold Out': products.filter(i => i.status === 'Sold Out').length,
          Incoming: shipmentsInScope.length,
          Overdue: shipmentsInScope.filter(row => row.state === 'Overdue').length,
        }}
        change={name => setA({ ...a, status: name === 'Low Stock' || name === 'Sold Out' ? name : '',
          onTheWayOnly: name === 'Incoming' || name === 'Overdue', overdue: name === 'Overdue' })}
      />}
      {salesView && !byMovement && <QuickFilters label={tr("Order filters")} options={orderFilters}
        active={b.queue} change={queue => setB({ ...b, queue })}
        counts={{
          'All orders': orders.length,
          'Ready to ship': orders.filter(orderMatches['Ready to ship']).length,
          'Waiting for stock': orders.filter(orderMatches['Waiting for stock']).length,
          'Payment due': orders.filter(orderMatches['Payment due']).length,
          Adjusted: orders.filter(orderMatches.Adjusted).length,
        }}
      />}
      {view === 'Overview' && <div className="compactPanes toggle" role="group" aria-label={tr("Management pane")}>
        <button id="showInventory" aria-pressed={!salesPane} className={!salesPane ? 'active' : ''}
          onClick={() => showSales(false)}>{tr("Items & Costs · ")}{items.length}</button>
        <button aria-pressed={salesPane} className={salesPane ? 'active' : ''}
          onClick={() => showSales(true)}>{tr("Sales Log · ")}{byMovement ? movementRows.length : visibleCount}</button>
      </div>}
      {(scoped || (view === 'Overview' && a.onTheWayOnly)) && (
        <button className="scope selected" title={tr("Clear dashboard filter")} onClick={() => {
          filter({})
          if (!salesView) showSales(false)
          setA({ ...a, onTheWayOnly: false, overdue: false })
          requestAnimationFrame(() => document.getElementById(salesView ? 'salesSearch' : 'inventorySearch')?.focus())
        }}>
          <bdi>
            {scope.item ? (scopedItem?.name ?? tr('Removed item')) : scope.category !== undefined ? categoryText(categoryLabel(scope.category)) : scope.alerts ? tr('Stock alerts') : a.overdue ? tr('Overdue') : tr('On the Way')}
          </bdi>
          · {items.length} {items.length === 1 ? tr('product') : tr('products')}
          {a.onTheWayOnly && <> · {itemSummary.batches} {itemSummary.batches === 1 ? tr('batch') : tr('batches')} · {itemSummary.onTheWay}{tr(" incoming")}</>}
          {' · '}{tr("Clear filter ")}<X />
        </button>
      )}
      <div
        className="management"
        data-view={view}
        data-pane={salesView || (!inventoryView && salesPane) ? 'sales' : 'inventory'}
        ref={area}
        style={{
          gridTemplateColumns: view !== 'Overview' ? 'minmax(0, 1fr)' : 'minmax(0,' + fraction + 'fr) 16px minmax(0,' + (1 - fraction) + 'fr)',
        }}
      >
        <section>
          <h3>
            <Package />{tr(" Items & Costs")}{' '}
            <span className="counter">
              {items.length === r.items.length ? items.length : items.length + ' / ' + r.items.length}
            </span>
          </h3>
          <div className="tools">
            <SearchField
              id="inventorySearch"
              value={a.q}
              set={(q) => setA({ ...a, q })}
              what={tr("items or tracking")}
            />
            {inventoryView ? <select className="categoryPick" aria-label={tr("Filter by category")} dir="auto"
              value={a.category} onChange={e => setA({ ...a, category: e.target.value })}>
              <option value="">{tr("All categories")}</option>
              <option value=" ">{tr("Uncategorized")}</option>
              {categories.map(c => <option key={c} value={c}>{categoryText(categoryLabel(c))}</option>)}
            </select> : <button
              type="button"
              className={'chipToggle' + (a.onTheWayOnly ? ' selected' : '')}
              aria-pressed={a.onTheWayOnly}
              title={tr("Filter items with batches on the way")}
              onClick={() => setA({ ...a, overdue: false, onTheWayOnly: !a.onTheWayOnly })}
            >
              <Truck size={14} />
              {tr("On the Way")}{r.inTransitItems.length > 0 ? ` (${r.inTransitItems.length} ${tr(r.inTransitItems.length === 1 ? 'product' : 'products')})` : ''}
            </button>}
            <Filter title={tr("Item filters")} active={!!aActive} clear={resetItemFilters}>
              {!inventoryView && <label>
                {tr("Category")}
                <select
                  dir="auto"
                  value={a.category}
                  onChange={(e) => setA({ ...a, category: e.target.value })}
                >
                  <option value="">{tr("All categories")}</option>
                  <option value=" ">{tr("Uncategorized")}</option>
                  {categories.map((c) => (
                    <option dir="auto" key={c} value={c}>
                      {categoryText(categoryLabel(c))}
                    </option>
                  ))}
                </select>
              </label>}
              <Options
                label={tr("Status")}
                value={a.status}
                set={(status) => setA({ ...a, status })}
                choices={['In Stock', 'Low Stock', 'Sold Out', 'Check Qty']}
                empty={tr("All statuses")}
              />
              <Options
                label={tr("Sort items")}
                value={a.sort}
                set={(sort) => setA({ ...a, sort })}
                choices={[itemDefaults.sort, 'Name', 'Category', 'Stock value', 'Lowest stock', 'Highest profit']}
              />
            </Filter>
          </div>
          {r.items.length > 0 && (
            <div
              className="summary"
              title={tr("Totals for visible items")}
              aria-label={tr("Visible inventory totals")}
            >
              <span>
                {tr("Spent")}{' '}
                <b className="num" title={fmt(itemSummary.spent)}>
                  {fmt(itemSummary.spent)}
                </b>
              </span>
              {inventoryView && <span>{tr("Stock value ")}<b className="num">{fmt(itemSummary.stock)}</b></span>}
              <span>
                {itemSummary.onTheWay > 0 ? tr('Delivered') : tr('Bought')} <b>{itemSummary.bought}</b>
              </span>
              <span>
                <b>{itemSummary.left}{tr(" available · ")}{itemSummary.onTheWay}{tr(" incoming")}</b>
                {!!itemSummary.reserved && <b>{itemSummary.reserved}{tr(" reserved")}</b>}
              </span>
            </div>
          )}
          {a.onTheWayOnly ? <List key={JSON.stringify([a,scope,'incoming'])} rows={incoming}
            empty={<div className="emptyList">{tr("No matching shipments")}<button onClick={clearItemsPane}>{tr("Clear filters")}</button></div>}
            render={({item:i,batch:b,state,qty}) => <div className="entry" key={b.id}>
              <button className="entryMain" onClick={() => open({kind:'item',id:i.id,batch:b})}>
                <bdi>{i.name}</bdi> · {qty}{tr(" incoming · ")}{r.waiting.get(b.id) ?? 0}{tr(" reserved incoming")}
                <small className="meta">{tr(state)} {b.expectedDate}{tr(" · Purchased ")}{b.date} · {b.id.slice(0,8)} · {trackingInfo(b.trackingNote ?? '')?.carrier ?? tr('Carrier unknown')}</small>
              </button>
              {b.trackingNote && <TrackingActions value={b.trackingNote}/>}
              <div className="actions">
                {i.incomingBatches > 1 && <button className="link" onClick={() => handleRowDeliver(i)}>{tr("Choose shipment (")}{i.incomingBatches})</button>}
                {qty > 1 && !r.legacy && <details><summary>{tr("Partial receipt")}</summary>
                  <form onSubmit={e => { e.preventDefault(); deliver(i.id,b.id,Number(new FormData(e.currentTarget).get('units'))) }}>
                    <input name="units" type="number" aria-label={tr('Units received · ')+i.name+' · '+b.id} min={1} max={qty-1} defaultValue={1} required/>
                    <button>{tr("Receive")}</button>
                  </form></details>}
                <button className="link" aria-label={tr('Mark delivered · ')+i.name+' · '+b.id} onClick={() => deliver(i.id,b.id)}>{tr("Mark delivered")}</button></div>
            </div>} /> : <List
            key={JSON.stringify([a, scope])}
            rows={items}
            empty={
              <div className="emptyList">
                <Package size={30} />
                {r.items.length ? tr('No matching items') : tr('No inventory yet')}
                {r.items.length ? (
                  <button onClick={clearItemsPane}>{tr("Clear filters")}</button>
                ) : (
                  <button className="primary" onClick={() => open({ kind: 'item' })}>
                    <Plus />
                    {tr("Add your first item")}
                  </button>
                )}
              </div>
            }
            render={(i) => (
              <div key={i.id} className="entry productEntry">
                <button
                  className="entryMain"
                  title={i.name}
                  onClick={() => open({ kind: 'detail', id: i.id })}
                >
                  <div className="entryTop">
                    {(inventoryView || i.icon) && <ItemIcon item={i} />}
                    <bdi title={i.name}>{i.name}</bdi>
                    <Badge item={i} />
                    <ChevronRight size={16} className="ml-auto" />
                  </div>
                  <small className="meta">
                    <bdi title={i.category}>{categoryText(categoryLabel(i.groupName))}</bdi>
                    <span>
                      {i.bought} {i.onTheWay > 0 ? tr('delivered') : tr('bought')} · {i.sold} {i.returned ? tr('net sold') : tr('sold')} ·{' '}
                      <b>{i.left}{tr(" available")}</b>
                      {!!i.reserved && " · " + (i.reserved) + tr(" reserved")}
                      {!!i.unmatched && tr(' · Needs review')}
                      {i.onTheWay > 0 && " · " + (i.onTheWay) + tr(" incoming in ") + (i.incomingBatches) + " " + tr(i.incomingBatches === 1 ? 'batch' : 'batches')}
                      {receiptSummary(i)}
                    </span>
                  </small>
                </button>
                <div className="entryFoot">
                  <div className="fine">
                    {inventoryView && <span>{tr("Stock value ")}<b className="num">{fmt(i.stock)}</b></span>}
                    <span>
                      {tr("Total ")}<b className="num">{fmt(i.spent)}</b>
                    </span>
                    <span>
                      {tr("Avg cost ")}<b className="num">{fmt(i.unit)}</b>
                    </span>
                  </div>
                  <div className="actions">
                    {i.incomingBatches > 0 && (
                      <button
                        className="link deliverBtn"
                        title={
                          i.incomingBatches === 1
                            ? tr('Mark incoming batch delivered')
                            : tr("Choose which of ") + (i.incomingBatches) + tr(" shipments arrived")
                        }
                        aria-label={(i.incomingBatches === 1 ? tr('Mark delivered') : tr('Choose shipment (') + i.incomingBatches + ')') + ' · ' + i.name}
                        onClick={() => handleRowDeliver(i)}
                      >
                        <PackageCheck />
                        {i.incomingBatches === 1 ? tr('Mark delivered') : tr("Choose shipment (") + (i.incomingBatches) + ")"}
                      </button>
                    )}
                    <button className="link" aria-label={tr('Restock · ') + i.name} onClick={() => open({ kind: 'item', id: i.id })}>
                      <Plus />
                      {tr("Restock")}
                    </button>
                    <button
                      className={'link' + (i.left <= 0 ? ' mutedLink' : '')}
                      aria-label={tr('Sell · ') + i.name}
                      onClick={() => open({ kind: 'sale', id: i.id })}
                    >
                      <ShoppingBag />
                      {tr("Sell")}
                    </button>
                  </div>
                </div>
              </div>
            )}
          />}
        </section>
        <div
          className="split"
          role="separator"
          tabIndex={0}
          aria-label={tr("Resize panels")}
          aria-orientation="vertical"
          aria-valuemin={Math.round(100 * min)}
          aria-valuemax={Math.round(100 * (1 - min))}
          aria-valuenow={Math.round(fraction * 100)}
          title={tr("Drag to resize · Double-click to reset")}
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
                  ? clamp(fraction + (rtl() ? 0.03 : -0.03))
                  : e.key === 'ArrowRight'
                    ? clamp(fraction + (rtl() ? -0.03 : 0.03))
                    : 0.5,
              )
            }
          }}
        />
        <section>
          <h3>
            <ReceiptText />{tr(" Sales Log")}{' '}
            <span className="counter">
              {byMovement ? movementRows.length : visibleCount === totalCount ? visibleCount : visibleCount + ' / ' + totalCount}
            </span>
          </h3>
          <div className="tools">
            <SearchField
              id="salesSearch"
              value={b.q}
              set={(q) => setB({ ...b, q })}
              what={tr("sales, dates or channels")}
            />
            <Filter title={tr("Sale filters")} active={!!bActive} clear={resetSaleFilters}>
              <label>{tr("Date basis")}<select value={byMovement ? 'movement' : 'order'} onChange={e => setByMovement(e.target.value === 'movement')}>
                <option value="order">{tr("Order date")}</option><option value="movement">{tr("Fulfillments and returns · ")}{tr(report.period)}</option>
              </select></label>
              {!byMovement && <>
              <div className="flex gap-2">
                {['Today', 'Yesterday'].map((relative) => (
                  <button
                    key={relative}
                    className={b.relative === relative ? 'selected' : ''}
                    onClick={() =>
                      setB({ ...b, relative: b.relative === relative ? '' : relative })
                    }
                  >
                    {tr(relative)}
                  </button>
                ))}
              </div>
              <label>
                {tr("From")}
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setB({ ...b, from: e.target.value, to, relative: '' })}
                />
              </label>
              <label>
                {tr("To")}
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setB({ ...b, from, to: e.target.value, relative: '' })}
                />
              </label>
              {to && from > to && <small className="negative">{tr("End date precedes start date.")}</small>}</>}
              <Options
                label={tr("Channel")}
                value={b.channel}
                set={(channel) => setB({ ...b, channel })}
                empty={tr("All channels")}
                choices={channels}
              />
              {!byMovement && <Options
                label={tr("Sort sales")}
                value={b.sort}
                set={(sort) => setB({ ...b, sort })}
                choices={[
                  saleDefaults.sort,
                  'Newest date',
                  'Oldest date',
                  'Highest profit',
                  'Highest price',
                  'Highest balance',
                ]}
              />}
            </Filter>
          </div>
          {!byMovement && !salesView && b.queue !== 'All orders' && <button className="link"
            onClick={() => setB({ ...b, queue: 'All orders' })}>{tr(b.queue)}{tr(" · Show all orders ")}<X /></button>}
          {byMovement && <button className="link" onClick={() => setByMovement(false)}>{tr("Fulfillments and returns · ")}{tr(report.period)}{tr(" · Show orders")}</button>}
          {r.sales.length > 0 && (
            <div className="summary" title={tr("Totals for visible sales")} aria-label={tr("Visible sales totals")}>
              <span>
                {tr("Earned ")}<b className="num">{fmt(saleSummary.total)}</b>
              </span>
              {salesView && <span>{tr("Fees ")}<b className="num">{fmt(saleSummary.fees)}</b></span>}
              <span>
                {tr("Profit ")}<b className="num">{fmt(saleSummary.profit)}</b>
              </span>
              {salesView && <span>{tr("Margin ")}<b>{percent(saleSummary.total > 0 ? saleSummary.profit / saleSummary.total : null)}</b></span>}
              {salesView && !byMovement && <span>{tr("Payment due ")}<b className="num">{fmt(saleSummary.due)}</b></span>}
              <span>
                {r.returned ? tr('Net units') : tr('Units')} <b>{saleSummary.qty}</b>
              </span>
            </div>
          )}
          {byMovement ? <List rows={movementRows} empty={<div className="emptyList">{tr("No matching movements")}</div>}
            render={m => <div className="entry" key={m.sale+'-'+m.index}>
              <bdi>{m.name}</bdi> · {m.date} · {m.adjustment ? tr('Adjustment') : tr('Fulfillment')} · {m.qty}{tr(" units")}
              <small className="meta">{tr("Order ")}{m.sale} · {m.orderDate}</small>
              <div className="fine">{tr("Earned ")}{fmt(m.revenue)}{tr(" · Fees ")}{fmt(m.fees)}{tr(" · COGS ")}{fmt(m.cogs)}{tr(" · Write-off ")}{fmt(m.writeOff ?? 0)}{tr(" · Profit ")}{fmt(m.profit)}</div>
            </div>}/> : <List
            key={JSON.stringify([b, scope])}
            rows={sales}
            empty={
              <div className="emptyList">
                <ReceiptText size={30} />
                {r.sales.length ? tr('No matching sales') : tr('No sales yet')}
                {!r.items.length ? (
                  <p>{tr("Add an inventory item first to enable Record sale.")}</p>
                ) : r.sales.length ? (
                  <button onClick={clearSalesPane}>{tr("Clear filters")}</button>
                ) : (
                  <button className="primary" onClick={() => open({ kind: 'sale' })}>
                    <Plus />
                    {tr("Record sale")}
                  </button>
                )}
              </div>
            }
            render={(s) => {
              const group = saleGroup(s.id)
              const linked = group && groups.get(group)
              return <div className="entry orderEntry" key={s.id}>
                {group && linked && <button className="link saleLink" onClick={() => {
                  clearSalesPane()
                  setB({ ...saleDefaults, q: group })
                  document.getElementById('salesSearch')?.focus()
                }}>
                  {tr('Sale')} #{group.slice(0,8)} · {linked.count} {tr('items')} · {fmt(linked.total)}
                </button>}
                <button className="entryMain" onClick={() => open(s.returns ? {kind:'return',id:s.id} : { kind: 'sale', sale: s })}>
                  <div className="flex gap-2 items-center">
                    {(salesView || byId.get(s.itemId)?.icon) && <ItemIcon item={byId.get(s.itemId)!} />}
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
                    <span className="num">{fmt(s.unit)}{tr(" each")}</span>
                  </small>
                  {s.batchId && <small className="block">{tr('Batch')} #{s.batchId.slice(0,8)}</small>}
                  <OrderStatus sale={s} r={r} />
                  {s.returns && <small>{s.returned}{tr(" returned · ")}{s.returns.length} {s.returns.length === 1 ? tr('adjustment') : tr('adjustments')}{tr(" · Write-off ")}{fmt(s.writeOff)}</small>}
                </button>
                <div className="entryFoot">
                  <div className="fine">
                    <span>
                      {tr("COGS ")}<b className="num">{fmt(s.cogs)}</b>
                    </span>
                    <span>
                      {tr("Fees ")}<b className="num">{fmt(s.earnedFees)}</b>
                    </span>
                    <strong className={'num ' + (s.profit < 0 ? 'negative' : 'positive')}>
                      {fmt(s.profit)}{tr(" profit · ")}{percent(s.margin)}
                    </strong>
                  </div>
                  <SaleActions sale={s} open={open} remove={remove} r={r} />
                </div>
              </div>
            }}
          />}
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
  const [expand, showAll] = useState(false)
  const i = r.items.find((item) => item.id === id)
  if (!i) return null
  const sales = r.sales.filter((s) => s.itemId === id).reverse()
  const rec = recovery(i)
  const batches = i.batches.slice().reverse()
  const pending = batches.filter(b => b.deliveryStatus === 'on_the_way')
  const complete = batches.filter(b => b.deliveryStatus !== 'on_the_way')

  const copyTracking = (text: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => notify(tr('Tracking note copied')))
      .catch(() => notify(tr('Could not copy tracking note.'), true))
  }

  return (
    <>
      <div className="flex items-center gap-3 flex-wrap">
        <ItemIcon item={i} />
        <Badge item={i} />
        <small>
          <bdi>{categoryText(categoryLabel(i.groupName))}</bdi>{tr(" · Alert at ")}{i.low}{tr(" left")}
        </small>
        <button className="link ml-auto" onClick={() => open({ kind: 'metadata', id })}>
          <Pencil />
          {tr("Edit item")}
        </button>
      </div>
      <p>{r.legacy ? tr('Legacy lifetime average') : tr('Moving average at fulfillment')} · {i.physical}{tr(" on hand · ")}{i.ready}{tr(" held here · ")}{i.reserved - i.ready}{tr(" reserved incoming")}
        {!!i.unmatched && tr(' · Needs review · ') + i.unmatched + tr(' pending cost')}</p>
      <div className="facts selectable">
        <div>
          {i.onTheWay > 0 ? tr('Delivered') : tr('Bought')}
          <b>
            {i.bought}
            {i.onTheWay > 0 ? " · " + (i.onTheWay) + tr(" incoming") : ''}
          </b>
        </div>
        <div>
          {tr("Sold")}
          <b>{i.sold}</b>
        </div>
        <div>
          {tr("Available")}
          <b>{i.left}</b>
        </div>
        <div>
          {tr("Total cost")}
          <b className="num">{fmt(i.spent)}</b>
        </div>
        <div>
          {tr("Avg unit cost")}
          <b className="num">{fmt(i.unit)}</b>
        </div>
        <div>
          {tr("Profit")}
          <b className={'num ' + (i.profit < 0 ? 'negative' : i.profit > 0 ? 'positive' : '')}>
            {fmt(i.profit)}
          </b>
        </div>
      </div>
      <p>
        {i.sold ? (
          <>
            {tr("Sold per unit · Min ")}<span className="num">{fmt(i.min)}</span>{tr(" / Avg")}{' '}
            <span className="num">{fmt(i.avg)}</span>{tr(" / Max ")}<span className="num">{fmt(i.max)}</span>
          </>
        ) : (
          i.returned ? tr('All fulfilled units returned') : tr('No sales yet')
        )}
      </p>
      <div className="payoff">
        <b>
          {rec.paid ? (
            <>
              {tr("Costs covered · ")}<span className="num">{fmt(rec.surplus)}</span>{tr(" ahead")}
            </>
          ) : !rec.units ? (
            tr('Costs not yet recovered')
          ) : (
            rec.units.toString() + tr(' more units to break even')
          )}
        </b>
        <small>
          {!rec.paid && rec.units ? (
            <>
              {tr("At ")}<span className="num">{fmt(rec.price)}</span>{tr(" average after fees")}
              {rec.units > i.left ? tr(' · Exceeds stock left') : ''}
            </>
          ) : (
            <>
              {tr("Net receipts ")}<span className="num">{fmt(i.collected - i.paidFees)}</span>{tr(" · Cost")}{' '}
              <span className="num">{fmt(i.spent)}</span>
            </>
          )}
        </small>
      </div>
      <div className="flex justify-between items-center mt-5">
        <h3>{tr("Purchase batches")}</h3>
        <button className="link" onClick={() => open({ kind: 'item', id })}>
          <Plus />
          {tr("Restock")}
        </button>
      </div>
      <small>
        {r.legacy ? i.bought > 0 ? (
          <>
            <span className="num">{fmt(i.deliveredSpent)}</span> ÷ {i.bought}{tr(" delivered units =")}{' '}
            <span className="num">{fmt(i.unit)}</span>{tr(" avg cost")}
            {i.onTheWay > 0 && (
              <>
                {' '}
                · +{i.onTheWay}{tr(" on the way (")}<span className="num">{fmt(i.inTransitValue)}</span>)
              </>
            )}
          </>
        ) : (
          <>
            <span className="num">{fmt(i.inTransitValue)}</span> ÷ {i.onTheWay}{tr(" incoming units =")}{' '}
            <span className="num">{fmt(i.unit)}</span>{tr(" est. avg cost")}
          </>
        ) : <>{fmt(i.stock)}{tr(" on hand · ")}{fmt(i.inTransitValue)}{tr(" incoming · ")}{fmt(i.cogs)}{tr(" assigned to sales")}</>}
      </small>
      {[...pending, ...(expand || complete.length <= 3 ? complete : [])].map((b) => (
          <div className="batch purchaseBatch" key={b.id}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <b className="num">
                  {b.qty} × {purchasePrice(b.cost, b.costDigit, r.currency)} + {purchasePrice(b.extra, b.extraDigit, r.currency)}{tr(" extra")}
                </b>
                {b.deliveryStatus === 'on_the_way' && (
                  <span className="badge transit">{tr("On the Way")}</span>
                )}
              </div>
              <small className="block">
                {b.deliveryStatus === 'in_stock' && <>{tr('Batch')} #{b.id.slice(0,8)} · </>}{tr("Purchased ")}{showDate(b.date)} · <span className="num">{fmt(batchCost(b))}</span>{tr(" total")}
                {b.deliveryStatus === 'on_the_way' && b.expectedDate
                  ? tr(" · Expected ") + (showDate(b.expectedDate))
                  : ''}
                {b.deliveryStatus === 'in_stock' && b.deliveredDate
                  ? tr(" · Delivered ") + (showDate(b.deliveredDate))
                  : ''}
              </small>
              {b.partial?.map((p,k) => <small className="block" key={k}>{p.qty}{tr(" received · ")}{showDate(p.date)}</small>)}
              {b.deliveryStatus === 'on_the_way' && !r.legacy && <>
                <small className="block">{tr("Batch ")}{b.id.slice(0, 8)} · {outstanding(b)}{tr(" incoming · On receipt, ")}{outstanding(b) - (r.waiting.get(b.id) ?? 0)}{tr(" available · ")}{r.waiting.get(b.id) ?? 0}{tr(" reserved")}</small>
                {outstanding(b) > 1 && <details>
                  <summary>{tr("Receive part")}</summary>
                  <form className="flex gap-2 mt-2" onSubmit={e => {
                    e.preventDefault()
                    deliver(id, b.id, Number(new FormData(e.currentTarget).get('units')))
                  }}>
                    <input type="number" name="units" aria-label={tr("Units received")} required min={1} max={outstanding(b) - 1} defaultValue={1} />
                    <button type="submit">{tr("Receive")}</button>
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
                    title={tr("Copy tracking note")}
                    aria-label={tr("Copy tracking note")}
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
                title={tr("Mark batch delivered")}
                aria-label={tr('Mark delivered · ') + i.name + ' · ' + b.date + ' · ' + outstanding(b) + tr(' units · ') + b.id.slice(0,8)}
                onClick={() => deliver(id, b.id)}
              >
                <PackageCheck />
                {tr("Mark delivered")}
              </button>
            )}
            {!r.legacy && !!r.batchAvailable.get(b.id) && (
              <button className="link batchSell" onClick={() => open({ kind: 'sale', id, batchId: b.id })}>
                <ShoppingBag />{tr('Sell from this batch')} ({r.batchAvailable.get(b.id)})
              </button>
            )}
            <button
              className="link"
              title={tr("Edit purchase")}
              aria-label={tr('Edit purchase · ') + i.name + ' · ' + b.date + ' · ' + b.qty + tr(' units · ') + fmt(batchCost(b))}
              onClick={() => open({ kind: 'item', id, batch: b })}
            >
              <Pencil />{tr("Edit purchase")}
            </button>
            {i.batches.length > 1 && (
              <button
                className="icon dangerHover"
                title={tr("Delete batch")}
                aria-label={tr('Delete purchase · ') + i.name + ' · ' + b.date + ' · ' + b.qty + tr(' units · ') + fmt(batchCost(b))}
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
      <div className="flex items-center justify-between flex-wrap gap-2 mt-5">
        {complete.length > 3 && <button aria-expanded={expand} onClick={() => showAll(!expand)}>
          {expand ? tr('Hide') : tr('Show')} {complete.length}{tr(" completed batches")}
        </button>}
        <h3>{tr("Sales history · ")}{sales.length}</h3>
        <button className="primary" onClick={() => open({ kind: 'sale', id })}>
          {tr("Record sale")}
        </button>
      </div>
      {sales.map((s) => (
        <div className="batch" key={s.id}>
          <div className="min-w-0 flex-1">
            <b>
              {s.batchId && <small>{tr('Batch')} #{s.batchId.slice(0,8)} · </small>}
              {s.qty}{tr(" for ")}<span className="num">{fmt(s.total)}</span> ·{' '}
              <span className="num">{fmt(s.profit)}</span>{tr(" profit")}
            </b>
            <small className="block">
              {showDate(s.date)}{tr(" · Fees ")}<span className="num">{fmt(s.earnedFees)}</span>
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
          <SaleActions sale={s} open={open} remove={remove} r={r} />
        </div>
      ))}
      <footer>
        <button className="danger" onClick={() => remove('item', id)}>
          <Trash2 />{tr("Delete item")}
        </button>
      </footer>
    </>
  )
}
