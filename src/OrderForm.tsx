import { useState, type FormEvent } from 'react'
import { nextSequence } from './ledger'
import { decimal, money, nextEntriesSinceBackup, parseMoney, today, type Data, type Report } from './model'
import type { Commit } from './session'

export function OrderForm({ data, r, commit, close, id }: {
  data: Data; r: Report; commit: Commit; close: () => void; id: string
}) {
  const sale = data.sales.find(s => s.id === id)!
  const row = r.sales.find(s => s.id === id)!
  const order = sale.order!
  const [action, choose] = useState('')
  const [error, warn] = useState('')
  const fmt = (n: number) => money(n, data.currency)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!action) return
    const form = new FormData(e.currentTarget)
    const date = String(form.get('date'))
    const sequence = nextSequence(data)
    const next = { ...sale, order: { ...order } }
    if (action === 'ship') next.order.shipments = [...order.shipments,
      { qty: Number(form.get('qty')), date, sequence }]
    if (action === 'collect') {
      next.order.paidDate = date
      if (order.cancel) next.order.settledAfterCancel = true
    }
    if (action === 'cancel') next.order.cancel = { date, sequence }
    if (action === 'edit') {
      try {
        next.total = parseMoney(String(form.get('total')))
        next.fees = parseMoney(String(form.get('fees')))
      } catch { return warn('Check the price and fees.') }
      next.notes = String(form.get('notes'))
      next.channel = String(form.get('channel')).trim()
    }
    void commit({ ...data, sales: data.sales.map(s => s.id === id ? next : s),
      entriesSinceBackup: nextEntriesSinceBackup(data) }, 'Order updated')
  }
  return <form onSubmit={submit}>
    <bdi>{row.name}</bdi> · {sale.date} · {sale.qty} for {fmt(sale.total)}
    <section className="reviewBlock">
      <b>{row.fulfilled} fulfilled · {row.ready} ready · {row.reserved - row.ready} waiting · {row.cancelled} cancelled</b>
      <p>Collected {fmt(row.collected)} {order.paidDate && '· Paid ' + order.paidDate} · Advance {fmt(row.advance)} · Due {fmt(row.due)}</p>
      <p>Earned {fmt(row.earned)} · Fees {fmt(row.earnedFees)} · Cost {fmt(row.cost)} · Profit {fmt(row.profit)}</p>
      {row.movements.map((m, k) => <p key={k}>{m.date} · {m.qty} fulfilled · {fmt(m.revenue)} earned</p>)}
      {order.holds.map(h => <p key={h.batchId}>Original reservation · {h.qty} from batch {h.batchId.slice(0, 8)}</p>)}
      {order.cancel && <p>Cancelled {order.cancel.date} · Repaid {fmt(row.refund)}</p>}
    </section>
    <label>Order action
      <select required value={action} onChange={e => choose(e.target.value)}>
        <option value="">Choose an action</option>
        {!!row.ready && <option value="ship">Fulfill received units</option>}
        {!order.paidDate && (!row.cancelled || row.fulfilled > 0) && <option value="collect">Record full payment</option>}
        {!!row.reserved && <option value="cancel">Cancel remaining reservation</option>}
        <option value="edit">Correct order details</option>
      </select>
    </label>
    {action === 'edit' ? <div className="formGrid mt-3">
      <label>Original total<input name="total" required defaultValue={decimal(sale.total)} /></label>
      <label>Original fees<input name="fees" required defaultValue={decimal(sale.fees)} /></label>
      <label className="full">Channel<input dir="auto" name="channel" maxLength={120} defaultValue={sale.channel} /></label>
      <label className="full">Notes<textarea dir="auto" name="notes" maxLength={5000} defaultValue={sale.notes} /></label>
    </div> : action && <>
      <label className="mt-3">Effective date<input name="date" type="date" required min={action === 'collect' ? order.cancel?.date ?? sale.date : action === 'cancel'
        ? [sale.date, order.paidDate ?? '', order.shipments.at(-1)?.date ?? ''].sort().at(-1)
        : order.shipments.at(-1)?.date ?? sale.date} max={today()} defaultValue={today()} /></label>
      {action === 'ship' && <label className="mt-3">Units to fulfill<input name="qty" type="number" required min={1} max={row.ready} defaultValue={row.ready} /></label>}
      {action === 'collect' && <p>Record {fmt(row.due)} collected and {fmt(row.cancelled ? row.earnedFees : sale.fees)} in fees.</p>}
      {action === 'cancel' && <p>Release {row.reserved} units. {order.paidDate
        ? 'Confirm you repaid ' + fmt(row.advance) + ' and recovered ' + fmt(sale.fees - row.earnedFees) + ' in fees.'
        : 'Only the fulfilled amount remains payable.'} This records the adjustment locally.</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" onClick={close}>Cancel</button>
      <button className="primary" disabled={!action} type="submit">{action === 'cancel' ? 'Confirm cancellation' : 'Save changes'}</button>
    </footer>
  </form>
}
