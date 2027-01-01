import { saleGroup } from '../src/saleGroup'
import { periodReport, type Period } from '../src/reporting'
import { today } from '../src/model'
import Excel from 'exceljs'
import {
  batchCost,
  calculate,
  categoryLabel,
  currencySymbol,
  decimal,
  type Currency,
  type Data,
  type DeliveryStatus,
  type Report,
} from '../src/model'

type Cell = string | number | null
type Table = { name: string; rows: Cell[][]; money: number[]; percent?: number }

const deliveryLabel = (s: DeliveryStatus) => (s === 'on_the_way' ? 'On the Way' : 'In Stock')

function excelMoneyFormat(currency: Currency) {
  const sym = currencySymbol(currency).replaceAll('"', '')
  const spacer = /[A-Za-z]$/.test(sym) ? ' ' : ''
  return `"${sym}${spacer}"#,##0.00`
}

function basis(r: Report, review: boolean) {
  return review ? 'Legacy · Needs review · Pending cost' :
    r.legacy ? 'Legacy lifetime average' : 'Moving average at fulfillment'
}

function tables(r: Report): Table[] {
  const code = r.currency
  return [
    {
      name: 'Inventory',
      rows: [
        [
          'Item',
          'Category',
          'Delivered',
          'On the Way',
          'Net sold',
          'Available',
          `Cost (${code})`,
          'Avg cost',
          'Stock value',
          'In-Transit value',
          'Min price',
          'Avg price',
          'Max price',
          'Revenue',
          'Fees',
          'COGS',
          'Profit',
          'Status',
          'Alert qty', 'On hand', 'Reserved', 'Ready', 'Advances', 'Due', 'Cost policy', 'Pending cost units', 'Item ID', 'Variant', 'SKU', 'Returned', 'Write-off',
        ],
        ...r.items.map((i) => [
          i.name,
          categoryLabel(i.groupName),
          i.bought,
          i.onTheWay,
          i.sold,
          i.left,
          i.spent,
          i.unit,
          i.stock,
          i.inTransitValue,
          i.sold ? i.min : null,
          i.sold ? i.avg : null,
          i.sold ? i.max : null,
          i.revenue,
          i.fees,
          i.cogs,
          i.profit,
          i.status,
          i.low, i.physical, i.reserved, i.ready, i.advance, i.due, basis(r, !!i.unmatched), i.unmatched,
          i.id,i.variant ?? '',i.sku ?? '',i.returned,i.writeOff,
        ]),
      ],
      money: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 22, 23, 30],
    },
    {
      name: 'Purchases',
      rows: [
        [
          'Item',
          'Date',
          'Qty',
          `Cost each (${code})`,
          'Extra',
          'Total cost',
          'Delivery Status',
          'Expected Date',
          'Delivered Date',
          'Tracking / Note', 'Batch ID', 'Reserved incoming', 'Partial receipts',
          'Notes',
        ],
        ...r.items.flatMap((i) =>
          i.batches.map((b) => [
            i.name,
            b.date,
            b.qty,
            b.cost + (b.costDigit ?? 0) / 10,
            b.extra + (b.extraDigit ?? 0) / 10,
            batchCost(b),
            deliveryLabel(b.deliveryStatus),
            b.expectedDate ?? '',
            b.deliveredDate ?? '',
            b.trackingNote ?? '',
            b.notes, b.id, r.waiting.get(b.id) ?? 0, b.partial?.map(p => p.date + ' × ' + p.qty).join(', ') ?? '',
          ]),
        ),
      ],
      money: [3, 4, 5],
    },
    {
      name: 'Sales',
      rows: [
        [
          'Item',
          'Date',
          'Qty',
          `Sold for (${code})`,
          'Fees',
          'COGS',
          'Profit',
          'Margin',
          'Payment / Channel',
          'Notes', 'Fulfilled', 'Reserved', 'Ready', 'Original price', 'Original fees', 'Collected',
          'Advance', 'Due', 'Cost policy', 'Paid', 'Cancelled units', 'Repaid', 'Order ID', 'Sale ID',
        ],
        ...r.sales.map((s) => [
          s.name,
          s.date,
          s.qty,
          s.earned,
          s.earnedFees,
          s.cogs,
          s.profit,
          s.margin,
          s.channel,
          s.notes, s.fulfilled, s.reserved, s.ready, s.total, s.fees, s.collected, s.advance, s.due,
          s.batchId ? 'Batch ' + s.batchId : basis(r, s.review), s.order ? s.order.paidDate ?? '' : s.date, s.cancelled, s.refund, s.id, saleGroup(s.id) ?? s.id,
        ]),
      ],
      money: [3, 4, 5, 6, 13, 14, 15, 16, 17, 21],
      percent: 7,
    },
    ...(r.sales.some(s => s.order || s.returns) ? [{
      name: 'Fulfillments',
      rows: [
        ['Order ID', 'Date', 'Units', 'Revenue', 'Fees', 'COGS', 'Profit', 'Write-off', 'Adjustment ID'],
        ...r.sales.flatMap(s => s.movements.map(m => [s.id, m.date, m.qty, m.revenue,
          m.fees, m.cogs, m.revenue - m.fees - m.cogs - (m.writeOff ?? 0), m.writeOff ?? 0, m.adjustment ?? ''])),
      ],
      money: [3, 4, 5, 6, 7],
    }] : []),
  ]
}

function reportTables(r:Report, period?:Period): Table[] {
  const extra: Table[] = []
  if (r.sales.some(s => s.returns)) extra.push({
    name:'Adjustments', money:[6,7,10,11], rows:[
      ['Order ID','Adjustment ID','Item','Date','Disposition','Units','Refund','Fee credit','Reason','Unit offset','Cost reversed','Write-off'],
      ...r.sales.flatMap(s => {
        const lines = new Map(s.movements.map(m => [m.adjustment,m]))
        return (s.returns ?? []).map(a => {
          const m = lines.get(a.id)!
          return [s.id,a.id,s.name,a.date,a.disposition,a.qty,a.refund,a.credit,a.reason,a.offset,-m.cogs,m.writeOff ?? 0]
        })
      }),
    ],
  })
  if (period) {
    const p = periodReport(r,period,today())
    extra.push({name:'Period',money:[5,6,7,8,9,10],rows:[
      ['Fulfillments and returns · '+r.currency,'Order ID','Item','Date','Net units','Revenue','Fees','COGS','Write-off','Profit','Current net cash','Adjustment ID'],
      [period+' '+p.prefix+' · All items · Other tables cover all time','','','',p.sold,p.revenue,p.fees,p.cogs,p.writeOff,p.profit,p.net,''],
      ...p.movements.map(m => ['Movement',m.sale,m.name,m.date,m.qty,m.revenue,m.fees,m.cogs,m.writeOff ?? 0,m.profit,'',m.adjustment ?? '']),
    ]})
  }
  return extra
}

export async function xlsx(d: Data, period?:Period) {
  const book = new Excel.Workbook()
  const moneyFmt = excelMoneyFormat(d.currency)
  const r = calculate(d)
  for (const t of [...tables(r),...reportTables(r,period)]) {
    const sheet = book.addWorksheet(t.name, { views: [{ state: 'frozen', ySplit: 1 }] })
    t.rows.forEach((row, index) =>
      sheet.addRow(
        row.map((v, k) => (index && typeof v === 'number' && t.money.includes(k) ? v / 100 : v)),
      ),
    )
    sheet.columns.forEach((c, k) => {
      c.width = Math.max(
        k ? 19 : 34,
        Math.min(
          52,
          t.rows.reduce((n, row) => Math.max(n, String(row[k] ?? '').length + 5), 0),
        ),
      )
      c.alignment = { vertical: 'middle', wrapText: true, readingOrder: 'ltr' }
      if (
        !k ||
        ['Notes', 'Category', 'Payment / Channel', 'Tracking / Note'].includes(String(t.rows[0][k]))
      )
        c.alignment = { vertical: 'middle', wrapText: true }
      if (t.money.includes(k)) {
        c.numFmt = moneyFmt
        t.rows.forEach((row, index) => {
          if (typeof row[k] === 'number' && !Number.isInteger(row[k]))
            sheet.getCell(index + 1, k + 1).numFmt = moneyFmt + '0'
        })
      }
      if (t.percent === k) c.numFmt = '0.0%'
    })
    sheet.getRow(1).height = 23
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } }
    sheet.autoFilter = { from: 'A1', to: { row: 1, column: t.rows[0].length } }
  }
  return Buffer.from(await book.xlsx.writeBuffer())
}

export function csv(d: Data, period?:Period) {
  const r = calculate(d)
  const code = r.currency
  const grouped = r.sales.some(s => saleGroup(s.id))
  const rows: Cell[][] = [
    [
      'Type',
      'Item',
      'Category',
      'Date',
      'Qty',
      `Cost each ${code}`,
      `Extra ${code}`,
      `Spent ${code}`,
      `Sold for ${code}`,
      `Fees ${code}`,
      `COGS ${code}`,
      `Profit ${code}`,
      'Margin',
      'Channel',
      'Notes',
      'Available',
      'Alert qty',
      'Delivery Status',
      'Expected Date',
      'Delivered Date',
      'Tracking / Note', 'Cost policy', 'Fulfilled', 'Reserved', 'Ready', 'Original price', 'Original fees',
      'Collected', 'Advance', 'Due', 'Paid', 'Cancelled units', 'Repaid', 'Record ID', 'On hand', 'Pending cost units', ...(grouped ? ['Sale ID'] : []),
    ],
  ]
  for (const i of r.items) {
    for (const b of i.batches)
      rows.push([
        'Purchase',
        i.name,
        categoryLabel(i.groupName),
        b.date,
        b.qty,
        decimal(b.cost, b.costDigit),
        decimal(b.extra, b.extraDigit),
        decimal(batchCost(b)),
        '',
        '',
        '',
        '',
        '',
        '',
        b.notes,
        i.left,
        i.low,
        deliveryLabel(b.deliveryStatus),
        b.expectedDate ?? '',
        b.deliveredDate ?? '',
        b.trackingNote ?? '', basis(r, !!i.unmatched), '', r.waiting.get(b.id) ?? 0, '', '', '', '', '', '', '', '', '', b.id, i.physical, i.unmatched, ...(grouped ? [''] : []),
      ])
  }
  const lookup = new Map(r.items.map((i) => [i.id, i]))
  for (const s of r.sales) {
    const i = lookup.get(s.itemId)!
    rows.push([
      'Sale',
      s.name,
      categoryLabel(i.groupName),
      s.date,
      s.qty,
      '',
      '',
      '',
      decimal(s.earned),
      decimal(s.earnedFees),
      decimal(s.cogs),
      decimal(s.profit),
      s.margin === null ? '' : (s.margin * 100).toFixed(2) + '%',
      s.channel,
      s.notes,
      i.left,
      i.low,
      '',
      '',
      '',
      '', s.batchId ? 'Batch ' + s.batchId : basis(r, s.review), s.fulfilled, s.reserved, s.ready, decimal(s.total), decimal(s.fees),
      decimal(s.collected), decimal(s.advance), decimal(s.due), s.order ? s.order.paidDate ?? '' : s.date,
      s.cancelled, decimal(s.refund), s.id, i.physical, i.unmatched, ...(grouped ? [saleGroup(s.id) ?? s.id] : []),
    ])
  }
  if (r.items.some(i => i.sku || i.variant)) {
    rows.push(['Identity','Base item','Variant','SKU','Item ID'])
    for (const i of r.items) rows.push(['Identity',i.baseName,i.variant ?? '',i.sku ?? '',i.id])
  }
  for (const table of reportTables(r,period)) {
    for (const row of table.rows) {
      rows.push([table.name, ...row.map((value,k) => {
        if (typeof value === 'number' && table.money.includes(k)) return decimal(value)
        if (typeof value === 'string' && /^\s*[=+@-]/.test(value)) return "'" + value
        return value
      })])
    }
  }
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((v, k) => {
            const guard = (row[0] === 'Identity' || [1, 2, 13, 14, 20, 33].includes(k)) && /^\s*[=+@-]/.test(String(v)) ? "'" : ''
            return '"' + guard + String(v).replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n') +
    '\r\n'
  )
}
