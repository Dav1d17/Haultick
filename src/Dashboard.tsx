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
  money,
  moneyCompact,
  percent,
  today,
  type Report,
  type Row,
} from './model'
import type { Scope } from './Management'
import art from './art.svg'

const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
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
            {l}
          </span>
        ),
      )}
    </div>
  )
}

function Categories({ r, jump }: { r: Report; jump: (s: Scope) => void }) {
  const [focus, choose] = useState<string>()
  const fmt = (n: number) => money(n, r.currency)
  const t = focus ? r.groups.get(focus) : undefined
  const { groups, neg, width } = useMemo(() => {
    const sorted = [...r.groups]
      .filter(([, g]) => g.spent > 0 || g.revenue > 0 || g.profit !== 0)
      .sort((a, b) => b[1].revenue - a[1].revenue || b[1].spent - a[1].spent)
    const max = Math.max(1, ...sorted.flatMap(([, g]) => [g.spent, g.revenue, Math.abs(g.profit)]))
    const negative = Math.abs(Math.min(0, ...sorted.map(([, g]) => g.profit)))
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
              name +
              ' · spent ' +
              fmt(item.spent) +
              ' · revenue ' +
              fmt(item.revenue) +
              ' · profit ' +
              fmt(item.profit)
            }
            onMouseEnter={() => choose(name)}
            onMouseLeave={() => choose(undefined)}
            onFocus={() => choose(name)}
            onBlur={() => choose(undefined)}
            onClick={() => jump({ category: name })}
          >
            <bdi className="truncate">{name}</bdi>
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
          <bdi>{focus}</bdi>
          <br />
          Spent <span className="num">{fmt(t.spent)}</span> · Revenue{' '}
          <span className="num">{fmt(t.revenue)}</span> · Profit{' '}
          <span className="num">{fmt(t.profit)}</span> · {t.sold} sold
        </div>
      )}
    </div>
  )
}

function Monthly({ r, year, currentYear, currentMonth }: { r: Report; year: string; currentYear: string; currentMonth: number }) {
  const [hover, set] = useState<number | null>(null)
  const fmt = (n: number) => money(n, r.currency)
  const months = useMemo(
    () => labels.map((_, j) => r.months.get(year + '-' + String(j + 1).padStart(2, '0'))),
    [r.months, year],
  )
  if (!months.some((t) => t?.sold)) return <Empty monthly />

  const lastDataMonth = months.reduce((last, t, idx) => (t?.sold ? idx : last), 0)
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
    <div className="plot" onMouseLeave={() => set(null)}>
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
        const hasActivity = (months[j]?.sold ?? 0) > 0
        const showDots = j <= endMonth && (hasActivity || hover === j)
        return (
          <div
            className="month"
            tabIndex={0}
            role="img"
            aria-label={m + ' revenue ' + fmt(series[0][j]) + ' profit ' + fmt(series[1][j])}
            onFocus={() => set(j)}
            onBlur={() => set(null)}
            key={m}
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
          Revenue <span className="num">{fmt(series[0][hover])}</span>
          <br />
          Profit <span className="num">{fmt(series[1][hover])}</span>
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
      <b>{monthly ? 'No sales in this year' : 'No category data yet'}</b>
      <span>
        {monthly ? 'Record a sale to see monthly trends.' : 'Add an item to compare categories.'}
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
  return <span className={'badge ' + cls}>{item.status}</span>
}

export function Dashboard({
  r,
  add,
  manage,
  select,
}: {
  r: Report
  add: () => void
  manage: (s: Scope) => void
  select: (id: string) => void
}) {
  const fmt = (n: number) => money(n, r.currency)
  const nowStr = today()
  const current = nowStr.slice(0, 4)
  const currentMonth = Math.max(0, Math.min(11, Number(nowStr.slice(5, 7)) - 1))
  const years = useMemo(
    () => [...new Set([current, ...[...r.months.keys()].map((k) => k.slice(0, 4))])].sort().reverse(),
    [current, r.months],
  )
  const [choice, set] = useState('')
  const soldYears = useMemo(() => new Set([...r.months].filter(([, m]) => m.sold).map(([k]) => k.slice(0, 4))), [r.months])
  const year = years.includes(choice)
    ? choice
    : soldYears.has(current)
      ? current
      : years.find((y) => soldYears.has(y)) || current
  const hasMonthlySales = useMemo(
    () => soldYears.has(year),
    [soldYears, year],
  )
  const remaining = useMemo(() => estimate(r), [r])
  const top = useMemo(
    () =>
      r.items
        .filter((i) => i.sold)
        .sort((a, b) => b.profit - a.profit)
        .slice(0, 5),
    [r.items],
  )
  const counts = (n: number) =>
    Math.abs(n) > 999999
      ? n.toLocaleString('en', { notation: 'compact', maximumFractionDigits: 1 })
      : n.toLocaleString('en')
  const cards = [
    [
      'Total Spent',
      fmt(r.spent),
      ShoppingBag,
      'slate',
      'Purchases including shipping, extras, and on-the-way batches',
      '',
      undefined,
    ],
    [r.legacy ? 'Total Sold For' : 'Earned Revenue', fmt(r.revenue), Coins, 'purple', 'Revenue earned on fulfilled units before fees', '', undefined],
    [
      'Profit So Far',
      fmt(r.profit),
      TrendingUp,
      'green',
      'Revenue less fees and cost of goods sold',
      '',
      undefined,
    ],
    [
      'Net Cash',
      fmt(r.net),
      Wallet,
      'slate',
      'Cash collected after refunds, less paid selling fees and total spent',
      '',
      undefined,
    ],
    ['Profit Margin', percent(r.margin), Percent, 'green', 'Profit divided by gross sales', '', undefined],
    [
      'Stock Value Left',
      fmt(r.stock),
      Boxes,
      'purple',
      r.inTransitValue > 0
        ? `Delivered stock at weighted cost · +${fmt(r.inTransitValue)} on the way`
        : 'Remaining delivered inventory at weighted cost',
      r.inTransitValue > 0 ? `+${fmt(r.inTransitValue)} on the way` : '',
      r.inTransitValue > 0 ? () => manage({ onTheWay: true }) : undefined,
    ],
    [
      'Sold | Available',
      counts(r.sold),
      PackageCheck,
      'blue',
      r.onTheWay > 0
        ? `Units sold and delivered stock left · +${r.onTheWay} on the way`
        : 'Units sold and remaining across all items',
      r.onTheWay > 0 ? `+${counts(r.onTheWay)} on the way` : '',
      r.onTheWay > 0 ? () => manage({ onTheWay: true }) : undefined,
    ],
    [
      'Stock Alerts',
      String(r.alerts.length),
      TriangleAlert,
      'orange',
      'Low stock, sold out and oversold items',
      '',
      r.alerts.length > 0 ? () => manage({ alerts: true }) : undefined,
    ],
  ] as const
  const rawMetricValues = [r.spent, r.revenue, r.profit, r.net, 0, r.stock]
  const hasRow2Sub = r.inTransitValue > 0 || r.onTheWay > 0

  return (
    <div className="stack">
      {(r.reserved > 0 || r.due > 0) && <p className="policy">
        {r.physical} on hand · {r.ready} held here · {r.reserved - r.ready} reserved incoming · {fmt(r.advance)} advances · {fmt(r.due)} due
      </p>}
      {!r.items.length && (
        <section className="welcome">
          <div>
            <h2>Start tracking your inventory</h2>
            <p>Add your first item to track purchases, incoming hauls, sales, and profit in one place.</p>
            <button className="primary" onClick={add}>
              <Plus /> Add your first item
            </button>
          </div>
          <img src={art} alt="" />
        </section>
      )}
      <div className="metrics">
        {cards.map(([name, value, Icon, tone, title, sub, onClick], k) => {
          const clickable = Boolean(onClick)
          return (
            <section
              title={title + ' · ' + (k === 6 ? r.sold + ' | ' + r.left : value)}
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
                <span>{name}</span>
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
                  <small className="metricSub num truncate">{sub}</small>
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
            <h3>Category Summary</h3>
          </div>
          {r.items.length > 0 && <Legend />}
          {r.items.length ? <Categories r={r} jump={manage} /> : <Empty />}
        </section>
        <section className="chart">
          <div className="chartHead">
            <h3>Monthly Performance</h3>
            <select aria-label="Chart year" value={year} onChange={(e) => set(e.target.value)}>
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
            Est. remaining sales{' '}
            <b className="num">{remaining.value === null ? '—' : fmt(remaining.value)}</b>
          </span>
          <small>
            {remaining.covered
              ? 'Based on past unit averages for ' + remaining.covered + ' delivered units, before fees.'
              : 'No priced stock remaining.'}{' '}
            {remaining.unpriced ? remaining.unpriced + ' units without sales history excluded.' : ''}
          </small>
        </section>
      )}
      <div className="pair lower">
        <section>
          <h3>
            <Trophy className="text-[var(--accent)]" size={18} />
            Top Items by Total Profit
          </h3>
          {!top.length && <p>Items will rank here after your first sale.</p>}
          {top.map((i, k) => (
            <button key={i.id} className="rank" onClick={() => select(i.id)}>
              <span className="order">{k + 1}</span>
              <b dir="auto" className="truncate">
                {i.name}
              </b>
              <small>{i.sold} sold</small>
              <strong className={'num ' + signed(i.profit)}>{fmt(i.profit)}</strong>
            </button>
          ))}
        </section>
        <section>
          <div className="flex items-center justify-between">
            <h3>
              <TriangleAlert className="attention" size={18} />
              Needs Attention
            </h3>
            {r.alerts.length > 5 && (
              <button className="link" onClick={() => manage({ alerts: true })}>
                View all <ArrowRight />
              </button>
            )}
          </div>
          {!r.alerts.length && !r.inTransitItems.length && (
            <p className="flex items-center gap-2">
              <CircleCheck size={17} className="positive" />
              No stock alerts
            </p>
          )}
          {r.alerts.slice(0, 5).map((i) => (
            <button key={i.id} className="rank" onClick={() => select(i.id)}>
              <b dir="auto" className="truncate">
                {i.name}
              </b>
              <small>{i.left} left</small>
              <Badge item={i} />
            </button>
          ))}
          {r.inTransitItems.length > 0 && (
            <button className="rank" onClick={() => manage({ onTheWay: true })}>
              <Truck size={15} className="text-[var(--blue)] shrink-0" />
              <b className="truncate">
                {r.onTheWay} units on the way ({r.inTransitBatches}{' '}
                {r.inTransitBatches === 1 ? 'shipment' : 'shipments'})
              </b>
              <small className="num">{fmt(r.inTransitValue)}</small>
              <span className="badge transit">On the Way</span>
            </button>
          )}
        </section>
      </div>
    </div>
  )
}
