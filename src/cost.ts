import type { Batch } from './model'

export function safe(n: number) {
  if (!Number.isSafeInteger(n)) throw Error('Amount or quantity exceeds the supported range.')
  return n
}

// Round the cumulative cost at each sale, so the final unit absorbs any remainder.
export function allocate(cost: number, units: number, bought: number) {
  return safe(Number((BigInt(cost) * BigInt(units) + BigInt(Math.floor(bought / 2))) / BigInt(bought)))
}

// Keep existing records in cents. Optional digits store tenths of a cent.
export function roundedCents(mills: bigint) {
  return safe(Number((mills + 5n) / 10n))
}

export function batchCost(b: Pick<Batch, 'cost' | 'costDigit' | 'extra' | 'extraDigit' | 'qty'>) {
  const cents = safe(b.cost * b.qty + b.extra)
  const remainder = (b.costDigit ?? 0) * b.qty + (b.extraDigit ?? 0)
  return safe(cents + roundedCents(BigInt(remainder)))
}
