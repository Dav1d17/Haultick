import { BatchStock } from './batchStock'
import { allocate, batchCost, safe } from './cost'
import type { Batch, Data, Sale } from './model'

type Hold = { batchId: string; qty: number }
export type Movement = { writeOff?: number; adjustment?: string; date: string; qty: number; cogs: number; revenue: number; fees: number }
export type Entry = {
  returned: number
  writeOff: number
  movements: Movement[]
  fulfilled: number
  earned: number
  earnedFees: number
  cost: number
  ready: number
  reserved: number
  advance: number
  due: number
  collected: number
  paidFees: number
  refund: number
  cancelled: number
}
type Plan = {
  id?: string
  batches?: Map<string, number>
  migrate?: boolean
  available?: number
  incoming?: number
  missing?: number
  holds?: Hold[]
}

export function nextSequence(d: Data) {
  let max = 0
  for (const i of d.items) for (const b of i.batches) {
    max = Math.max(max, b.sequence ?? 0)
    for (const p of b.partial ?? []) max = Math.max(max, p.sequence ?? 0)
  }
  for (const s of d.sales) {
    for (const a of s.returns ?? []) max = Math.max(max, a.sequence)
    max = Math.max(max, s.sequence ?? 0, s.order?.cancel?.sequence ?? 0)
    for (const p of s.order?.shipments ?? []) max = Math.max(max, p.sequence ?? 0)
  }
  return safe(max + 1)
}

export function outstanding(b: Batch) {
  return b.deliveryStatus === 'in_stock' ? 0 : b.qty - (b.partial ?? []).reduce((n, p) => safe(n + p.qty), 0)
}

// One chronological replay for drafts, persisted validation, reporting and migration.
// Planning is only used on copies. Ordinary validation never invents a reservation.
export function ledger(d: Data, plan?: Plan) {
  const assignments = new Map<string, number[]>()
  for (const s of d.sales) if (s.batchId) assignments.set(s.itemId, [])
  if (assignments.size) replay(d, plan, assignments, false)
  return replay(d, plan, assignments, true)
}

function replay(d: Data, plan: Plan | undefined, assignments: Map<string, number[]>, costing: boolean) {
  const entries = new Map<string, Entry>()
  const batchAvailable = new Map<string, number>()
  const balances = new Map<string, { physical: number; held: number; value: number }>()
  const waiting = new Map<string, number>()
  const byItem = new Map<string, Sale[]>()
  for (const s of d.sales) {
    if (!byItem.has(s.itemId)) byItem.set(s.itemId, [])
    byItem.get(s.itemId)!.push(s)
  }
  for (const item of d.items) {
    const trace = new BatchStock(assignments.get(item.id) ?? [], costing)
    const stock = { physical: 0, held: 0, value: 0 }
    balances.set(item.id, stock)
    let pool = 0, units = 0, used = 0
    const events: { date: string; seq: number; rank: number; id: string; run: () => void }[] = []
    const add = (date: string, seq: number | undefined, rank: number, id: string, run: () => void) =>
      events.push({ date, seq: seq ?? 0, rank, id, run })
    type Lot = { remaining: number; reserved: number; queue: { row: Entry; id: string; qty: number }[] }
    const lots = new Map<string, Lot>()
    for (const b of item.batches) {
      const lot: Lot = { remaining: b.qty, reserved: 0, queue: [] }
      lots.set(b.id, lot)
      let previous = b.date, received = 0
      const receipt = (date: string, qty: number, seq?: number) => {
        if (date < previous || qty <= 0 || received + qty > b.qty)
          throw Error('Check receipt dates and quantities against the purchase.')
        previous = date
        received += qty
        add(date, seq, 0, b.id, () => {
          const n = b.qty - lot.remaining
          const cost = allocate(batchCost(b), n + qty, b.qty) - allocate(batchCost(b), n, b.qty)
          lot.remaining -= qty
          stock.physical = safe(stock.physical + qty)
          stock.value = safe(stock.value + cost)
          // Start a new moving-average pool, carrying forward every unspent cent.
          trace.receive(b.id, qty, cost)
          ;({pool, units} = trace.pool(stock))
          used = 0
          let free = qty
          for (const hold of lot.queue) {
            if (!free) break
            const take = Math.min(free, hold.qty)
            hold.qty -= take
            free -= take
            lot.reserved -= take
            trace.hold(hold.id, take)
            hold.row.ready += take
            stock.held += take
          }
        })
      }
      for (const p of b.partial ?? []) receipt(p.date, p.qty, p.sequence)
      if (received >= b.qty) throw Error('Mark the final receipt delivered.')
      if (b.deliveryStatus === 'in_stock') receipt(b.deliveredDate ?? b.date, b.qty - received, b.sequence)
      else if (b.deliveredDate) throw Error('Incoming stock cannot have a final receipt date.')
    }
    const batches = [...item.batches].sort((a, b) =>
      (a.expectedDate ?? '9999').localeCompare(b.expectedDate ?? '9999') ||
      a.date.localeCompare(b.date) || a.id.localeCompare(b.id, 'en'))
    for (const s of byItem.get(item.id) ?? []) {
      const row: Entry = { returned: 0, writeOff: 0, movements: [], fulfilled: 0, earned: 0, earnedFees: 0, cost: 0,
        ready: 0, reserved: 0, advance: 0, due: 0, collected: 0, paidFees: 0, refund: 0, cancelled: 0 }
      entries.set(s.id, row)
      const fulfill = (date: string, qty: number, shipment = false) => {
        if (!qty) return
        if (qty > stock.physical - stock.held)
          throw Error(item.name + ' · ' + date + ' · Only ' + (stock.physical - stock.held) + ' available. Check purchases and receipt dates.')
        const direct = trace.sell(s.id, qty, s.batchId, shipment)
        const cogs = direct ?? (allocate(pool, used + qty, units) - allocate(pool, used, units))
        if (direct === undefined) used += qty
        stock.physical -= qty
        stock.value -= cogs
        row.fulfilled += qty
        const revenue = allocate(s.total, row.fulfilled, s.qty) - row.earned
        const fees = allocate(s.fees, row.fulfilled, s.qty) - row.earnedFees
        row.earned += revenue
        row.earnedFees += fees
        row.cost = safe(row.cost + cogs)
        row.movements.push({ date, qty, revenue, fees, cogs })
      }
      add(s.date, s.sequence, 1, s.id, () => {
        const available = stock.physical - stock.held
        if (plan?.id === s.id) plan.batches = trace.available()
        if (s.batchId && s.order) throw Error('Choose a received batch or use automatic costing for preorders.')
        if (s.batchId && plan?.id === s.id) {
          plan.available = plan.batches?.get(s.batchId) ?? 0
        }
        if (!s.batchId && plan && (plan.migrate || s.id === plan.id)) {
          const holds: Hold[] = []
          let missing = Math.max(0, s.qty - available), incoming = 0
          for (const b of batches) {
            if (b.date > s.date) continue
            const lot = lots.get(b.id)!
            const free = lot.remaining - lot.reserved
            incoming += free
            const qty = Math.min(free, missing)
            if (qty) holds.push({ qty, batchId: b.id })
            missing -= qty
          }
          Object.assign(plan, { available, incoming, missing, holds })
          if (missing) throw Error(item.name + ' · ' + s.date + ' · ' + missing + ' unmatched. Correct quantity or record the missing purchase.')
          if (holds.length) s.order = { holds, paidDate: s.date, shipments: [] }
        }
        const ids = new Set<string>()
        for (const h of s.order?.holds ?? []) {
          const lot = lots.get(h.batchId)
          if (!lot || ids.has(h.batchId) || h.qty > lot.remaining - lot.reserved ||
            batches.find(b => b.id === h.batchId)!.date > s.date)
            throw Error('Reservation exceeds the matching incoming purchase. Check the batch and dates.')
          ids.add(h.batchId)
          lot.reserved += h.qty
          lot.queue.push({ row, id: s.id, qty: h.qty })
          row.reserved += h.qty
        }
        if (row.reserved > s.qty) throw Error('Too many units reserved.')
        fulfill(s.date, s.qty - row.reserved)
      })
      let priorDate = s.date, priorSequence = 0
      for (const a of s.returns ?? []) {
        const paid = s.order ? s.order.paidDate : s.date
        if (!paid || a.date < paid || a.date < priorDate || a.sequence <= priorSequence)
          throw Error('Record payment first and keep adjustments in date order.')
        priorDate = a.date
        priorSequence = a.sequence
        add(a.date, a.sequence, 4, a.id, () => {
          if (row.reserved || row.fulfilled === 0)
            throw Error('Fulfill or cancel outstanding reservations before recording a return.')
          if (a.offset !== row.returned || a.qty > row.fulfilled - row.returned ||
              (a.qty === 0) !== (a.disposition === 'refund') ||
              !(a.qty || a.refund || a.credit) || a.refund > row.earned || a.credit > row.earnedFees)
            throw Error('Check remaining units, refundable amount and fee credit.')
          const cost = returnedCost(row.movements, a.offset, a.qty)
          const damage = a.disposition === 'damaged' ? cost : 0
          trace.adjust(s.id, a.qty, cost, a.disposition === 'sellable')
          if (a.disposition === 'sellable') {
            stock.physical = safe(stock.physical + a.qty)
            stock.value = safe(stock.value + cost)
            ;({pool, units} = trace.pool(stock))
            used = 0
          }
          row.returned += a.qty
          row.writeOff = safe(row.writeOff + damage)
          row.cost -= cost
          row.earned -= a.refund
          row.earnedFees -= a.credit
          row.refund += a.refund
          row.movements.push({ date:a.date, qty:-a.qty, revenue:-a.refund, fees:-a.credit,
            cogs:-cost, writeOff:damage, adjustment:a.id })
        })
      }
      const order = s.order
      if (!order) continue
      if (order.paidDate && order.paidDate < s.date) throw Error('Payment must follow the order.')
      let last = s.date
      for (const p of order.shipments) {
        if (p.date < last) throw Error('Check fulfillment dates.')
        last = p.date
        add(p.date, p.sequence, 2, s.id, () => {
          if (p.qty > row.ready) throw Error('Only received reservations can be fulfilled.')
          row.ready -= p.qty
          stock.held -= p.qty
          row.reserved -= p.qty
          fulfill(p.date, p.qty, true)
        })
      }
      const cancel = order.cancel
      if (order.settledAfterCancel && (!cancel || !order.paidDate || order.paidDate < cancel.date))
        throw Error('Check the payment date after cancellation.')
      if (cancel) {
        if (cancel.date < last) throw Error('Cancellation predates fulfillment.')
        if (!order.settledAfterCancel && order.paidDate && order.paidDate > cancel.date)
          throw Error('Cancellation cannot predate a recorded payment.')
        add(cancel.date, cancel.sequence, 3, s.id, () => {
          if (!row.reserved) throw Error('No reservation to cancel.')
          trace.cancel(s.id)
          row.cancelled = row.reserved
          row.reserved = 0
          stock.held -= row.ready
          row.ready = 0
          for (const h of order.holds) {
            const lot = lots.get(h.batchId)!
            for (const hold of lot.queue) if (hold.row === row) {
              lot.reserved -= hold.qty
              hold.qty = 0
            }
          }
        })
      }
    }
    events.sort((a,b) => a.date.localeCompare(b.date) || a.seq - b.seq || a.rank - b.rank ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    for (const e of events) e.run()
    for (const [id, qty] of trace.available()) batchAvailable.set(id, qty)
    for (const [id, lot] of lots) waiting.set(id, lot.reserved)
  }
  for (const s of d.sales) {
    const row = entries.get(s.id)
    if (!row) throw Error('Sale has no matching item.')
    const paid = !s.order || !!s.order.paidDate
    if (row.fulfilled + row.reserved + row.cancelled !== s.qty) throw Error('Invalid order balance.')
    const amount = row.cancelled || s.returns ? row.earned : s.total
    row.due = paid ? 0 : amount
    row.collected = paid ? amount : 0
    row.paidFees = paid ? (row.cancelled || s.returns ? row.earnedFees : s.fees) : 0
    row.advance = paid ? amount - row.earned : 0
    if (row.cancelled && s.order?.paidDate && !s.order.settledAfterCancel)
      row.refund = s.total - amount
  }
  return { entries, balances, waiting, batchAvailable }
}

// Offset counts fulfilled units in replay order. Never allocate against today's pool.
export function returnedCost(lines: Movement[], offset: number, qty: number) {
  let value = 0
  for (const line of lines) {
    if (!qty) break
    if (line.adjustment) continue
    if (offset >= line.qty) { offset -= line.qty; continue }
    const take = Math.min(qty, line.qty - offset)
    value = safe(value + (allocate(line.cogs, offset + take, line.qty) - allocate(line.cogs, offset, line.qty)))
    qty -= take
    offset = 0
  }
  if (qty) throw Error('Too many returned units.')
  return value
}

export function planSale(data: Data, draft: Sale) {
  const plan: Plan = { id: draft.id }
  const sale = { ...draft }
  const sales = data.sales.filter(s => s.itemId === sale.itemId && s.id !== sale.id)
  const items = data.items.filter(i => i.id === sale.itemId)
  try {
    const result = ledger({ ...data, items, sales: [...sales, sale] }, plan)
    const balance = result.balances.get(sale.itemId)!
    return { plan, sale, row: result.entries.get(sale.id)!, left: balance.physical - balance.held }
  } catch (e) {
    return { plan, error: (e as Error).message }
  }
}

export function conversion(data: Data): Data {
  if (data.schemaVersion >= 4 && !data.legacyCosting) return data
  const { legacyCosting, ...base } = data
  const next: Data = { ...base, schemaVersion: legacyCosting ? 6 : 4, sales: data.sales.map(s => ({ ...s })) }
  ledger(next, { migrate: true })
  return next
}
