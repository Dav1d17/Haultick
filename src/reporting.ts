import { batchCost, categoryKey, categoryLabel, margin, norm, safe, type Report, type Row } from './model'
import { outstanding } from './ledger'
import { trackingMatches } from './tracking'

export const periods = ['All time','Today','This month','This year'] as const
export type Period = typeof periods[number]

// Canonical local ISO dates share a prefix exactly until the next calendar boundary.
export function periodReport(full: Report, period: Period, date: string) {
  const prefix = date.slice(0, [0,10,7,4][periods.indexOf(period)])
  const includes = (day: string) => day.startsWith(prefix)
  const reset = { revenue:0, fees:0, profit:0, cogs:0, sold:0, returned:0, writeOff:0, spent:0 }
  const groups = new Map([...full.groups].map(([key,g]) => [key,{...g,...reset}]))
  const items = full.items.map(i => ({...i,...reset,group:groups.get(i.groupName)!}))
  const byId = new Map(items.map(i => [i.id,i]))
  const r = {...full,...reset,items,groups, ordered:0, period, prefix}
  for (const i of items) for (const b of i.batches) if (includes(b.date)) {
    const cost = batchCost(b)
    for (const t of [i,i.group,r]) t.spent = safe(t.spent + cost)
  }
  const movements = full.sales.flatMap(s => {
    if (includes(s.date)) r.ordered = safe(r.ordered + s.qty)
    const item = byId.get(s.itemId)!
    return s.movements.filter(m => includes(m.date)).map((m,index) => {
      const profit = safe(m.revenue - m.fees - m.cogs - (m.writeOff ?? 0))
      for (const t of [item,item.group,r]) {
        t.sold = safe(t.sold + m.qty)
        t.returned = safe(t.returned + Math.max(0,-m.qty))
        t.writeOff = safe(t.writeOff + (m.writeOff ?? 0))
        t.revenue = safe(t.revenue + m.revenue)
        t.fees = safe(t.fees + m.fees)
        t.cogs = safe(t.cogs + m.cogs)
        t.profit = safe(t.profit + profit)
      }
      return {...m,index,profit,name:s.name,sale:s.id,orderDate:s.date,category:item.groupName}
    })
  })
  return {...r, movements, margin:r.revenue > 0 ? margin(r.profit,r.revenue) : null}
}

function matchesProduct(item: Row, query: string) {
  return !query || norm(item.name + ' ' + categoryLabel(item.groupName)).includes(query) ||
    categoryKey(item.category).includes(categoryKey(query))
}

export function filterMovements(report: ReturnType<typeof periodReport>, sales: Report['sales'],
  query: string, showDate: (date: string) => string, matchesOrder: (sale: Report['sales'][number]) => boolean) {
  const allowed = new Map(sales.map(s => [s.id, !query || matchesOrder(s)]))
  return report.movements.filter(m => allowed.has(m.sale) &&
    (allowed.get(m.sale) || m.date.includes(query) || norm(showDate(m.date)).includes(query)))
}

export function matchesInventory(item: Row, query: string, incomingOnly: boolean) {
  return matchesProduct(item, query) || item.batches.some(b =>
    (!incomingOnly || outstanding(b) > 0) && trackingMatches(b.trackingNote, query))
}

export function shipments(items: Row[], date: string, query = '') {
  const q = norm(query)
  return items.flatMap(item => {
    const match = matchesProduct(item,q)
    return item.batches.filter(b => outstanding(b) && (match || trackingMatches(b.trackingNote,q)))
      .map(batch => {
        const due = batch.expectedDate
        const state = !due ? 'No date' : due < date ? 'Overdue' : due === date ? 'Due today' : 'Upcoming'
        return {item,batch,state,qty:outstanding(batch)}
      })
  }).sort(({batch:a},{batch:b}) => (a.expectedDate || '9999-99-99').localeCompare(b.expectedDate || '9999-99-99') ||
    a.date.localeCompare(b.date) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
