import { saleAmounts, saleLineId, saleGroup } from './saleGroup'
import { tr, translatedMessage } from './i18n'
import { IconPicker, ItemIcon } from './ItemIcon'
import { moneyInput } from './moneyInput'
import { useId, useRef, useState, useMemo, type FormEvent } from 'react'
import { ChevronDown, Check, Truck, PackageCheck } from 'lucide-react'
import type { Commit } from './session'
import { nextSequence, planSale } from './ledger'
import { calculate } from './model'
import { TrackingActions } from './TrackingActions'
import {
  type Data,
  type Row,
  type Report,
  type Sale,
  type Batch,
  type DeliveryStatus,
  today,
  norm,
  categoryName,
  categoryKey,
  id,
  allocate,
  safe,
  parseMoney,
  purchaseAmounts,
  saleUnitPrice,
  batchCost,
  decimal,
  money,
  percent,
  currencySymbol,
  nextEntriesSinceBackup,
} from './model'

type Props = { r: Report; data: Data; commit: Commit; close: () => void }
const qtyProps = { type: 'number', min: 1, max: 99999999, required: true }
const validQty = (s: string) => Number.isInteger(+s) && +s > 0 && +s <= 99999999
const amount = (s: string, quantity = 1) => {
  try {
    return parseMoney(s || '0', quantity)
  } catch {
    return null
  }
}

const DEFAULT_CHANNELS = ['Online', 'Cash', 'Card', 'Marketplace', 'PayPal', 'eBay']

function Submit({ close, label, error, disabled }: { disabled?: boolean; close: () => void; label: string; error: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="negative mt-2">
          {error}
        </p>
      )}
      <footer>
        <button type="button" onClick={close}>
          {tr("Cancel")}
        </button>
        <button className="primary" type="submit" disabled={disabled}>
          <Check />
          {label}
        </button>
      </footer>
    </>
  )
}

function Notes({ initial = '' }: { initial?: string }) {
  return (
    <label className="full">
      {tr("Notes")}
      <textarea
        dir="auto"
        name="notes"
        rows={2}
        defaultValue={initial}
        maxLength={5000}
        placeholder={tr("Optional")}
      />
    </label>
  )
}

function DateField({ initial, label, change }: { initial?: string; label: string; change?: (value: string) => void }) {
  const [date, set] = useState(initial)
  return (
    <label>
      {label}
      <input
        type="date"
        name="date"
        value={date ?? today()}
        min="0001-01-01"
        max="9999-12-31"
        onChange={(e) => { set(e.target.value); change?.(e.target.value) }}
      />
    </label>
  )
}

export function ItemForm({
  data,
  r,
  commit,
  close,
  itemId,
  batch,
  metadata,
}: Props & { itemId?: string; batch?: Batch; metadata?: boolean }) {
  const sym = currencySymbol(data.currency)
  const fmt = (n: number) => money(n, data.currency)
  const item = r.items.find((i) => i.id === itemId)
  const [icon, setIcon] = useState(item?.icon ?? '')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(item?.baseName ?? '')
  const [qty, setQty] = useState(String(batch?.qty ?? 1))
  const [cost, setCost] = useState(batch ? decimal(batch.cost, batch.costDigit) : '')
  const [extra, setExtra] = useState(batch ? decimal(batch.extra, batch.extraDigit) : '')
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatus>(
    batch?.deliveryStatus ?? 'in_stock',
  )
  const [expectedDate, setExpectedDate] = useState(batch?.expectedDate ?? '')
  const [deliveredDateInput, setDeliveredDateInput] = useState(batch?.deliveredDate ?? '')
  const [trackingNote, setTrackingNote] = useState(batch?.trackingNote ?? '')
  const [error, setError] = useState('')
  const [variant, setVariant] = useState(item?.variant ?? '')
  const [sku, setSku] = useState(item?.sku ?? '')
  const [creating, create] = useState(false)
  const matches = r.items.filter(i => norm(i.baseName) === norm(name))
  const match = matches[0]
  const [restockId, choose] = useState('')
  const [category, setCategory] = useState(item?.category ?? '')
  const [low, setLow] = useState(String(item?.low ?? data.low))
  const [suggest, setSuggest] = useState(false)
  const nameField = useRef<HTMLInputElement>(null)
  const existing = item || matches.find(i => i.id === restockId)
  const restock = !!existing && !batch && !metadata
  const conflict = !item && match && !restock && !creating
  const canSuggest = !!category.trim() && !data.categories.some(c => categoryKey(c) === categoryKey(category))
  const categories = suggest && canSuggest && !restock ? [...data.categories, categoryName(category)] : data.categories
  const purchase = useMemo(() => {
    if (!validQty(qty)) return null
    try {
      const amounts = purchaseAmounts(cost, extra)
      return { amounts, total: batchCost({ ...amounts, qty: +qty }) }
    } catch {
      return null
    }
  }, [cost, extra, qty])
  const total = purchase?.total ?? NaN
  const batchUnitLanded =
    Number.isSafeInteger(total) && validQty(qty) ? allocate(total, 1, +qty) : null
  const projectedAvg = useMemo(() => {
    if (!restock || !existing || !Number.isSafeInteger(total) || !validQty(qty)) return null
    if (deliveryStatus === 'on_the_way') return null
    try {
      const nextSpent = safe((r.legacy ? existing.deliveredSpent : existing.stock) + total)
      const nextBought = safe((r.legacy ? existing.bought : existing.physical) + +qty)
      return allocate(nextSpent, 1, nextBought)
    } catch {
      return null
    }
  }, [restock, existing, total, qty, deliveryStatus, r.legacy])

  const showTrackingField = deliveryStatus === 'on_the_way' || Boolean(batch?.trackingNote || trackingNote)
  const showDeliveredDateField = deliveryStatus === 'in_stock' && !!batch

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) return setError(tr('Enter an item name.'))
    if (itemId && (!item || (batch && !item.batches.some(b => b.id === batch.id))))
      return setError(tr('This purchase changed. Reopen the item.'))
    if (conflict) return setError(tr('Choose restock or use another name.'))
    if (!restock && !batch) {
      const duplicate = matches.find(i => i.id !== itemId && norm(i.variant ?? '') === norm(variant)
        && (variant.trim() || (!sku.trim() && !i.sku)))
      const collision = r.items.find(i => i.id !== itemId && sku.trim() && norm(i.sku ?? '') === norm(sku))
      const conflictItem = duplicate ?? collision
      if (conflictItem) return setError(tr('Already used by ') + conflictItem.name +
        tr('. Edit or restock that item, or correct the label and SKU.'))
    }
    const values = { ...(icon ? {icon} : {}), name: name.trim(), category: categoryName(category), low: Number(low),
      ...(variant.trim() ? {variant:variant.trim()} : {}), ...(sku.trim() ? {sku:sku.trim()} : {}) }
    if (metadata) {
      const items = data.items.map(i => {
        if (i.id !== itemId) return i
        const {icon:oldIcon,variant:oldLabel,sku:oldSku,...base} = i
        return {...base,...values}
      })
      void commit({ ...data, items, categories }, tr('Item updated'))
      return
    }
    if (!purchase) return setError(tr('Check the quantity and amounts.'))
    const form = new FormData(e.currentTarget)
    const exp = expectedDate.trim()
    const trk = trackingNote.trim()
    const deliveredDate =
      deliveryStatus === 'in_stock'
        ? batch?.deliveryStatus === 'on_the_way'
          ? deliveredDateInput || today()
          : deliveredDateInput.trim() || batch?.deliveredDate
        : undefined
    const b: Batch = {
      id: batch?.id || id(),
      ...(batch?.partial ? { partial: batch.partial } : {}),
      ...(!r.legacy && (!batch || batch.deliveryStatus !== deliveryStatus)
        ? { sequence:nextSequence(data) } : batch?.sequence ? {sequence:batch.sequence} : {}),
      qty: +qty,
      ...purchase.amounts,
      date: String(form.get('date') || today()),
      notes: String(form.get('notes') || ''),
      deliveryStatus,
      ...(exp ? { expectedDate: exp } : {}),
      ...(deliveredDate ? { deliveredDate } : {}),
      ...(trk ? { trackingNote: trk } : {}),
    }
    const items = existing
      ? data.items.map((i) =>
          i.id !== existing.id
            ? i
            : batch
              ? { ...i, batches: i.batches.map((v) => (v.id === b.id ? b : v)) }
              : { ...i, batches: [...i.batches, b] },
        )
      : [...data.items, { id: id(), ...values, batches: [b] }]
    const entriesSinceBackup = batch ? data.entriesSinceBackup : nextEntriesSinceBackup(data)
    void commit(
      { ...data, items, categories, ...(entriesSinceBackup !== undefined ? { entriesSinceBackup } : {}) },
      batch
        ? tr('Purchase updated')
        : deliveryStatus === 'on_the_way'
          ? restock
            ? tr('Incoming stock added')
            : tr('Incoming item added')
          : restock
            ? tr('Stock added')
            : tr('Item added'),
    )
  }
  return (
    <form onSubmit={submit} data-state={JSON.stringify([expectedDate, deliveredDateInput, trackingNote, category, low, suggest, restockId, icon])}>
      <div className="formGrid">
        <label className="full">
          {tr("Item name")}
          <input
            dir="auto"
            ref={nameField}
            autoFocus={!itemId || metadata}
            readOnly={!!itemId && !metadata}
            value={name}
            maxLength={120}
            required
            placeholder={tr("What did you buy?")}
            onChange={e => { setName(e.target.value); choose(''); create(false); setError('') }}
          />
        </label>
        {!item && match && <div className="full reviewBlock">
          <bdi>{match.name}</bdi>{tr(" already exists · ")}{match.left}{tr(" available · ")}{fmt(match.unit)}{tr(" average cost")}
          <p>{restock ? tr('Only purchase details will be added. Your draft category and alert are saved until you leave this form.') : tr('Keep this purchase and choose how to continue.')}</p>
          <div className="flex flex-wrap gap-2">
            {!restock && matches.map(i => <button type="button" key={i.id} onClick={() => { choose(i.id); create(false) }}>
              {tr("Restock existing item")}{matches.length > 1 && <bdi> · {i.name}</bdi>}</button>)}
            {!r.legacy && !creating && <button type="button" onClick={() => { create(true); choose('') }}>{tr("Create variant")}</button>}
            <button type="button" onClick={() => {
              choose('')
              nameField.current?.focus()
              nameField.current?.select()
            }}>{tr("Use a different name")}</button>
          </div>
        </div>}
        {!restock && !batch && !conflict && <IconPicker name={name} icon={icon} change={setIcon}
          busy={busy} setBusy={setBusy} />}
        {!r.legacy && !restock && !batch && (!conflict || metadata) && <>
          <label>{tr("Variant label")}{creating ? tr(' or SKU') : tr(' (optional)')}
            <input dir="auto" value={variant} required={creating && !sku.trim()} maxLength={120} placeholder={tr("Size, color or condition")} onChange={e => setVariant(e.target.value)} />
          </label>
          <label>{tr("SKU (optional)")}<input dir="auto" value={sku} maxLength={120} onChange={e => setSku(e.target.value)} /></label>
        </>}
        {batch && item && <p className="full hint"><bdi>{item.name}</bdi>{tr(" · Purchase ")}{batch.id}</p>}
        {restock && (
          <p className="full hint">
            {tr("Adding a batch to ")}<bdi>{existing.name}</bdi> · {existing.left}{tr(" available")}
            {existing.onTheWay > 0 ? " · +" + (existing.onTheWay) + tr(" on the way") : ''}{tr(" at")}{' '}
            <span className="num">{fmt(existing.unit)}</span>{tr(" avg cost")}
          </p>
        )}
        {!metadata && <>
          <label>
            {tr("Qty bought")}
            <input
              autoFocus={!!itemId}
              {...qtyProps}
              onFocus={(e) => e.target.select()}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </label>
          <label>
            {tr("Cost each (")}{sym})
            <input {...moneyInput} required value={cost} onChange={(e) => setCost(e.target.value)} />
          </label>
          <label>
            {tr("Shipping / Extra (")}{sym})
            <input {...moneyInput} value={extra} onChange={(e) => setExtra(e.target.value)} />
          </label>
          <DateField initial={batch?.date} label={tr("Purchase date")} />
          <div className="full statusField">
            <span className="fieldLabel">{tr("Delivery status")}</span>
            <div className="toggle" role="group" aria-label={tr("Delivery status")}>
              <button
                type="button"
                aria-pressed={deliveryStatus === 'in_stock'}
                className={deliveryStatus === 'in_stock' ? 'active' : ''}
                onClick={() => setDeliveryStatus('in_stock')}
              >
                <PackageCheck />
                {tr("In Stock")}
              </button>
              <button
                type="button"
                aria-pressed={deliveryStatus === 'on_the_way'}
                className={deliveryStatus === 'on_the_way' ? 'active' : ''}
                onClick={() => setDeliveryStatus('on_the_way')}
              >
                <Truck />
                {tr("On the Way")}
              </button>
            </div>
          </div>
          {deliveryStatus === 'on_the_way' && (
            <label>
              {tr("Expected date")}
              <input
                type="date"
                name="expectedDate"
                value={expectedDate}
                min="0001-01-01"
                max="9999-12-31"
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            </label>
          )}
          {showDeliveredDateField && (
            <label>
              {tr("Delivered date")}
              <input
                type="date"
                name="deliveredDate"
                value={deliveredDateInput}
                min="0001-01-01"
                max="9999-12-31"
                onChange={(e) => setDeliveredDateInput(e.target.value)}
              />
            </label>
          )}
          {showTrackingField && (
            <label className={deliveryStatus === 'in_stock' && !showDeliveredDateField ? 'full' : ''}>
              {tr("Tracking / Note")}
              <input
                dir="auto"
                name="trackingNote"
                value={trackingNote}
                maxLength={200}
                placeholder={tr("Carrier, tracking #, or note")}
                onChange={(e) => setTrackingNote(e.target.value)}
              />
            </label>
          )}
          {deliveryStatus === 'on_the_way' && (
            <TrackingActions value={trackingNote} onChange={setTrackingNote} />
          )}
        </>}
        {!restock && !batch && (
          <>
            <label>
              {tr("Category")}
              <input
                dir="auto"
                list="categories"
                name="category"
                value={category}
                onChange={e => setCategory(e.target.value)}
                maxLength={120}
                placeholder={tr("Choose or type your own")}
              />
            </label>
            <datalist id="categories">
              {Array.from(new Set([...data.categories, ...r.items.map(i => i.groupName).filter(Boolean)])).map((c) => (
                <option dir="auto" key={c}>
                  {c}
                </option>
              ))}
            </datalist>
            <label>
              {tr("Low stock alert qty")}
              <input {...qtyProps} min={0} name="low" value={low} onChange={e => setLow(e.target.value)} />
            </label>
            {canSuggest && <label className="full autoCheckToggle">
              <input type="checkbox" checked={suggest} onChange={e => setSuggest(e.target.checked)} />
              {tr("Save as suggestion")}
            </label>}
            {metadata && item && categoryKey(category) !== categoryKey(item.category) &&
              <p className="full">{tr("Past purchases and sales for this product will move to the new category in reports. Amounts stay the same.")}</p>}
          </>
        )}
        {!metadata && <Notes initial={batch?.notes} />}
      </div>
      {!metadata && <div className="preview flex-wrap">
        <span>
          {tr("Total cost ")}<strong className="num">{Number.isSafeInteger(total) ? fmt(total) : '—'}</strong>
        </span>
        {batchUnitLanded !== null && (
          <small className="ml-auto">
            {tr("Unit landed ")}<b className="num">{fmt(batchUnitLanded)}</b>
            {projectedAvg !== null && (
              <>
                {' '}
                {tr("· New avg ")}<b className="num">{fmt(projectedAvg)}</b>
              </>
            )}
          </small>
        )}
        {deliveryStatus === 'on_the_way' && (
          <small className="w-full">
            {tr("Counted in Total Spent · Excluded from stock left until delivered")}
          </small>
        )}
      </div>}
      <Submit disabled={busy || !!conflict}
        label={metadata || batch ? tr('Save changes') : restock ? tr('Add stock') : tr('Add item')}
        error={error}
        close={close}
      />
    </form>
  )
}

function ItemPicker({
  currency,
  items,
  selected,
  pick,
}: {
  currency: Data['currency']
  items: Row[]
  selected?: Row
  pick: (id: string) => void
}) {
  const list = useId()
  const [expanded, expand] = useState(false),
    [q, search] = useState(selected?.name || ''),
    [index, highlight] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const results =
    selected && q === selected.name
      ? [selected, ...items.filter((i) => i.id !== selected.id)]
      : items.filter((i) => norm(i.name).includes(norm(q)) || !!i.sku && norm(i.sku).includes(norm(q)))
  function choose(i: Row) {
    pick(i.id)
    search(i.name)
    expand(false)
    input.current?.closest('.saleLine')?.querySelector<HTMLInputElement>('[name=qty]')?.focus()
  }
  return (
    <div className="picker full">
      <label>
        {tr("Item sold")}
        <input
          dir="auto"
          ref={input}
          autoFocus={!selected}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={expanded ? list : undefined}
          aria-activedescendant={expanded && results[index] ? list + '-' + index : undefined}
          placeholder={tr("Search inventory…")}
          value={q}
          onChange={(e) => {
            search(e.target.value)
            const exact = items.filter(i => norm(i.name) === norm(e.target.value))
            pick(exact.length === 1 ? exact[0].id : '')
            expand(true)
            highlight(0)
          }}
          onClick={(e) => {
            e.currentTarget.select()
            highlight(0)
            expand(true)
          }}
          onBlur={() => {
            expand(false)
            if (!selected && results.length === 1) {
              pick(results[0].id)
              search(results[0].name)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && expanded) {
              e.preventDefault()
              e.stopPropagation()
              expand(false)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const n = Math.max(
                0,
                Math.min(results.length - 1, index + (expanded ? (e.key === 'ArrowUp' ? -1 : 1) : 0)),
              )
              expand(true)
              highlight(n)
              document.getElementById(list + '-' + n)?.scrollIntoView({ block: 'nearest' })
            }
            if (e.key === 'Enter' && expanded) {
              e.preventDefault()
              if (results[index]) choose(results[index])
            }
          }}
        />
      </label>
      <ChevronDown size={16} />
      {expanded && (
        <div id={list} role="listbox" className="results scroll">
          {!results.length && <p>{tr("No matching items")}</p>}
          {results.map((i, k) => (
            <button
              type="button"
              role="option"
              aria-selected={k === index}
              id={list + '-' + k}
              key={i.id}
              className={k === index ? 'selected' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              {i.icon && <ItemIcon item={i} />}
              <bdi className="pickName">{i.name}</bdi>
              <small>
                {i.left}{tr(" available · ")}{i.onTheWay}{tr(" incoming · ")}{money(i.unit, currency)}{tr(" avg cost")}
              </small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}


function newLine(item = '', batch = '', initial?: Sale) {
  return {
    key: initial?.id ?? String(id()), item, batch, payment: '', each: false,
    qty: String(initial?.qty ?? 1), price: initial ? decimal(initial.total) : '',
    locked: undefined as number | undefined,
  }
}
type Line = ReturnType<typeof newLine>

export function SaleForm({
  r,
  data,
  commit,
  close,
  itemId,
  sale,
  batchId,
  copy,
}: Props & { itemId?: string; batchId?: string; sale?: Sale; copy?: Sale }) {
  const sym = currencySymbol(data.currency)
  const fmt = (n: number) => money(n, data.currency)
  const initial = sale ?? copy

  const [group] = useState(id)
  const [lines, setLines] = useState(() => [newLine(
    initial?.itemId || itemId || (r.items.length === 1 ? r.items[0].id : ''),
    batchId ?? initial?.batchId, initial,
  )])
  const [fees, setFees] = useState(initial ? decimal(initial.fees) : '')
  const [error, setError] = useState('')
  const [combined, combine] = useState(false)
  const [bundle, setBundle] = useState('')
  const multiple = lines.length > 1
  const [saleDate, setDate] = useState(initial?.date ?? today())
  const sequence = useMemo(() => sale ? sale.sequence : nextSequence(data), [sale, data])
  const channelSuggestions = useMemo(() => {
    const map = new Map<string, string>()
    for (const s of data.sales) {
      if (s.channel.trim()) map.set(norm(s.channel), s.channel.trim())
    }
    for (const c of DEFAULT_CHANNELS.map(tr)) {
      if (!map.has(norm(c))) map.set(norm(c), c)
    }
    return [...map.values()]
  }, [data.sales])

  const amounts = useMemo(() => {
    const fee = amount(fees), total = amount(bundle)
    if (fee === null || (combined && total === null)) return
    try {
      return saleAmounts(lines.map(line => {
        if (!validQty(line.qty)) throw Error()
        return { qty: +line.qty, price: combined ? 0 : line.locked ??
          parseMoney(line.price || '0', line.each ? +line.qty : 1) }
      }), fee, combined ? total! : undefined)
    } catch { return }
  }, [lines, fees, combined, bundle])
  const previews = useMemo(() => lines.map((line, index) => {
    if (!line.item || !amounts || !saleDate) return
    const row: Sale = {
      ...amounts.rows[index], id: multiple ? saleLineId(group, line.key) : line.key,
      itemId: line.item, qty: +line.qty, date: saleDate, channel: '', notes: '',
      ...(line.batch ? { batchId: line.batch } : {}), ...(sequence ? { sequence: sequence + index } : {}),
    }
    if (!r.legacy) return planSale(data, row)
    if (!sale) return
    try {
      const result = calculate({ ...data, sales: data.sales.map(s => s.id === row.id ? row : s) })
      const saved = result.sales.find(s => s.id === row.id)!
      return { plan: {}, sale: row, row: saved, left: result.items.find(v => v.id === line.item)!.left }
    } catch { return }
  }), [data, lines, multiple, group, amounts, saleDate, sequence, r.legacy, sale])
  const ready = previews.every(v => v?.row)
  const priced = combined ? !!bundle : lines.every(line => line.price)
  const invalid = previews.some(v => v?.error)
  const unpaidChoice = previews.some((v,k) => v?.row?.reserved && !lines[k].payment)
  const sum = (field: 'earned' | 'earnedFees' | 'cost' | 'reserved' | 'fulfilled') =>
    previews.reduce((n,v) => n + (v?.row?.[field] ?? 0), 0)
  const earned = sum('earned'), cost = sum('cost'), paidFees = sum('earnedFees')
  const profit = earned - paidFees - cost
  const reserved = sum('reserved'), available = sum('fulfilled')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (lines.some(l => !l.item) || new Set(lines.map(l => l.item)).size !== lines.length)
      return setError(tr('Choose an item from inventory.'))
    if (!ready || !priced || unpaidChoice) return setError(tr('Check quantity, amounts and payment.'))
    const form = new FormData(e.currentTarget)
    const rows = previews.map((preview, k) => {
      const p = preview!.sale!
      return {
        ...p,
        ...(p.order ? { order: { ...p.order, paidDate: lines[k].payment === 'paid' ? p.date : null } } : {}),
        channel: String(form.get('channel') || '').trim(),
        notes: String(form.get('notes') || ''),
      }
    })
    void commit({
      ...data,
      sales: sale ? data.sales.map(v => v.id === sale.id ? rows[0] : v) : [...data.sales, ...rows],
      ...(!sale ? { entriesSinceBackup: nextEntriesSinceBackup(data) } : {}),
    }, sale ? tr('Sale updated') : copy ? tr('Sale duplicated') : tr('Sale recorded'))
  }
  function renderLine(line: Line, index: number) {
    const { key, item, qty, price, each, locked, batch, payment } = line
    const priceId = index ? 'sale-price-' + key : 'sale-price'
    const choices = r.items.filter(i => !lines.some(l => l !== line && l.item === i.id))
    const i = choices.find(i => i.id === item)
    const preview = previews[index]
    const p = preview?.sale, entry = preview?.row, plan = preview?.plan
    const available = plan?.available ?? 0, reserved = entry?.reserved ?? 0
    const past = new Map<string,Sale>()
    for (let k = data.sales.length - 1; i && k >= 0 && past.size < 4; k--) {
      const v = data.sales[k]
      if (v.itemId === item && v.id !== key) past.set(v.qty + '-' + v.total, v)
    }
    function update(patch: Partial<Line>) {
      setError('')
      setLines(old => old.map(v => v.key === key ? { ...v, ...patch } : v))
    }
    const setPayment = (payment: string) => update({ payment })
    function shrink(units: number) {
      update({ qty: String(units), price: each && locked === undefined ? price : '', locked: undefined, payment: '' })
    }
    function switchMode(next: boolean) {
      if (next === each) return
      if (!price) return update({ each: next })
      const n = amount(price)
      if (n === null || !validQty(qty)) return setError(tr('Check price and quantity first.'))
      if (next) return update({ each: true, ...saleUnitPrice(n, +qty) })
      const full = locked ?? amount(price, +qty)
      if (full === null) return setError(tr('Amount too large.'))
      update({ each: false, price: decimal(full), locked: undefined })
    }
    return <div key={key} className="saleLine formGrid full">
        {multiple && <div className="full flex items-center justify-between">
          <b>{tr('Item')} {index + 1}</b>
          <button type="button" className="link" onClick={() => {
            const remaining = lines.filter(l => l !== line)
            if (remaining.length === 1 && combined && bundle) {
              combine(false)
              setLines([{ ...remaining[0], price: bundle, each: false, locked: undefined }])
            } else {
              if (remaining.length === 1) combine(false)
              setLines(remaining)
            }
            setError('')
          }}>{tr('Remove')}</button>
        </div>}
        <ItemPicker currency={data.currency} items={choices} selected={i} pick={id => { if (id !== item) update({ item: id, batch: '', payment: '' }) }} />
        {i && (
          <p className="full hint">
            {i.left}{tr(" available · ")}{i.onTheWay}{tr(" incoming")}
            {!!i.reserved && " · " + (i.reserved) + tr(" reserved")}{tr(" · Avg cost")}{' '}
            <span className="num">{fmt(i.unit)}</span>
            {i.sold ? (
              <>
                {' '}
                {tr("· Past prices ")}<span className="num">{fmt(i.min)}</span> –{' '}
                <span className="num">{fmt(i.max)}</span>{tr(" each")}
              </>
            ) : (
              ''
            )}
          </p>
        )}
        {i && !r.legacy && (i.batches.length > 1 || batch) && (
          <label className="full batchPicker">
            {tr('Sell from')}
            <select id={index ? "sale-batch-" + key : "sale-batch"} value={batch} onChange={e => {
              update({ batch: e.target.value, payment: '' })
            }}>
              <option value="">{tr('Auto')} · {tr('Moving average')}</option>
              {i.batches.map(b => {
                const left = (plan?.batches ?? r.batchAvailable).get(b.id) ?? 0
                return <option key={b.id} value={b.id} disabled={!left}>
                  {b.date} · {fmt(allocate(batchCost(b), 1, b.qty))} {tr('each')} · {left} {tr('available')} · #{b.id.slice(0,8)}{b.notes && ' · ' + b.notes.slice(0,35)}
                </option>
              })}
            </select>
            <small>{tr('Automatic sales use the oldest available units first. Selecting a batch separates its cost from the moving average.')}</small>
          </label>
        )}
        {!combined && !!past.size && (
          <div className="full deals">
            {[...past.values()].map((v) => (
              <button
                type="button"
                key={v.id}
                onClick={() => {
                  update({ qty: String(v.qty), price: decimal(v.total), locked: undefined, each: false, payment: '' })
                }}
              >
                {v.qty === 1 ? fmt(v.total) + tr(' each') : v.qty + tr(' for ') + fmt(v.total)}
              </button>
            ))}
          </div>
        )}
        <label>
          {tr("Qty sold")}
          <input
            {...qtyProps}
            name="qty"
            onFocus={(e) => e.target.select()}
            value={qty}
            onChange={(e) => {
              update({ qty: e.target.value, locked: undefined, payment: '' })
            }}
          />
        </label>
        {combined ? <label>{tr("Total")}<input readOnly value={amounts ? fmt(amounts.rows[index].total) : "—"} /></label> : <div className="priceGroup">
          <div className="priceHead">
            <label htmlFor={priceId}>{tr("Sold for (")}{each ? tr('per unit') : tr('total')} {sym})</label>
            <div className="toggle compact" role="group" aria-label={tr("Price mode")}>
              {['Total', 'Per unit'].map((t, k) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={each === !!k}
                  className={each === !!k ? 'active' : ''}
                  onClick={() => switchMode(!!k)}
                >
                  {tr(t)}
                </button>
              ))}
            </div>
          </div>
          <input
            id={priceId}
            data-initial={i ? 'price' : undefined}
            required
            {...moneyInput}
            value={price}
            onChange={(e) => {
              update({ price: e.target.value, locked: undefined })
            }}
          />
        </div>}
        {!combined && locked !== undefined && (
          <p className="full hint">
            {tr("Rounded unit price. Keeping the exact ")}<span className="num">{fmt(locked)}</span>{tr(" total until you change price or quantity.")}
          </p>
        )}
        {i && plan && (reserved > 0 || !!preview?.error) && (
          <section className="full reviewBlock" aria-live="polite">
            <b>{available}{tr(" available · ")}{plan.incoming ?? 0}{tr(" incoming · ")}{qty}{tr(" requested")}</b>
            {preview?.error && <p className="negative">{translatedMessage(preview.error)}</p>}
            {reserved > 0 && <>
              <p>{entry?.fulfilled}{tr(" to fulfill now · ")}{reserved}{tr(" waiting for delivery")}</p>
              {plan.holds?.map(h => {
                const b = i.batches.find(v => v.id === h.batchId)!
                return <p key={b.id}>{h.qty}{tr(" reserved · Batch ")}{b.id.slice(0, 8)} · {b.date}
                  {' '}<bdi>{b.trackingNote}</bdi></p>
              })}
              <label>{tr("Payment")}
                <select required value={payment} onChange={e => setPayment(e.target.value)}>
                  <option value="">{tr("Choose payment status")}</option>
                  <option value="paid">{tr("Paid in full")}</option>
                  <option value="unpaid">{tr("Unpaid")}</option>
                </select>
              </label>
              {payment && p && <p>{tr("Collected ")}{fmt(payment === 'paid' ? p.total : 0)}{tr(" · Due ")}{fmt(payment === 'paid' ? 0 : p.total)}
                {' · '}{tr("Advance ")}{fmt(payment === 'paid' ? entry!.advance : 0)}{tr(" · Fees at payment ")}{fmt(p.fees)}</p>}
            </>}
            <div className="flex flex-wrap gap-2 mt-2">
              {available > 0 && available < +qty && <button type="button" onClick={() => shrink(available)}>{tr("Sell ")}{available}{tr(" now")}</button>}
              {!!plan.missing && !!plan.incoming && <button type="button" onClick={() => shrink(available + plan.incoming!)}>
                {tr("Use ")}{available + plan.incoming}{tr(" purchased")}</button>}
              <button type="button" onClick={e => e.currentTarget.closest('.saleLine')?.querySelector<HTMLInputElement>('[name=qty]')?.focus()}>{tr("Correct quantity")}</button>
            </div>
          </section>
        )}

        {multiple && p && entry && (combined ? bundle : price) && <small className="full hint num">
          {tr('Total ')}{fmt(p.total)} · {tr('Fees ')}{fmt(p.fees)} · {tr('Profit ')}{fmt(entry.earned-entry.earnedFees-entry.cost)}
        </small>}
      </div>
  }
  if (r.legacy && !sale) return <p>{tr("Choose ")}<b>{tr("Review moving average")}</b>{tr(" above the page heading before recording new sales. Existing records remain available for correction.")}</p>
  return (
    <form onSubmit={submit} data-state={JSON.stringify([lines, combined, bundle])}>
      <div className="formGrid">
        {sale && saleGroup(sale.id) && <b className="full">{tr('Sale')} #{saleGroup(sale.id)!.slice(0,8)} · {tr('Item')} · {r.items.find(i => i.id === sale.itemId)?.name}</b>}
        {lines.map(renderLine)}
        {!sale && lines.length < r.items.length && <button className="full" type="button"
          disabled={lines.some(l => !l.item)} onClick={() => setLines([...lines, newLine()])}>
          + {tr('Add item')}
        </button>}
        {multiple && <div className="full toggle">
          <button type="button" aria-pressed={!combined} className={!combined ? 'active' : ''} onClick={() => combine(false)}>{tr('By item')}</button>
          <button type="button" aria-pressed={combined} className={combined ? 'active' : ''} onClick={() => {
            if (!combined && !bundle && amounts && priced) setBundle(decimal(amounts.total))
            combine(true)
          }}>{tr('Sale total')}</button>
        </div>}
        {combined && <label className="full">{tr('Sale total')} ({sym})
          <input id="sale-total" {...moneyInput} required value={bundle} onChange={e => setBundle(e.target.value)} />
          <small>{tr('Split by quantity')}</small>
        </label>}
        <label className="fees">
          {tr("Sale fees (")}{sym})
          <input {...moneyInput} value={fees} onChange={(e) => setFees(e.target.value)} />
        </label>
        <DateField label={tr("Sale date")} initial={saleDate} change={setDate} />
        <label className="full">
          {tr("Payment / Channel")}
          <input
            name="channel"
            list="channels"
            dir="auto"
            defaultValue={initial?.channel}
            placeholder={tr("Cash, Card, eBay, PayPal…")}
            maxLength={120}
          />
        </label>
        <datalist id="channels">
          {channelSuggestions.map((c) => (
            <option dir="auto" key={c}>
              {c}
            </option>
          ))}
        </datalist>
        <Notes initial={initial?.notes} />
      </div>
      <div className="preview flex-wrap" aria-live="polite">
        <span>{tr('Profit')} <strong className={'num ' + (profit < 0 ? 'negative' : 'positive')}>
          {ready && priced ? fmt(profit) : '—'}
        </strong></span>
        <span>{tr('Margin ')}{ready && priced ? percent(earned ? profit / earned : null) : '—'}</span>
        {ready && amounts && <small className="w-full">
          {priced && <>{tr('Total ')}<span className="num">{fmt(amounts.total)}</span> · </>}
          {!!reserved && <>{tr('Earned ')}{fmt(earned)}{tr(' · Fees ')}{fmt(paidFees)} · </>}
          {tr('COGS ')}<span className="num">{fmt(cost)}</span>{tr(' · Break-even')} {fmt(cost + paidFees)}
          {previews.map((v,k) => v?.left !== undefined && v.left < 0 && <b key={k} className="negative">{tr(' · Needs review (')}{v.left}{tr(' left)')}</b>)}
        </small>}
      </div>
      <Submit disabled={invalid || unpaidChoice}
        label={invalid ? tr('Correct quantity or date') : reserved ? available ? tr('Sell ') + available + tr(' and reserve ') + reserved : tr('Record preorder')
          : sale ? tr('Save changes') : tr('Record sale')} close={close} error={error} />
    </form>
  )
}
