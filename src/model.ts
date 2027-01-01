import { saleCount } from './saleGroup'
import { locale, language } from './language'
import { z } from 'zod'
import type { AppInfo } from './api'
import { allocate, batchCost, roundedCents, safe } from './cost'
export { allocate, batchCost, safe } from './cost'
import { ledger, nextSequence, outstanding, type Entry } from './ledger'
z.config({ jitless: true })

export const SCHEMA_VERSION = 6 as const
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

const currencyNames = new Map<string, Intl.DisplayNames>()
export function currencyName(c: CurrencyInfo) {
  if (language === 'en') return c.name
  if (!currencyNames.has(language)) currencyNames.set(language, new Intl.DisplayNames([locale()], { type: 'currency' }))
  return currencyNames.get(language)!.of(c.code) ?? c.name
}

export function formatCurrencyOption(c: CurrencyInfo) {
  return `${c.code} — ${currencyName(c)} (${c.symbol})`
}

export function searchCurrencies(query: string): readonly CurrencyInfo[] {
  const q = query.trim().toLowerCase()
  if (!q) return CURRENCIES
  return CURRENCIES.filter(
    (c) =>
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) || currencyName(c).toLowerCase().includes(q) ||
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

const sequence = z.int().positive().optional()
const event = z.strictObject({ date: z.iso.date(), qty, sequence })
const purchase = z.strictObject({
  ...fields,
  cost: cash,
  costDigit: z.int().min(0).max(9).optional(),
  extra: cash,
  extraDigit: z.int().min(0).max(9).optional(),
  deliveryStatus: z.enum(['in_stock', 'on_the_way']),
  expectedDate: z.iso.date().optional(),
  deliveredDate: z.iso.date().optional(),
  sequence,
  partial: z.array(event).min(1).optional(),
  trackingNote: z.string().trim().max(200).optional(),
})
const product = z.strictObject({
  icon: z.union([
    z.string().max(16000).regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/),
    z.string().max(24).regex(/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]+$/u),
  ]).optional(),
  variant: clean.optional(),
  sku: clean.optional(),
  id: key,
  name: clean,
  category: z.string().trim().max(120),
  low: z.int().min(0).max(99999999),
  batches: z.array(purchase).min(1),
})
const transaction = z.strictObject({
  returns: z.array(z.strictObject({
    id: key, date: z.iso.date(), sequence: z.int().positive(), offset: cash,
    qty: cash, refund: cash, credit: cash, reason: z.string().max(500),
    disposition: z.enum(['sellable','damaged','refund']),
  })).min(1).optional(),
  ...fields,
  itemId: key,
  batchId: key.optional(),
  total: cash,
  fees: cash,
  channel: z.string().max(120),
  sequence,
  order: z.strictObject({
    holds: z.array(z.strictObject({ batchId: key, qty })).min(1),
    paidDate: z.iso.date().nullable(),
    settledAfterCancel: z.literal(true).optional(),
    shipments: z.array(event),
    cancel: z.strictObject({ date: z.iso.date(), sequence }).optional(),
  }).optional(),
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
  schemaVersion: z.union([z.literal(3), z.literal(4), z.literal(5), z.literal(SCHEMA_VERSION)]),
  legacyCosting: z.literal(true).optional(),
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
      (v !== undefined && v !== 1 && v !== 2 && v !== 3 && v !== 4 && v !== 5 && v !== SCHEMA_VERSION)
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
        schemaVersion: 3,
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
        schemaVersion: 3,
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
  schemaVersion: 4,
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

function parseMills(s: string) {
  const match = /^([0-9]*)(?:[.]([0-9]{0,3}))?$/.exec(s.trim())
  if (!match || (!match[1] && !match[2]))
    throw Error('Use a positive amount or zero, with up to three decimal places.')
  return BigInt(match[1] + (match[2] || '').padEnd(3, '0'))
}

export function parseMoney(s: string, quantity = 1) {
  return roundedCents(parseMills(s) * BigInt(quantity))
}

export function saleUnitPrice(total: number, quantity: number) {
  const mills = BigInt(total) * 10n
  const count = BigInt(quantity)
  const unit = (mills + count / 2n) / count
  return {
    price: decimal(Number(unit / 10n), Number(unit % 10n)),
    locked: unit * count === mills ? undefined : total,
  }
}

export function purchaseAmounts(cost: string, extra: string) {
  const unit = parseMills(cost || '0')
  const shipping = parseMills(extra || '0')
  return {
    cost: safe(Number(unit / 10n)),
    extra: safe(Number(shipping / 10n)),
    ...(unit % 10n ? { costDigit: Number(unit % 10n) } : {}),
    ...(shipping % 10n ? { extraDigit: Number(shipping % 10n) } : {}),
  }
}

export function decimal(n: number, digit = 0) {
  const abs = Math.abs(n)
  return (n < 0 ? '-' : '') + Math.trunc(abs / 100) + '.' + String(abs % 100).padStart(2, '0') + (digit || '')
}

const ratios = new Map<string, Intl.NumberFormat>()
const currencyFormatters = new Map<string, Intl.NumberFormat>()
const compactFormatters = new Map<string, Intl.NumberFormat>()

function getFormatter(currency: Currency) {
  let f = currencyFormatters.get(language + currency)
  if (!f) {
    // Fixed 2 fraction digits for ALL 30 currencies (including JPY, KRW, CLP, HUF, IDR)
    // so stored x100 minor-unit integers match UI & inputs 1:1 with zero 100x scaling drift.
    f = new Intl.NumberFormat(locale(), {
      style: 'currency',
      currency,
      currencyDisplay: 'symbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    currencyFormatters.set(language + currency, f)
  }
  return f
}

function getCompactFormatter(currency: Currency) {
  let f = compactFormatters.get(language + currency)
  if (!f) {
    f = new Intl.NumberFormat(locale(), {
      style: 'currency',
      currency,
      currencyDisplay: 'symbol',
      notation: 'compact',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
    compactFormatters.set(language + currency, f)
  }
  return f
}

export function currencySymbol(currency: Currency = 'USD') {
  return CURRENCY_SYMBOL[currency] ?? '$'
}

export function purchasePrice(n: number, digit: number | undefined, currency: Currency) {
  if (!digit) return money(n, currency)
  const last = new Intl.NumberFormat(locale()).format(digit)
  return getFormatter(currency).formatToParts(n / 100)
    .map(p => p.type === 'fraction' ? p.value + last : p.value).join('')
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
export function percent(value: number | null) {
  if (value === null) return '—'
  if (!ratios.has(language)) ratios.set(language, new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: 1 }))
  return ratios.get(language)!.format(value)
}

// An empty key cannot collide with a nonempty, user-supplied category.
export const other = ''
export const categoryName = (s: string) => s.trim().replace(/\s+/gu, ' ')
export const categoryKey = (s: string) => categoryName(s).toLowerCase()
export const categoryLabel = (s: string) => !s ? 'Uncategorized'
  : categoryKey(s).startsWith('uncategorized') ? categoryName(s) + ' (custom)' : categoryName(s)

export type ItemStatus = 'Check Qty' | 'On the Way' | 'Sold Out' | 'Low Stock' | 'In Stock'

const totals = () => ({
  writeOff: 0,
  returned: 0,
  reserved: 0,
  ready: 0,
  advance: 0,
  due: 0,
  collected: 0,
  paidFees: 0,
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
  const current = data.schemaVersion >= 4 && !data.legacyCosting ? ledger(data) : null
  const names = new Map(data.categories.map(c => [categoryKey(c), categoryName(c)]))
  let inTransitBatches = 0

  const items = data.items.map((item) => {
    const key = categoryKey(item.category)
    if (!names.has(key)) names.set(key, categoryName(item.category))
    const groupName = names.get(key)!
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
      const pending = outstanding(b)
      const delivered = b.qty - pending
      const receivedCost = allocate(amount, delivered, b.qty)
      if (isTransit) {
        incomingBatches++
        inTransitBatches++
      }
      bought = safe(bought + delivered)
      deliveredSpent = safe(deliveredSpent + receivedCost)
      onTheWay = safe(onTheWay + pending)
      inTransitValue = safe(inTransitValue + amount - receivedCost)
      for (const t of [all, group, bucket(months, b.date.slice(0, 7))]) {
        t.spent = safe(t.spent + amount)
        t.totalBought = safe(t.totalBought + b.qty)
        t.onTheWay = safe(t.onTheWay + pending)
        t.inTransitValue = safe(t.inTransitValue + amount - receivedCost)
        t.bought = safe(t.bought + delivered)
        t.deliveredSpent = safe(t.deliveredSpent + receivedCost)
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
      baseName: item.name,
      name: [item.variant, item.sku && 'SKU ' + item.sku, item.name].filter(Boolean).join(' · '),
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
      writeOffUnits: 0,
      physical: bought,
      unmatched: 0,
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
    const legacy = (): Entry => {
      const cost = allocate(i.bought ? i.deliveredSpent : i.spent,
        safe(i.sold + s.qty), i.bought || i.totalBought) - i.cogs
      return { returned: 0, writeOff: 0, cost, earned: s.total, earnedFees: s.fees, fulfilled: s.qty,
        movements: [{ date: s.date, qty: s.qty, revenue: s.total, fees: s.fees, cogs: cost }],
        advance: 0, due: 0, collected: s.total, paidFees: s.fees,
        ready: 0, reserved: 0, cancelled: 0, refund: 0 }
    }
    const row = current?.entries.get(s.id) ?? legacy()
    i.writeOffUnits += (s.returns ?? []).reduce((n,a) => n + (a.disposition === 'damaged' ? a.qty : 0), 0)
    const cogs = row.cost
    const profit = safe(row.earned - row.earnedFees - cogs - row.writeOff)
    const unit = allocate(s.total, 1, s.qty)
    if (row.fulfilled) {
      i.min = i.sold ? Math.min(i.min, unit) : unit
      i.max = Math.max(i.max, unit)
    }
    for (const t of [all, i.group, i]) {
      for (const k of ['reserved', 'ready', 'advance', 'due', 'collected', 'paidFees'] as const)
        t[k] = safe(t[k] + row[k])
    }
    for (const m of row.movements) {
      for (const t of [all, i.group, i, bucket(months, m.date.slice(0, 7))]) {
        t.returned = safe(t.returned + Math.max(0, -m.qty))
        t.writeOff = safe(t.writeOff + (m.writeOff ?? 0))
        t.revenue = safe(t.revenue + m.revenue)
        t.fees = safe(t.fees + m.fees)
        t.sold = safe(t.sold + m.qty)
        t.cogs = safe(t.cogs + m.cogs)
        t.profit = safe(t.profit + safe(m.revenue - m.fees - m.cogs - (m.writeOff ?? 0)))
      }
    }
    safe(all.fees + all.cogs)
    return { ...s, ...row, name: i.name, unit, cogs, profit, margin: margin(profit, row.earned),
      review: !current && i.sold > i.bought }
  })

  let stock = 0
  let inTransitValueTotal = 0
  for (const i of items) {
    i.physical = safe(i.bought - i.sold - i.writeOffUnits)
    i.unmatched = Math.max(0, -i.physical)
    i.left = safe(i.physical - i.ready)
    i.stock = i.bought > 0 ? Math.max(0, i.deliveredSpent - i.cogs - i.writeOff) : 0
    // Prevent double-counting in-transit cost if units are pre-sold before delivery.
    if (i.bought === 0 && i.onTheWay > 0 && i.sold > 0) {
      i.inTransitValue = Math.max(0, i.inTransitValue - i.cogs)
    }
    if (current) {
      const balance = current.balances.get(i.id)!
      if (balance.value !== i.stock || balance.physical !== i.physical || balance.held !== i.ready ||
        i.left < 0 || i.stock + i.cogs + i.writeOff + i.inTransitValue !== i.spent)
        throw Error('Inventory does not reconcile.')
      i.unit = i.physical ? allocate(i.stock, 1, i.physical) : 0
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
  const damaged = items.reduce((n,i) => safe(n + i.writeOffUnits), 0)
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
    legacy: !current,
    batchAvailable: current?.batchAvailable ?? new Map<string, number>(),
    waiting: current?.waiting ?? new Map<string, number>(),
    physical: safe(all.bought - all.sold - damaged),
    left: safe(all.bought - all.sold - damaged - all.ready),
    net: safe(all.collected - all.paidFees - all.spent),
    margin: margin(all.profit, all.revenue),
  }
}

export type Report = ReturnType<typeof calculate>
export type Row = Report['items'][number]

export function needsFormat6(data: Data) {
  return data.sales.some(s => s.batchId) || data.items.some(i => i.icon || i.batches.some(b =>
    b.costDigit !== undefined || b.extraDigit !== undefined))
}

export function validate(input: unknown) {
  const d = migrate(input)
  if ((d.schemaVersion === 3 || d.legacyCosting) && d.sales.some(s => s.batchId)) throw Error('Review moving average')
  if (d.schemaVersion < 6 && (d.legacyCosting || needsFormat6(d)))
    throw Error('Item icons and three-decimal purchases require format 6.')
  if ((d.schemaVersion < 5 || d.legacyCosting) && (d.items.some(i => i.sku || i.variant) || d.sales.some(s => s.returns)))
    throw Error('Variants, SKUs and returns require format 5.')
  const skus = new Map<string,string>()
  for (const i of d.items) if (i.sku) {
    const prior = skus.get(norm(i.sku))
    if (prior) throw Error('SKU already used by ' + prior + '. Restock it or correct the SKU.')
    skus.set(norm(i.sku), [i.name,i.variant].filter(Boolean).join(' · '))
  }
  for (const keys of [
    d.categories.map(norm),
    d.items.map(i => JSON.stringify([norm(i.name), norm(i.variant ?? ''),i.variant ? '' : norm(i.sku ?? '')])),
    [...d.items, ...d.sales, ...d.sales.flatMap(s => s.returns ?? []), ...d.items.flatMap((i) => i.batches)].map((x) => x.id),
  ]) {
    if (keys.length !== new Set(keys).size) throw Error('Duplicate names or IDs.')
  }
  if ((d.schemaVersion === 3 || d.legacyCosting) && (
    d.sales.some(s => s.order || s.sequence) ||
    d.items.some(i => i.batches.some(b => b.partial || b.sequence))
  )) throw Error('This record requires schema 4.')
  calculate(d)
  return d
}

export function markBatchDelivered(
  data: Data,
  itemId: string,
  batchId: string,
  deliveredDate = today(),
  quantity?: number,
): Data {
  const batch = data.items.find(i => i.id === itemId)?.batches.find(b => b.id === batchId)
  if (!batch || !outstanding(batch) || !Number.isInteger(quantity ?? 1) ||
    (quantity !== undefined && (quantity < 1 || quantity > outstanding(batch))))
    throw Error('Check incoming quantity.')
  const sequence = data.schemaVersion >= 4 && !data.legacyCosting ? nextSequence(data) : undefined
  if (quantity && !sequence) throw Error('Review costing before partial receipt.')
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
                : quantity && quantity < outstanding(b)
                  ? { ...b, partial: [...(b.partial ?? []), { date: deliveredDate, qty: quantity, sequence }] }
                : {
                    ...b,
                    ...(sequence ? { sequence } : {}),
                    deliveryStatus: 'in_stock' as const,
                    deliveredDate,
                  },
            ),
          },
    ),
  }
}

export function nextEntriesSinceBackup(data: Data) {
  const totalEntries = data.items.reduce((n, i) => n + i.batches.length, 0) + saleCount(data.sales)
  const base = data.entriesSinceBackup ?? (data.lastBackupAt ? 0 : totalEntries)
  return base + 1
}

export function needsBackupNudge(data: Data, now = Date.now()): {
  needed: boolean
  reason: 'age' | 'entries' | null
  daysSince: number | null
  entriesSince: number
} {
  const totalEntries = data.items.reduce((n, i) => n + i.batches.length, 0) + saleCount(data.sales)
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
    `Sales: ${saleCount(data.sales)}`,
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
  const net = i.collected - i.paidFees
  const gap = BigInt(i.spent) - BigInt(net)
  if (gap <= 0n) return { paid: true as const, surplus: net - i.spent }
  if (net <= 0 || !i.sold || i.advance || i.due) return { paid: false as const, units: null }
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
    ...(s.batchId ? { batchId: s.batchId } : {}),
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
      ...(d.schemaVersion === 6 ? { icon: ['🎧', '👜', '👕', '💡', '🔌', '💼', '🎨', '🧢'][k] } : {}),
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
