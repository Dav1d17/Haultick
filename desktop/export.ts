import Excel from 'exceljs'
import {
  batchCost,
  calculate,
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
          'Sold',
          'Left',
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
          'Alert qty',
        ],
        ...r.items.map((i) => [
          i.name,
          i.category,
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
          i.low,
        ]),
      ],
      money: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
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
          'Tracking / Note',
          'Notes',
        ],
        ...r.items.flatMap((i) =>
          i.batches.map((b) => [
            i.name,
            b.date,
            b.qty,
            b.cost,
            b.extra,
            batchCost(b),
            deliveryLabel(b.deliveryStatus),
            b.expectedDate ?? '',
            b.deliveredDate ?? '',
            b.trackingNote ?? '',
            b.notes,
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
          'Notes',
        ],
        ...r.sales.map((s) => [
          s.name,
          s.date,
          s.qty,
          s.total,
          s.fees,
          s.cogs,
          s.profit,
          s.margin,
          s.channel,
          s.notes,
        ]),
      ],
      money: [3, 4, 5, 6],
      percent: 7,
    },
  ]
}

export async function xlsx(d: Data) {
  const book = new Excel.Workbook()
  const moneyFmt = excelMoneyFormat(d.currency)
  for (const t of tables(calculate(d))) {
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
      if (t.money.includes(k)) c.numFmt = moneyFmt
      if (t.percent === k) c.numFmt = '0.0%'
    })
    sheet.getRow(1).height = 23
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } }
    sheet.autoFilter = { from: 'A1', to: { row: 1, column: t.rows[0].length } }
  }
  return Buffer.from(await book.xlsx.writeBuffer())
}

export function csv(d: Data) {
  const r = calculate(d)
  const code = r.currency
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
      'Stock left',
      'Alert qty',
      'Delivery Status',
      'Expected Date',
      'Delivered Date',
      'Tracking / Note',
    ],
  ]
  for (const i of r.items) {
    for (const b of i.batches)
      rows.push([
        'Purchase',
        i.name,
        i.category,
        b.date,
        b.qty,
        decimal(b.cost),
        decimal(b.extra),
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
        b.trackingNote ?? '',
      ])
  }
  const lookup = new Map(r.items.map((i) => [i.id, i]))
  for (const s of r.sales) {
    const i = lookup.get(s.itemId)!
    rows.push([
      'Sale',
      s.name,
      i.category,
      s.date,
      s.qty,
      '',
      '',
      '',
      decimal(s.total),
      decimal(s.fees),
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
      '',
    ])
  }
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((v, k) => {
            const guard = [1, 2, 13, 14, 20].includes(k) && /^\s*[=+@-]/.test(String(v)) ? "'" : ''
            return '"' + guard + String(v).replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n') +
    '\r\n'
  )
}
