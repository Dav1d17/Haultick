import { allocate } from './cost'

// Each source represents a receipt (including a partial delivery) or a restocked return.
// Keep quantities in ranges so a large purchase does not allocate one object per unit.
type Source = { batch: string; qty: number; cost: number; used: number; index: number }
type Slice = { source: Source; qty: number }

export class BatchStock {
  private next = 0
  private free: Slice[] = []
  private held = new Map<string, Slice[]>()
  private sold = new Map<string, Slice[]>()
  private specificQty = 0
  private specificValue = 0

  // The first pass identifies units sold by batch. The costing pass keeps
  // those units out of the moving average from their receipt until their sale.
  constructor(private assigned: number[], private costing: boolean) {}

  receive(batch: string, qty: number, cost: number) {
    const source = { batch, qty, cost, used: 0, index: this.next++ }
    this.free.push({ source, qty })
    const specific = this.assigned[source.index] ?? 0
    this.specificQty += specific
    this.specificValue += allocate(cost, specific, qty)
  }

  pool(stock: {physical: number; value: number}) {
    return { units: stock.physical - this.specificQty, pool: stock.value - this.specificValue }
  }

  available() {
    const counts = new Map<string, number>()
    for (const {source, qty} of this.free)
      counts.set(source.batch, (counts.get(source.batch) ?? 0) + qty)
    return counts
  }

  private take(from: Slice[], qty: number, batch?: string) {
    const taken: Slice[] = []
    for (let i = 0; qty && i < from.length; i++) {
      const part = from[i]
      if (batch && part.source.batch !== batch) continue
      const units = Math.min(qty, part.qty)
      taken.push({ source: part.source, qty: units })
      qty -= units
      part.qty -= units
      if (!part.qty) from.splice(i--, 1)
    }
    if (qty) throw Error('Not enough available units in this batch on the sale date.')
    return taken
  }

  hold(order: string, qty: number) {
    // Reserve from the latest receipt, never previously free stock.
    const part = this.free[this.free.length - 1]
    const reserved = this.held.get(order) ?? []
    reserved.push({ source: part.source, qty })
    part.qty -= qty
    if (!part.qty) this.free.pop()
    this.held.set(order, reserved)
  }

  cancel(order: string) {
    for (const slice of this.held.get(order) ?? []) this.free.push(slice)
    this.held.delete(order)
  }

  sell(id: string, qty: number, batch?: string, shipment = false) {
    const parts = this.take(shipment ? this.held.get(id) ?? [] : this.free, qty, batch)
    const history = this.sold.get(id) ?? []
    let cost = 0
    for (const part of parts) {
      history.push(part)
      if (!batch) continue
      const { source: s, qty: n } = part
      if (!this.costing) this.assigned[s.index] = (this.assigned[s.index] ?? 0) + n
      else {
        const amount = allocate(s.cost, s.used + n, s.qty) - allocate(s.cost, s.used, s.qty)
        cost += amount
        s.used += n
        this.specificQty -= n
        this.specificValue -= amount
      }
    }
    this.sold.set(id, history)
    return batch && this.costing ? cost : undefined
  }

  adjust(id: string, qty: number, cost: number, sellable: boolean) {
    let units = 0
    for (const part of this.take(this.sold.get(id) ?? [], qty)) {
      if (sellable) {
        const amount = allocate(cost, units + part.qty, qty) - allocate(cost, units, qty)
        this.receive(part.source.batch, part.qty, amount)
        units += part.qty
      }
    }
  }
}
