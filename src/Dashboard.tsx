import { categoryText, tr } from './i18n'
import { useMemo, useState } from 'react'
import {
  ArrowRight,
  ShoppingBag,
  Wallet,
  TrendingUp,
  Percent,
  Boxes,
  PackageCheck,
  TriangleAlert,
  ChartNoAxesColumn,
  ChartSpline,
  Trophy,
  CircleCheck,
  Coins,
  Plus,
  Truck,
} from 'lucide-react'
import {
  estimate,
  categoryLabel,
  money,
  moneyCompact,
  percent,
  today,
  type Report,
  type Row,
} from './model'
import { count, type Ask } from './Review'
import type { Scope } from './Management'
import { monthsOfYear } from './i18n'
import { locale } from './language'
import art from './art.svg'

// Consistent semantics across KPI cards & charts: Spent = slate, Revenue = indigo accent, Profit = emerald green.
const colors = ['var(--slate)', 'var(--accent)', 'var(--green)']
const signed = (n: number) => (n < 0 ? 'negative' : n > 0 ? 'positive' : '')

function Legend({ monthly = false }) {
  return (
    <div className="legend">
      {['Spent', 'Revenue', 'Profit'].map((l, k) =>
        monthly && !k ? null : (
          <span key={l}>
            <i style={{ background: colors[k] }} />
            {tr(l)}
          </span>
        ),
      )}
    </div>
  )
}

function Categories({ r, jump }: { r: Report; jump: (s: Scope) => void }) {
  const [focus, choose] = useState<string>()
  const fmt = (n: number) => money(n, r.currency)
  const t = focus !== undefined ? r.groups.get(focus) : undefined
  const { groups, neg, width } = useMemo(() => {
    const sorted = [...r.groups]
      .filter(([, g]) => g.spent > 0 || g.revenue !== 0 || g.returned > 0 || g.profit !== 0)
      .sort((a, b) => b[1].revenue - a[1].revenue || b[1].spent - a[1].spent)
    const max = Math.max(1, ...sorted.flatMap(([, g]) => [g.spent, Math.abs(g.revenue), Math.abs(g.profit)]))
    const negative = Math.abs(Math.min(0, ...sorted.flatMap(([, g]) => [g.profit,g.revenue])))
    return { groups: sorted, neg: negative, width: 100 / (max + negative) }
  }, [r.groups])
  if (!groups.length) return <Empty />
  return (
    <div className="categoryChart">
      <div className="categories scroll">
        {groups.map(([name, item]) => (
          <button
            key={name}
            className="category"
            aria-label={
              categoryText(categoryLabel(name)) +
              tr(' · spent ') +
              fmt(item.spent) +
              tr(' · revenue ') +
              fmt(item.revenue) +
              tr(' · profit ') +
              fmt(item.profit)
            }
            onMouseEnter={() => choose(name)}
            onMouseLeave={() => choose(undefined)}
            onFocus={() => choose(name)}
            onBlur={() => choose(undefined)}
            onClick={() => jump({ category: name })}
          >
            <bdi className="truncate">{categoryText(categoryLabel(name))}</bdi>
            <span className="bars">
              <i style={{ left: neg * width + '%' }} />
              {[item.spent, item.revenue, item.profit].map((v, j) => (
                <span
                  key={j}
                  style={{
                    marginLeft: (neg + Math.min(v, 0)) * width + '%',
                    background: v < 0 ? 'var(--red)' : colors[j],
                    width: Math.abs(v) * width + '%',
                  }}
                />
              ))}
            </span>
          </button>
        ))}
      </div>
      {t && (
        <div className="tip">
          <bdi>{categoryText(categoryLabel(focus!))}</bdi>
          <br />
          {tr("Spent ")}<span className="num">{fmt(t.spent)}</span>{tr(" · Revenue")}{' '}
          <span className="num">{fmt(t.revenue)}</span>{tr(" · Profit")}{' '}
          <span className="num">{fmt(t.profit)}</span> · {t.sold}{tr(" sold")}
        </div>
      )}
    </div>
  )
}

function Monthly({ r, year, currentYear, currentMonth }: { r: Report; year: string; currentYear: string; currentMonth: number }) {
  const labels = monthsOfYear()
  const [pointer, set] = useState<number | null>(null)
  const [active, activate] = useState(0)
  const [focused, focus] = useState(false)
  const hover = focused ? active : pointer
  const fmt = (n: number) => money(n, r.currency)
  const months = useMemo(
    () => labels.map((_, j) => r.months.get(year + '-' + String(j + 1).padStart(2, '0'))),
    [r.months, year],
  )
  if (!months.some((t) => t?.sold || t?.revenue || t?.fees || t?.returned)) return <Empty monthly />

  const lastDataMonth = months.reduce((last, t, idx) => (t?.sold || t?.revenue || t?.fees || t?.returned ? idx : last), 0)
  const endMonth = year === currentYear ? Math.max(currentMonth, lastDataMonth) : 11
  const series = [months.map((t) => t?.revenue || 0), months.map((t) => t?.profit || 0)]
  const activeSlice = series.flatMap((s) => s.slice(0, endMonth + 1))
  const max = Math.max(100, ...activeSlice),
    min = Math.min(0, ...activeSlice)
  const step = Math.ceil((max - min) / 400) * 100
  const bottom = Math.floor(min / step) * step
  const ticks = Array.from({ length: Math.ceil((max - bottom) / step) + 1 }, (_, k) => bottom + step * k)
  const y = (v: number) => 100 - ((v - bottom) * 100) / (step * (ticks.length - 1))
  const x = (k: number) => (k * 100) / 11

  return (
    <div className="plot" onMouseLeave={() => set(null)}
      role="slider" tabIndex={0} aria-label={tr('Monthly performance ') + year}
      aria-valuemin={1} aria-valuemax={12} aria-valuenow={active + 1}
      aria-valuetext={labels[active] + ' ' + year + tr(' · Revenue ') + fmt(series[0][active]) + tr(' · Profit ') + fmt(series[1][active])}
      onFocus={() => focus(true)} onBlur={() => focus(false)}
      onKeyDown={e => {
        const next = new Map([['ArrowRight', active + 1], ['ArrowUp', active + 1],
          ['ArrowLeft', active - 1], ['ArrowDown', active - 1], ['Home', 0], ['End', 11]]).get(e.key)
        if (next === undefined) return
        e.preventDefault()
        activate(Math.max(0, Math.min(11, next)))
      }}>
      {ticks.map((n) => (
        <div className={n === 0 ? 'gridline zero' : 'gridline'} style={{ top: y(n) + '%' }} key={n}>
          <span className="num">{moneyCompact(n, r.currency)}</span>
        </div>
      ))}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full overflow-visible"
      >
        {series.map((s, j) => {
          const pts = s.slice(0, endMonth + 1)
          const d = pts.map((v, k) => (k ? 'L' : 'M') + x(k) + ' ' + y(v)).join(' ')
          const color = colors[j + 1]
          return (
            <g key={j}>
              <defs>
                <linearGradient id={'wash' + j} x2="0" y2="1">
                  <stop stopColor={color} stopOpacity=".14" />
                  <stop offset="1" stopColor={color} stopOpacity=".01" />
                </linearGradient>
              </defs>
              <path d={d + ' L' + x(endMonth) + ' ' + y(0) + ' H0Z'} fill={'url(#wash' + j + ')'} />
              <path
                d={d}
                fill="none"
                stroke={color}
                strokeDasharray={j ? '6 4' : undefined}
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          )
        })}
      </svg>
      {labels.map((m, j) => {
        const hasActivity = !!(months[j]?.sold || months[j]?.returned || months[j]?.revenue || months[j]?.fees)
        const showDots = j <= endMonth && (hasActivity || hover === j)
        return (
          <div
            className="month"
            aria-hidden="true"
            onClick={() => activate(j)}
            key={j}
            style={{ left: x(j) + '%' }}
            onMouseEnter={() => set(j)}
          >
            <span>{m}</span>
            {showDots &&
              series.map((s, k) => (
                <i key={k} style={{ top: y(s[j]) + '%', background: colors[k + 1] }} />
              ))}
          </div>
        )
      })}
      {hover !== null && (
        <div className="tip" style={hover < 6 ? { right: 0 } : { left: 0, right: 'auto' }}>
          {labels[hover]} {year}
          <br />
          {tr("Revenue ")}<span className="num">{fmt(series[0][hover])}</span>
          <br />
          {tr("Profit ")}<span className="num">{fmt(series[1][hover])}</span>
        </div>
      )}
    </div>
  )
}

function Empty({ monthly = false }) {
  const Icon = monthly ? ChartSpline : ChartNoAxesColumn
  return (
    <div className="chartEmpty">
      <div>
        <Icon size={25} />
      </div>
      <b>{monthly ? tr('No sales in this year') : tr('No category data yet')}</b>
      <span>
        {monthly ? tr('Record a sale to see monthly trends.') : tr('Add an item to compare categories.')}
      </span>
    </div>
  )
}

export function Badge({ item }: { item: Row; compact?: boolean }) {
  const cls =
    item.status === 'Check Qty'
      ? 'bad'
      : item.status === 'On the Way'
        ? 'transit'
        : item.status === 'Sold Out'
          ? 'sold'
          : item.status === 'Low Stock'
            ? 'low'
            : 'good'
  return <span className={'badge ' + cls}>{tr(item.status)}</span>
}

export function Dashboard({
  r, full, period,
  add,
  manage,
  ask, sample, restore, choice, set,
  select,
}: {
  r: ReturnType<typeof import('./reporting').periodReport>
  full: Report
  period: string
  add: () => void
  manage: (s: Scope) => void
  ask: Ask
  sample?: () => void
  restore?: () => void
  choice: string
  set: (year: string) => void
  select: (id: string) => void
}) {
  const fmt = (n: number) => money(n, r.currency)
  const labels = monthsOfYear()
  const nowStr = today()
  const current = nowStr.slice(0, 4)
  const currentMonth = Math.max(0, Math.min(11, Number(nowStr.slice(5, 7)) - 1))
  const years = useMemo(
    () => [...new Set([current, ...[...r.months.keys()].map((k) => k.slice(0, 4))])].sort().reverse(),
    [current, r.months],
  )
  const soldYears = useMemo(() => new Set([...r.months].filter(([, m]) => m.sold || m.revenue || m.fees || m.returned).map(([k]) => k.slice(0, 4))), [r.months])
  const year = years.includes(choice)
    ? choice
    : soldYears.has(current)
      ? current
      : years.find((y) => soldYears.has(y)) || current
  const hasMonthlySales = useMemo(
    () => soldYears.has(year),
    [soldYears, year],
  )
  const remaining = useMemo(() => estimate(full), [full])
  const top = useMemo(
    () =>
      r.items
        .filter((i) => i.sold || i.returned || i.revenue || i.fees)
        .sort((a, b) => b.profit - a.profit)
        .slice(0, 5),
    [r.items],
  )
  const counts = (n: number) =>
    Math.abs(n) > 999999
      ? n.toLocaleString(locale(), { notation: 'compact', maximumFractionDigits: 1 })
      : n.toLocaleString(locale())
  const breakdown = (title: string) => {
    const r = full
    const repaid = r.sales.reduce((sum, sale) => sum + BigInt(sale.refund), 0n)
    const gross = BigInt(r.collected) + repaid
    const display = (amount: bigint) => amount <= BigInt(Number.MAX_SAFE_INTEGER)
      ? fmt(Number(amount)) : (amount / 100n) + '.' + String(amount % 100n).padStart(2, '0') + ' ' + r.currency
    return ask({
      title: title + tr(' · All time'), accept: tr('Done'), informational: true,
      content: <>
        <p>{tr("Profit follows fulfillment. Cash follows payments and purchases, including incoming stock.")}</p>
        <table><tbody>
          <tr><th>{tr("Gross receipts")}</th><td className="num">{display(gross)}</td></tr>
          <tr><th>{tr("Repaid")}</th><td className="num">{display(repaid)}</td></tr>
          {([
          ['Earned revenue', r.revenue], ['Recognized fees', r.fees], ['Cost of goods sold', r.cogs],
          ['Write-offs', r.writeOff], ['Profit so far', r.profit], ['Collected after repayments', r.collected],
          ['Paid fees after credits', r.paidFees], ['Purchases including extras', r.spent],
          ['Net cash', r.net], ['Stock on hand including holds', r.stock],
          ['Incoming cost', r.inTransitValue], ['Advances in cash', r.advance], ['Still due', r.due],
        ] as const).map(([label, value]) => <tr key={label}><th>{tr(label)}</th><td className="num">{fmt(value)}</td></tr>)}</tbody></table>
        {r.sales.some(s => s.review) ? <p>{tr("Pending costs can change these figures. Review flagged sales first.")}</p>
          : r.advance || r.due || r.paidFees !== r.fees
            ? <p>{tr("Advances count as cash before fulfillment. Unpaid amounts enter cash on collection. Paid and recognized fees can differ.")}</p>
            : <p>{tr("Profit less stock and incoming costs gives net cash.")}</p>}
        {!r.sales.some(s => s.review) && !r.advance && !r.due && r.fees === r.paidFees &&
          <p className="num">{fmt(r.profit)} − {fmt(r.stock)} − {fmt(r.inTransitValue)} = {fmt(r.net)}</p>}
        <p className="num">{fmt(r.revenue)} − {fmt(r.fees)} − {fmt(r.cogs)} − {fmt(r.writeOff)} = {fmt(r.profit)}{tr(" profit")}</p>
        <p className="num">{fmt(r.collected)} − {fmt(r.paidFees)} − {fmt(r.spent)} = {fmt(r.net)}{tr(" cash")}</p>
      </>,
    })
  }
  const monthlyTable = () => void ask({
    title: tr('Monthly performance · ') + year, accept: tr('Done'), informational: true,
    content: <table><thead><tr><th>{tr("Month")}</th><th>{tr("Revenue")}</th><th>{tr("Profit")}</th></tr></thead>
      <tbody>{labels.map((label, k) => {
        const row = r.months.get(year + '-' + String(k + 1).padStart(2, '0'))
        return <tr key={label}><th>{label}</th><td className="num">{fmt(row?.revenue ?? 0)}</td>
          <td className="num">{fmt(row?.profit ?? 0)}</td></tr>
      })}</tbody></table>,
  })
  const cards = [
    [
      period === 'All time' ? 'Total Spent' : 'Period spend',
      fmt(r.spent),
      ShoppingBag,
      'slate',
      'Purchases including shipping, extras, and on-the-way batches',
      '',
      undefined,
    ],
    [r.legacy ? 'Total Sold For' : 'Earned Revenue', fmt(r.revenue), Coins, 'purple', 'Revenue earned on fulfilled units before fees', '', undefined],
    [
      period === 'All time' ? 'Profit So Far' : 'Period profit',
      fmt(r.profit),
      TrendingUp,
      'green',
      'Revenue less fees and cost of goods sold',
      'See breakdown →',
      () => period === 'All time' ? breakdown(tr('Profit so far')) : ask({
        title:tr(period) + tr(' · Profit'), informational:true, accept:tr('Done'),
        content:<p>{fmt(r.revenue)}{tr(" earned − ")}{fmt(r.fees)}{tr(" fees − ")}{fmt(r.cogs)}{tr(" cost − ")}{fmt(r.writeOff)}{tr(" written off = ")}{fmt(r.profit)}</p>
      }),
    ],
    [
      'Net Cash',
      fmt(r.net),
      Wallet,
      'slate',
      'Cash collected after refunds, less paid selling fees and total spent',
      'See breakdown →',
      () => breakdown(tr('Net cash')),
    ],
    ['Profit Margin', percent(r.margin), Percent, 'green', 'Profit divided by gross sales', '', undefined],
    [
      'Stock Value Left',
      fmt(r.stock),
      Boxes,
      'purple',
      r.inTransitValue > 0
        ? tr("Delivered stock at weighted cost · +") + (fmt(r.inTransitValue)) + tr(" on the way")
        : 'Remaining delivered inventory at weighted cost',
      r.inTransitValue > 0 ? tr("View ") + (fmt(r.inTransitValue)) + tr(" incoming →") : '',
      r.inTransitValue > 0 ? () => manage({ onTheWay: true }) : undefined,
    ],
    [
      r.returned ? 'Net sold | Available' : 'Sold | Available',
      counts(r.sold),
      PackageCheck,
      'blue',
      r.onTheWay > 0
        ? tr("Units sold and delivered stock left · +") + (r.onTheWay) + tr(" on the way")
        : 'Units sold and remaining across all items',
      r.onTheWay > 0 ? tr("View ") + (counts(r.onTheWay)) + tr(" incoming →") : '',
      r.onTheWay > 0 ? () => manage({ onTheWay: true }) : undefined,
    ],
    [
      'Stock Alerts',
      String(r.alerts.length),
      TriangleAlert,
      'orange',
      'Low stock, sold out and oversold items',
      r.alerts.length ? tr('View ') + count(r.alerts.length, 'alert') + ' →' : '',
      r.alerts.length > 0 ? () => manage({ alerts: true }) : undefined,
    ],
  ] as const
  const rawMetricValues = [r.spent, r.revenue, r.profit, r.net, 0, r.stock]
  if (!r.items.length && !r.sales.length) return (
        <section className="welcome">
          <div>
            <h2>{tr("Start tracking your inventory")}</h2>
            <p>{tr("Add your first item to track purchases, incoming hauls, sales, and profit in one place.")}</p>
            <button className="primary" onClick={add}>
              <Plus />{tr(" Add your first item")}
            </button>
            <div className="welcomeActions">
              {restore && <button className="link" onClick={restore}>{tr("Restore backup")}</button>}
              {sample && <button className="link" onClick={sample}>{tr("Try sample inventory")}</button>}
            </div>
            {sample && <small>{tr("Explore without saving. Choose Exit sample to return here.")}</small>}
          </div>
          <img src={art} alt="" />
        </section>
  )
  const hasRow2Sub = r.inTransitValue > 0 || r.onTheWay > 0

  return (
    <div className="stack">
      {(r.reserved > 0 || r.due > 0) && <p className="policy">
        {r.physical}{tr(" on hand · ")}{r.ready}{tr(" held here · ")}{r.reserved - r.ready}{tr(" reserved incoming · ")}{fmt(r.advance)}{tr(" advances · ")}{fmt(r.due)}{tr(" due")}
      </p>}
      <div className="metrics">
        {cards.map(([name, value, Icon, tone, title, sub, onClick], k) => {
          const clickable = Boolean(onClick)
          return (
            <section
              title={tr(title) + ' · ' + (k === 6 ? r.sold + ' | ' + r.left : value)}
              key={name}
              className={'metric' + (clickable ? ' clickable' : '')}
              role={clickable ? 'button' : undefined}
              tabIndex={clickable ? 0 : undefined}
              onClick={onClick}
              onKeyDown={
                onClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onClick()
                      }
                    }
                  : undefined
              }
            >
              <div className="flex items-center justify-between">
                <span>{tr(name)}</span>
                <i className={'tile ' + tone}>
                  <Icon size={18} />
                </i>
              </div>
              <div className={'metricVal' + (k >= 4 && hasRow2Sub ? ' withSubSlot' : '')}>
                <strong
                  className={
                    'num ' +
                    (k === 2
                      ? signed(r.profit)
                      : k === 3
                        ? signed(r.net)
                        : k === 7 && r.alerts.length
                          ? 'attention'
                          : '') +
                    (value.length > 12 || (k === 6 && value.length + counts(r.left).length > 9)
                      ? ' long'
                      : '')
                  }
                >
                  {k === 4 && value.length > 14
                    ? ((r.margin ?? 0) * 100).toExponential(2) + '%'
                    : value.length > 14 && k < 6
                      ? moneyCompact(rawMetricValues[k], r.currency)
                      : value}
                  {k === 6 && (
                    <>
                      <em>|</em>
                      {counts(r.left)}
                    </>
                  )}
                </strong>
                {sub ? (
                  <small className="metricSub num">{tr(sub)}</small>
                ) : k >= 4 && hasRow2Sub ? (
                  <small className="metricSub" aria-hidden="true">
                    &nbsp;
                  </small>
                ) : null}
              </div>
            </section>
          )
        })}
      </div>
      <div className="pair">
        <section className="chart">
          <div className="chartHead">
            <h3>{tr("Category Summary")}</h3>
          </div>
          {r.items.length > 0 && <Legend />}
          {r.items.length ? <Categories r={r} jump={manage} /> : <Empty />}
        </section>
        <section className="chart">
          <div className="chartHead">
            <h3>{tr("Monthly Performance")}</h3>
            <button className="link ml-auto" onClick={monthlyTable}>{tr("Table")}</button>
            <span className="hint">{tr("Full year")}</span><select aria-label={tr("Chart year")} value={year} onChange={(e) => set(e.target.value)}>
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </div>
          {hasMonthlySales && <Legend monthly />}
          <Monthly r={r} year={year} currentYear={current} currentMonth={currentMonth} />
        </section>
      </div>
      {!!r.items.length && (
        <section className="insight">
          <span>
            {tr("Est. remaining sales")}{' '}
            <b className="num">{remaining.value === null ? '—' : fmt(remaining.value)}</b>
          </span>
          <small>
            {remaining.covered
              ? tr('Based on past unit averages for ') + remaining.covered + tr(' delivered units, before fees.')
              : tr('No priced stock remaining.')}{' '}
            {remaining.unpriced ? remaining.unpriced + tr(' units without sales history excluded.') : ''}
          </small>
        </section>
      )}
      <div className="pair lower">
        <section>
          <h3>
            <Trophy className="text-[var(--accent)]" size={18} />
            {tr("Top Items by Total Profit")}
          </h3>
          {!top.length && <p>{tr("Items will rank here after your first sale.")}</p>}
          {top.map((i, k) => (
            <button key={i.id} className="rank" onClick={() => select(i.id)}>
              <span className="order">{k + 1}</span>
              <b dir="auto" className="truncate">
                {i.name}
              </b>
              <small>{i.sold} {i.returned ? tr('net sold') : tr('sold')}</small>
              <strong className={'num ' + signed(i.profit)}>{fmt(i.profit)}</strong>
            </button>
          ))}
        </section>
        <section>
          <div className="flex items-center justify-between">
            <h3>
              <TriangleAlert className="attention" size={18} />
              {tr("Needs Attention")}
            </h3>
            {r.alerts.length > 5 && (
              <button className="link" onClick={() => manage({ alerts: true })}>
                {tr("View all ")}<ArrowRight />
              </button>
            )}
          </div>
          {!r.alerts.length && !r.inTransitItems.length && (
            <p className="flex items-center gap-2">
              <CircleCheck size={17} className="positive" />
              {tr("No stock alerts")}
            </p>
          )}
          {r.alerts.slice(0, 5).map((i) => (
            <button key={i.id} className="rank" onClick={() => select(i.id)}>
              <b dir="auto" className="truncate">
                {i.name}
              </b>
              <small>{i.left}{tr(" left")}</small>
              <Badge item={i} />
            </button>
          ))}
          {r.inTransitItems.length > 0 && (
            <button className="rank" onClick={() => manage({ onTheWay: true })}>
              <Truck size={15} className="text-[var(--blue)] shrink-0" />
              <b className="truncate">
                {count(r.onTheWay, 'unit')}{tr(" incoming · ")}{count(r.inTransitBatches, 'batch', 'batches')} · {count(r.inTransitItems.length, 'product')}
              </b>
              <small className="num">{fmt(r.inTransitValue)}</small>
              <span className="badge transit">{tr("On the Way")}</span>
            </button>
          )}
        </section>
      </div>
    </div>
  )
}
