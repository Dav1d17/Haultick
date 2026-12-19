import type { Batch } from './model'

export function safe(n: number) {
  if (!Number.isSafeInteger(n)) throw Error('Amount or quantity exceeds the supported range.')
  return n
}

// Round the cumulative cost at each sale, so the final unit absorbs any remainder.
export function allocate(cost: number, units: number, bought: number) {
  return safe(Number((BigInt(cost) * BigInt(units) + BigInt(Math.floor(bought / 2))) / BigInt(bought)))
}

export const batchCost = (b: Batch) => safe(b.cost * b.qty + b.extra)
