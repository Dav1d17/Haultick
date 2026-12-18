import { z } from 'zod'
import type { AppInfo } from './api'
z.config({ jitless: true })

export const SCHEMA_VERSION = 3 as const
export type DeliveryStatus = 'in_stock' | 'on_the_way'

// Exact Top 30 global currencies (BIS April 2025 FX turnover ranking; ILS is #25).
export const CURRENCY_CODES = [
  'USD',
  'EUR',
  'JPY',
  'GBP',
  'CNY',
  'CHF',
  'AUD',
  'CAD',
  'HKD',
  'SGD',
  'INR',
  'KRW',
  'SEK',
  'MXN',
  'NZD',
  'NOK',
  'TWD',
  'BRL',
  'ZAR',
  'PLN',
  'DKK',
  'IDR',
  'TRY',
  'THB',
  'ILS',
  'HUF',
  'CZK',
  'CLP',
  'PHP',
  'COP',
] as const

export type Currency = (typeof CURRENCY_CODES)[number]

export type CurrencyInfo = {
  code: Currency
  name: string
  symbol: string
}

export const CURRENCIES: readonly CurrencyInfo[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: 'CN¥' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr' },
  { code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp' },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿' },
  { code: 'ILS', name: 'Israeli New Shekel', symbol: '₪' },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft' },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč' },
  { code: 'CLP', name: 'Chilean Peso', symbol: 'CLP$' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱' },
  { code: 'COP', name: 'Colombian Peso', symbol: 'COP$' },
] as const

export const CURRENCY_MAP: Record<Currency, CurrencyInfo> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c]),
) as Record<Currency, CurrencyInfo>

export const CURRENCY_SYMBOL: Record<Currency, string> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c.symbol]),
) as Record<Currency, string>

export function formatCurrencyOption(c: CurrencyInfo) {
  return `${c.code} — ${c.name} (${c.symbol})`
}

export function searchCurrencies(query: string): readonly CurrencyInfo[] {
  const q = query.trim().toLowerCase()
  if (!q) return CURRENCIES
  return CURRENCIES.filter(
    (c) =>
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.symbol.toLowerCase().includes(q),
  )
}

const clean = z.string().trim().min(1).max(120)
const key = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)
const qty = z.int().min(1).max(99999999)
const cash = z.int().nonnegative()
const fields = { id: key, qty, date: z.iso.date(), notes: z.string().max(5000) }

const legacyPurchase = z.strictObject({ ...fields, cost: cash, extra: cash })
const legacyProduct = z.strictObject({
  id: key,
  name: clean,
  category: z.string().trim().max(120),
  low: z.int().min(0).max(99999999),
  batches: z.array(legacyPurchase).min(1),
})

const purchase = z.strictObject({
  ...fields,
  cost: cash,
  extra: cash,
  deliveryStatus: z.enum(['in_stock', 'on_the_way']),
  expectedDate: z.iso.date().optional(),
  deliveredDate: z.iso.date().optional(),
  trackingNote: z.string().trim().max(200).optional(),
})
const product = z.strictObject({
  id: key,
  name: clean,
  category: z.string().trim().max(120),
  low: z.int().min(0).max(99999999),
  batches: z.array(purchase).min(1),
})
const transaction = z.strictObject({
  ...fields,
  itemId: key,
  total: cash,
  fees: cash,
  channel: z.string().max(120),
})
const legacyCommon = {
  items: z.array(legacyProduct),
  sales: z.array(transaction),
  categories: z.array(clean),
  low: z.int().min(0).max(99999999),
}
const common = {
  items: z.array(product),
  sales: z.array(transaction),
  categories: z.array(clean),
  low: z.int().min(0).max(99999999),
}
const legacyV1 = z.strictObject({ ...legacyCommon, version: z.literal(1), dark: z.boolean() })
const legacyV2 = z.strictObject({
  ...legacyCommon,
  schemaVersion: z.literal(2),
  theme: z.enum(['light', 'dark', 'system']),
  split: z.number().min(0.25).max(0.75),
})
const schema = z.strictObject({
  ...common,
  schemaVersion: z.literal(SCHEMA_VERSION),
  theme: z.enum(['light', 'dark', 'system']),
  split: z.number().min(0.25).max(0.75),
  currency: z.enum(CURRENCY_CODES),
  lastBackupAt: z.int().nonnegative().optional(),
  entriesSinceBackup: z.int().nonnegative().optional(),
  autoCheckUpdates: z.boolean().optional(),
})

export class UnsupportedVersion extends Error {}

export function detectSchemaVersion(input: unknown): number | undefined {
  if (!input || typeof input !== 'object') return undefined
  if ('schemaVersion' in input && typeof input.schemaVersion === 'number') return input.schemaVersion
  if ('version' in input && typeof input.version === 'number') return input.version
  return undefined
}

function defaultBatchStatus(items: z.infer<typeof legacyProduct>[]) {
  return items.map((item) => ({
    ...item,
    batches: item.batches.map((b) => ({
      ...b,
      deliveryStatus: 'in_stock' as const,
    })),
  }))
}

function migrate(input: unknown) {
  if (input && typeof input === 'object') {
    const v =
      'schemaVersion' in input ? input.schemaVersion : 'version' in input ? input.version : undefined
    if (
      ('version' in input && input.version !== 1) ||
      (v !== undefined && v !== 1 && v !== 2 && v !== SCHEMA_VERSION)
    )
      throw new UnsupportedVersion(
        'Unsupported data version. Update Haultick before changing this profile.',
      )
    if (v === 1) {
      const { schemaVersion: _sv, ...rest } = input as Record<string, unknown>
      const { version: _v, dark, items, ...data } = legacyV1.parse({ version: 1, ...rest })
      return schema.parse({
        ...data,
        items: defaultBatchStatus(items),
        schemaVersion: SCHEMA_VERSION,
        theme: dark ? 'dark' : 'light',
        split: 0.5,
        currency: 'ILS',
      })
    }
    if (v === 2) {
      const { items, ...data } = legacyV2.parse(input)
      return schema.parse({
        ...data,
        items: defaultBatchStatus(items),
        schemaVersion: SCHEMA_VERSION,
        currency: 'ILS',
      })
    }
  }
  return schema.parse(input)
}

export type Data = z.infer<typeof schema>
export type Item = z.infer<typeof product>
export type Sale = z.infer<typeof transaction>
export type Batch = z.infer<typeof purchase>

export const blank = (): Data => ({
  schemaVersion: SCHEMA_VERSION,
  items: [],
  sales: [],
  categories: ['Electronics', 'Clothing', 'Accessories', 'Home', 'Collectibles'],
  low: 2,
  theme: 'system',
  split: 0.5,
  currency: 'USD',
})

export const id = () => crypto.randomUUID()
export const norm = (s: string) => s.trim().toLowerCase()
export const today = (now = new Date()) =>
  [
    String(now.getFullYear()).padStart(4, '0'),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')

export function parseMoney(s: string) {
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s.trim())
  if (!match || (!match[1] && !match[2]))
    throw Error('Use a positive amount or zero, with up to two decimal places.')
  return safe(Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')))
}

export function decimal(n: number) {
  const abs = Math.abs(n)
  return (n < 0 ? '-' : '') + Math.trunc(abs / 100) + '.' + String(abs % 100).padStart(2, '0')
}

const ratios = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const currencyFormatters = new Map<Currency, Intl.NumberFormat>()
const compactFormatters = new Map<Currency, Intl.NumberFormat>()

function getFormatter(currency: Currency) {
  let f = currencyFormatters.get(currency)
  if (!f) {
    // Fixed 2 fraction digits for ALL 30 currencies (including JPY, KRW, CLP, HUF, IDR)
    // so stored x100 minor-unit integers match UI & inputs 1:1 with zero 100x scaling drift.
    f = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'symbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    currencyFormatters.set(currency, f)
  }
  return f
}

function getCompactFormatter(currency: Currency) {
  let f = compactFormatters.get(currency)
  if (!f) {
    f = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'symbol',
      notation: 'compact',
      maximumFractionDigits: 2,
    })
    compactFormatters.set(currency, f)
  }
  return f
}

export function currencySymbol(currency: Currency = 'USD') {
  return CURRENCY_SYMBOL[currency] ?? '$'
}

export function money(n: number, currency: Currency = 'USD') {
  const formatted = getFormatter(currency).format(Math.abs(n) / 100)
  return (n < 0 ? '−' : '') + formatted
}

export function moneyCompact(n: number, currency: Currency = 'USD') {
  const formatted = getCompactFormatter(currency).format(Math.abs(n) / 100)
  return (n < 0 ? '−' : '') + formatted
}

export const margin = (profit: number, total: number) => (total ? profit / total : null)
export const percent = (value: number | null) =>
  value === null ? '—' : ratios.format(value * 100) + '%'

export function safe(n: number) {
  if (!Number.isSafeInteger(n)) throw Error('Amount or quantity exceeds the supported range.')
  return n
}

// Round the cumulative cost at each sale, so the final unit absorbs any remainder.
export function allocate(cost: number, units: number, bought: number) {
  return safe(Number((BigInt(cost) * BigInt(units) + BigInt(Math.floor(bought / 2))) / BigInt(bought)))
}

export const batchCost = (b: Batch) => safe(b.cost * b.qty + b.extra)
export const other = 'Uncategorized / Custom'

export type ItemStatus = 'Check Qty' | 'On the Way' | 'Sold Out' | 'Low Stock' | 'In Stock'

const totals = () => ({
  spent: 0,
  deliveredSpent: 0,
  inTransitValue: 0,
  revenue: 0,
  profit: 0,
  fees: 0,
  cogs: 0,
  sold: 0,
  bought: 0,
  onTheWay: 0,
  totalBought: 0,
})
type Totals = ReturnType<typeof totals>

function bucket(map: Map<string, Totals>, k: string) {
  if (!map.has(k)) map.set(k, totals())
  return map.get(k)!
}

export function calculate(data: Data) {
  const groups = new Map<string, Totals>(),
    months = new Map<string, Totals>()
  const all = totals()
  const presets = new Map(data.categories.map((c) => [norm(c), c]))
  let inTransitBatches = 0

  const items = data.items.map((item) => {
    const groupName = presets.get(norm(item.category)) ?? other
    const group = bucket(groups, groupName)
    let bought = 0,
      onTheWay = 0,
      spent = 0,
      deliveredSpent = 0,
      inTransitValue = 0,
      incomingBatches = 0

    for (const b of item.batches) {
      const amount = batchCost(b)
      spent = safe(spent + amount)
      const isTransit = b.deliveryStatus === 'on_the_way'
      if (isTransit) {
        onTheWay = safe(onTheWay + b.qty)
        inTransitValue = safe(inTransitValue + amount)
        incomingBatches++
        inTransitBatches++
      } else {
        bought = safe(bought + b.qty)
        deliveredSpent = safe(deliveredSpent + amount)
      }
      for (const t of [all, group, bucket(months, b.date.slice(0, 7))]) {
        t.spent = safe(t.spent + amount)
        t.totalBought = safe(t.totalBought + b.qty)
        if (isTransit) {
          t.onTheWay = safe(t.onTheWay + b.qty)
          t.inTransitValue = safe(t.inTransitValue + amount)
        } else {
          t.bought = safe(t.bought + b.qty)
          t.deliveredSpent = safe(t.deliveredSpent + amount)
        }
      }
    }
    const totalBought = safe(bought + onTheWay)
    const unit =
      bought > 0
        ? allocate(deliveredSpent, 1, bought)
        : totalBought > 0
          ? allocate(spent, 1, totalBought)
          : 0

    return {
      ...item,
      groupName,
      ...totals(),
      bought,
      onTheWay,
      totalBought,
      spent,
      deliveredSpent,
      inTransitValue,
      incomingBatches,
      unit,
      min: 0,
      max: 0,
      avg: 0,
      left: bought,
      stock: deliveredSpent,
      status: 'In Stock' as ItemStatus,
      group,
    }
  })

  const byId = new Map(items.map((i) => [i.id, i]))
  const sales = data.sales.map((s) => {
    const i = byId.get(s.itemId)
    if (!i) throw Error('Sale has no matching item.')
    const costBase = i.bought > 0 ? i.deliveredSpent : i.spent
    const qtyBase = i.bought > 0 ? i.bought : i.totalBought
    const cogs = allocate(costBase, safe(i.sold + s.qty), qtyBase) - i.cogs
    const profit = safe(s.total - s.fees - cogs)
    const unit = allocate(s.total, 1, s.qty)
    i.min = i.sold ? Math.min(i.min, unit) : unit
    i.max = Math.max(i.max, unit)
    for (const t of [all, i.group, i, bucket(months, s.date.slice(0, 7))]) {
      t.revenue = safe(t.revenue + s.total)
      t.fees = safe(t.fees + s.fees)
      t.sold = safe(t.sold + s.qty)
      t.cogs = safe(t.cogs + cogs)
      t.profit = safe(t.profit + profit)
    }
    safe(all.fees + all.cogs)
    return { ...s, name: i.name, unit, cogs, profit, margin: margin(profit, s.total) }
  })

  let stock = 0
  let inTransitValueTotal = 0
  for (const i of items) {
    i.left = safe(i.bought - i.sold)
    i.stock = i.bought > 0 ? Math.max(0, i.deliveredSpent - i.cogs) : 0
    // Prevent double-counting in-transit cost if units are pre-sold before delivery.
    if (i.bought === 0 && i.onTheWay > 0 && i.sold > 0) {
      i.inTransitValue = Math.max(0, i.inTransitValue - i.cogs)
    }
    stock = safe(stock + i.stock)
    inTransitValueTotal = safe(inTransitValueTotal + i.inTransitValue)
    i.avg = i.sold ? allocate(i.revenue, 1, i.sold) : 0
    i.status =
      i.left < 0
        ? 'Check Qty'
        : i.bought === 0 && i.onTheWay > 0 && i.sold === 0
          ? 'On the Way'
          : i.left === 0
            ? 'Sold Out'
            : i.left <= i.low
              ? 'Low Stock'
              : 'In Stock'
  }
  all.inTransitValue = inTransitValueTotal
  bucket(groups, other)
  const alerts = items
    .filter((i) => i.status !== 'In Stock' && i.status !== 'On the Way')
    .sort((a, b) => a.left - b.left)
  const inTransitItems = items.filter((i) => i.onTheWay > 0)

  return {
    ...all,
    currency: data.currency,
    groups,
    months,
    items,
    sales,
    stock,
    alerts,
    inTransitItems,
    inTransitBatches,
    left: safe(all.bought - all.sold),
    net: safe(all.revenue - all.fees - all.spent),
    margin: margin(all.profit, all.revenue),
  }
}

export type Report = ReturnType<typeof calculate>
export type Row = Report['items'][number]

export function validate(input: unknown) {
  const d = migrate(input)
  for (const keys of [
    d.categories.map(norm),
    d.items.map((i) => norm(i.name)),
    [...d.items, ...d.sales, ...d.items.flatMap((i) => i.batches)].map((x) => x.id),
  ]) {
    if (keys.length !== new Set(keys).size) throw Error('Duplicate names or IDs.')
  }
  if (d.categories.some((c) => norm(c) === norm(other))) throw Error('This category is reserved.')
  calculate(d)
  return d
}

export function markBatchDelivered(
  data: Data,
  itemId: string,
  batchId: string,
  deliveredDate = today(),
): Data {
  return {
    ...data,
    items: data.items.map((item) =>
      item.id !== itemId
        ? item
        : {
            ...item,
            batches: item.batches.map((b) =>
              b.id !== batchId
                ? b
                : {
                    ...b,
                    deliveryStatus: 'in_stock' as const,
                    deliveredDate,
                  },
            ),
          },
    ),
  }
}

export function nextEntriesSinceBackup(data: Data) {
  const totalEntries = data.items.reduce((n, i) => n + i.batches.length, 0) + data.sales.length
  const base = data.entriesSinceBackup ?? (data.lastBackupAt ? 0 : totalEntries)
  return base + 1
}

export function needsBackupNudge(data: Data, now = Date.now()): {
  needed: boolean
  reason: 'age' | 'entries' | null
  daysSince: number | null
  entriesSince: number
} {
  const totalEntries = data.items.reduce((n, i) => n + i.batches.length, 0) + data.sales.length
  const entriesSince = data.entriesSinceBackup ?? (data.lastBackupAt ? 0 : totalEntries)
  if (!totalEntries) return { needed: false, reason: null, daysSince: null, entriesSince: 0 }
  const daysSince = data.lastBackupAt
    ? Math.floor(Math.max(0, now - data.lastBackupAt) / 86400000)
    : null
  if (daysSince !== null && daysSince > 30) {
    return { needed: true, reason: 'age', daysSince, entriesSince }
  }
  if (entriesSince >= 25) {
    return { needed: true, reason: 'entries', daysSince, entriesSince }
  }
  return { needed: false, reason: null, daysSince, entriesSince }
}

export function formatDebugInfo(data: Data, info: AppInfo) {
  let batches = 0,
    onTheWayBatches = 0
  for (const i of data.items) {
    for (const b of i.batches) {
      batches++
      if (b.deliveryStatus === 'on_the_way') onTheWayBatches++
    }
  }
  return [
    `Haultick v${info.version}${info.isPortable ? ' (Portable)' : ''}`,
    `OS: ${info.platform} ${info.osRelease} (${info.arch})`,
    `Electron: ${info.electron}`,
    `Schema: v${data.schemaVersion}`,
    `Items: ${data.items.length}`,
    `Batches: ${batches} (On the Way: ${onTheWayBatches})`,
    `Sales: ${data.sales.length}`,
    `Currency display: ${data.currency}`,
  ].join('\n')
}

export function estimate(r: Report) {
  let covered = 0,
    unpriced = 0,
    total = 0n
  for (const i of r.items) {
    if (i.left <= 0) continue
    if (!i.sold) {
      unpriced += i.left
      continue
    }
    covered += i.left
    total += (BigInt(i.revenue) * BigInt(i.left) + BigInt(Math.floor(i.sold / 2))) / BigInt(i.sold)
  }
  return {
    covered,
    unpriced,
    value: covered && total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : null,
  }
}

export function recovery(i: Row) {
  const net = i.revenue - i.fees
  const gap = BigInt(i.spent) - BigInt(net)
  if (gap <= 0n) return { paid: true as const, surplus: net - i.spent }
  if (net <= 0 || !i.sold) return { paid: false as const, units: null }
  const units = (gap * BigInt(i.sold) + BigInt(net) - 1n) / BigInt(net)
  return { paid: false as const, units, price: allocate(net, 1, i.sold) }
}

export function repeatSale(s: Sale, date = today()): Sale {
  return {
    id: id(),
    date,
    qty: s.qty,
    total: s.total,
    fees: s.fees,
    itemId: s.itemId,
    channel: s.channel,
    notes: s.notes,
  }
}

export function demo(d: Data): Data {
  const items: Item[] = [],
    sales: Sale[] = []
  const now = new Date()
  const nowStr = today(now)
  const currentMonth = now.getMonth() + 1 // 1..12
  const currentYear = now.getFullYear()
  const monthsAgo = (offset: number, day = 12) => {
    const dt = new Date(currentYear, currentMonth - 1 - offset, Math.min(day, 28))
    const s = today(dt)
    return s > nowStr ? nowStr : s
  }
  const purchaseDate = monthsAgo(Math.min(5, Math.max(0, currentMonth - 1)), 4)
  const future = new Date(now.getTime() + 7 * 86400000)
  const expectedSoon = today(future)
  const channels = ['Online', 'Cash', 'Card', 'Marketplace']
  const entries: [string, string, number, number, number, number][] = [
    ['Wireless earbuds', 'Electronics', 30, 68, 23, 135],
    ['Canvas tote', 'Accessories', 24, 16, 22, 44],
    ['Linen shirt', 'Clothing', 18, 49, 18, 92],
    ['Desk lamp', 'Home', 12, 71, 6, 128],
    ['Travel charger', 'Electronics', 25, 35, 14, 65],
    ['Leather wallet', 'Accessories', 15, 54, 14, 110],
    ['Vintage poster', 'Prints', 10, 13, 6, 32],
    ['Running cap', 'Clothing', 20, 20, 0, 38],
  ]
  entries.forEach(([name, category, qty, cost, sold, price], k) => {
    const itemId = id()
    const isPureTransit = k === 7
    const batches: Batch[] = [
      {
        id: id(),
        qty,
        cost: cost * 100,
        extra: 1500,
        notes: '',
        date: isPureTransit ? nowStr : purchaseDate,
        deliveryStatus: isPureTransit ? 'on_the_way' : 'in_stock',
        ...(isPureTransit
          ? { expectedDate: expectedSoon, trackingNote: 'DHL #88412' }
          : {}),
      },
    ]
    if (k === 0) {
      // Mixed example: Wireless earbuds has delivered stock + incoming restock shipment
      batches.push({
        id: id(),
        qty: 10,
        cost: 6400,
        extra: 900,
        notes: 'Seasonal restock',
        date: nowStr,
        deliveryStatus: 'on_the_way',
        expectedDate: expectedSoon,
        trackingNote: 'UPS #1Z994',
      })
    }
    items.push({
      id: itemId,
      name,
      category,
      low: d.low,
      batches,
    })
    const maxSpread = Math.max(1, Math.min(6, currentMonth))
    for (let j = 0; j < sold; ) {
      const n = Math.min(1 + ((k + j) % 3), sold - j)
      const monthOffset = (j * 2 + k) % maxSpread
      const dayOfMonth = 5 + ((j * 7 + k * 5) % 20)
      sales.push({
        id: id(),
        itemId,
        qty: n,
        total: n * (price - (j % 4) * 3) * 100,
        fees: j % 3 ? 0 : 500,
        date: monthsAgo(monthOffset, dayOfMonth),
        channel: channels[(j + k) % channels.length],
        notes: '',
      })
      j += n
    }
  })
  return { ...d, items, sales: sales.sort((a, b) => a.date.localeCompare(b.date)) }
}
