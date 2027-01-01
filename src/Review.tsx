import { saleCount } from './saleGroup'
import { tr } from './i18n'
import { useEffect, useRef, type ReactNode } from 'react'
import { money, type Data, type Report } from './model'

export function count(n: number, word: string, plural = word + 's') {
  return n + ' ' + tr(n === 1 ? word : plural)
}

export type Question = { title: string; content: ReactNode; accept: string; cancel?: string; informational?: boolean }
export type Ask = (question: Question) => Promise<boolean>

export function Review({ question, answer }: { question: Question; answer: (yes: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const origin = document.activeElement as HTMLElement | null
    dialog.showModal()
    dialog.querySelector('button')?.focus({ preventScroll: true })
    return () => {
      dialog.close()
      origin?.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} aria-label={question.title} className="review"
    onCancel={e => { e.preventDefault(); answer(false) }}>
    <h2 className="modalHeader">{question.title}</h2>
    <div className="modalBody scroll">{question.content}</div>
    <footer>
      {!question.informational && <button onClick={() => answer(false)}>{question.cancel ?? tr('Cancel')}</button>}
      <button className="primary" onClick={() => answer(true)}>{question.accept}</button>
    </footer>
  </dialog>
}

export function BackupSummary({ data, label }: { data: Data; label: string }) {
  const dates = [
    ...data.items.flatMap(i => i.batches.flatMap(b =>
      [b.date, b.deliveredDate, ...(b.partial ?? []).map(p => p.date)])),
    ...data.sales.flatMap(s => [s.date, ...(s.returns ?? []).map(a => a.date), s.order?.paidDate, s.order?.cancel?.date,
      ...(s.order?.shipments ?? []).map(p => p.date)]),
  ].filter(Boolean).sort()
  return <section className="reviewBlock">
    <b>{label} · {count(data.items.length, 'item')} · {count(saleCount(data.sales), 'sale')}</b>
    <p>{dates.length ? dates[0] + ' – ' + dates.at(-1) : tr('No transactions')}</p>
    <p>{tr("Format ")}{data.schemaVersion} · {count(data.sales.reduce((n,s) => n + (s.returns?.length ?? 0),0),'adjustment')}</p>
    <p>{data.currency} · {tr(data.theme)}{tr(" theme · Low stock at ")}{data.low} · {count(data.categories.length, 'category', 'categories')}
      {' · '}{tr("Launch checks ")}{!data.autoCheckUpdates ? tr('off') : tr('on')}
      {' · '}{data.schemaVersion === 3 || data.legacyCosting ? tr('Legacy average') : tr('Moving average')}</p>
  </section>
}

export function changes(before: Report, after: Report) {
  const next = new Map(after.sales.map(s => [s.id, s]))
  const affected = before.sales.filter(s => {
    const row = next.get(s.id)
    return !row || row.writeOff !== s.writeOff || row.returned !== s.returned || (!!row.returns && (row.earned !== s.earned || row.earnedFees !== s.earnedFees)) || row.itemId !== s.itemId || row.date !== s.date ||
      row.total !== s.total || row.fees !== s.fees || row.qty !== s.qty ||
      s.movements.some((m, index) => {
        const n = row.movements[index]
        return !n || n.date !== m.date || n.cogs !== m.cogs || n.revenue !== m.revenue ||
          n.qty !== m.qty || n.fees !== m.fees
      })
  })
  const months = [...new Set([...before.months.keys(), ...after.months.keys()])].sort()
    .filter(k => {
      const a = before.months.get(k), b = after.months.get(k)
      return (a?.profit ?? 0) !== (b?.profit ?? 0) || (a?.cogs ?? 0) !== (b?.cogs ?? 0)
    })
  return { affected, months }
}

export function Impact({ before, after }: { before: Report; after: Report }) {
  const { affected, months } = changes(before, after)
  const fmt = (n: number) => money(n, before.currency)
  const rows = [
    ['Spend', fmt(before.spent), fmt(after.spent)],
    ['Purchased', before.totalBought, after.totalBought],
    ['Net units', before.sold, after.sold],
    ['Write-offs', fmt(before.writeOff), fmt(after.writeOff)],
    ['Available', before.left, after.left],
    ['Stock', fmt(before.stock), fmt(after.stock)],
    ['In transit', fmt(before.inTransitValue), fmt(after.inTransitValue)],
    ['Net cash', fmt(before.net), fmt(after.net)],
    ['COGS', fmt(before.cogs), fmt(after.cogs)],
    ['Profit', fmt(before.profit), fmt(after.profit)],
    ...months.map(m => [m + tr(' profit'), fmt(before.months.get(m)?.profit ?? 0), fmt(after.months.get(m)?.profit ?? 0)]),
  ]
  const sales = new Map(after.sales.map(s => [s.id, s]))
  return <>
    <p>{count(affected.length, 'existing sale')}{tr(" affected · ")}{count(months.length, 'month')}{tr(" with changed profit or cost")}</p>
    <table><thead><tr><th>{tr("Measure")}</th><th>{tr("Current")}</th><th>{tr("Proposed")}</th></tr></thead>
      <tbody>{rows.map(([label, a, b]) => <tr key={label}><td>{tr(String(label))}</td><td>{a}</td><td>{b}</td></tr>)}</tbody>
    </table>
    {affected.map(s => {
      const next = sales.get(s.id)
      return <div key={s.id} className="reviewBlock">
        <bdi>{s.name}</bdi> · {s.date} · {count(s.qty, 'unit')}
        <p>{next ? tr('COGS ') + fmt(s.cogs) + ' → ' + fmt(next.cogs) + tr(' · Profit ') +
          fmt(s.profit) + ' → ' + fmt(next.profit) : tr('Remove sale')}</p>
        {!!next?.reserved && <p>{next.reserved}{tr(" reserved · ")}{fmt(next.advance)}{tr(" advance")}</p>}
      </div>
    })}
  </>
}

export function backupError(error: unknown) {
  const detail = String(error).match(/(?:Backup is \d+ bytes\.|Invalid backup\.|Unsupported data version\.|Backup verification failed\.|Backup changed while reading\.).*/)?.[0]
  return tr(detail || 'Check free space and file permissions. Choose a folder outside the app data folder.')
}
