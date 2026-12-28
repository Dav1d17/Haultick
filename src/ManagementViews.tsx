import { tr } from './i18n'
import {
  Columns2, ReceiptText, Package, PackageCheck, PackageX, PackageMinus,
  Truck, CalendarClock, Hourglass, Wallet, RotateCcw, type LucideIcon,
} from 'lucide-react'
import type { Report } from './model'

const views = [
  ['Overview', Columns2],
  ['Sales', ReceiptText],
  ['Inventory', Package],
] as const
export type ManagementView = typeof views[number][0]

export function ManagementViews({ view, change }: {
  view: ManagementView
  change: (value: ManagementView) => void
}) {
  return <div className="managementViews" role="group" aria-label={tr("Management views")}>
    {views.map(([name, Icon]) =>
      <button key={name} aria-pressed={view === name} onClick={() => change(name)}>
        <Icon />{tr(name)}
      </button>)}
  </div>
}

export const stockFilters = [
  ['All products', Package, 'accent'],
  ['Low Stock', PackageMinus, 'orange'],
  ['Sold Out', PackageX, 'red'],
  ['Incoming', Truck, 'blue'],
  ['Overdue', CalendarClock, 'red'],
] as const

export const orderFilters = [
  ['All orders', ReceiptText, 'accent'],
  ['Ready to ship', PackageCheck, 'green'],
  ['Waiting for stock', Hourglass, 'orange'],
  ['Payment due', Wallet, 'blue'],
  ['Adjusted', RotateCcw, 'red'],
] as const
export type OrderFilter = typeof orderFilters[number][0]

export const orderMatches: Record<OrderFilter, (sale: Report['sales'][number]) => boolean> = {
  'All orders': () => true,
  'Ready to ship': s => s.ready > 0,
  'Waiting for stock': s => s.reserved > s.ready,
  'Payment due': s => s.due > 0,
  'Adjusted': s => !!s.returns?.length,
}

export function QuickFilters<T extends string>({ options, active, change, counts, label }: {
  options: readonly (readonly [T, LucideIcon, string])[]
  active: string
  change: (name: T) => void
  counts: Record<T, number>
  label: string
}) {
  return <div className="quickFilters" role="group" aria-label={label}>
    {options.map(([name, Icon, color]) =>
      <button key={name} aria-pressed={active === name} onClick={() => change(name)}>
        <span className="filterIcon" style={{ color: 'var(--' + color + ')' }}><Icon /></span>
        <span>{tr(name)}</span>
        <b className="num">{counts[name]}</b>
      </button>)}
  </div>
}
