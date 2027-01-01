import { allocate, safe } from './cost'

// Older readers require a strict sale schema and accept keys up to 80 characters.
// A shared UUID plus a unique line UUID keeps every record independently addressable.
export function saleLineId(group: string, line: string) {
  return 'multi-' + group + '-' + line
}

export function saleGroup(id: string) {
  return /^multi-([a-f0-9-]{36})-[a-f0-9-]{36}$/.exec(id)?.[1]
}

// Round cumulative shares so the line amounts always add back to the exact total.
export function splitAmount(total: number, weights: number[]) {
  const sum = weights.reduce((a,b) => safe(a + b), 0)
  let units = 0, previous = 0
  return weights.map(weight => {
    units += weight
    const through = allocate(total, units, sum)
    const share = through - previous
    previous = through
    return share
  })
}

export function saleAmounts(lines: { qty: number; price: number }[], fees: number, combined?: number) {
  const quantities = lines.map(line => line.qty)
  const prices = combined === undefined ? lines.map(line => line.price) : splitAmount(combined, quantities)
  const total = prices.reduce((a,b) => safe(a + b), 0)
  const shares = splitAmount(fees, total ? prices : quantities)
  return { total, rows: prices.map((price,index) => ({ total: price, fees: shares[index] })) }
}

export function saleCount(rows: { id: string }[]) {
  return new Set(rows.map(s => saleGroup(s.id) ?? s.id)).size
}
