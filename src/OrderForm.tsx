import { tr } from './i18n'
import { moneyInput } from './moneyInput'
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
      } catch { return warn(tr('Check the price and fees.')) }
      next.notes = String(form.get('notes'))
      next.channel = String(form.get('channel')).trim()
    }
    void commit({ ...data, sales: data.sales.map(s => s.id === id ? next : s),
      entriesSinceBackup: nextEntriesSinceBackup(data) }, tr('Order updated'))
  }
  return <form onSubmit={submit}>
    <bdi>{row.name}</bdi> · {sale.date} · {sale.qty}{tr(" for ")}{fmt(sale.total)}
    <section className="reviewBlock">
      <b>{row.fulfilled}{tr(" fulfilled · ")}{row.ready}{tr(" ready · ")}{row.reserved - row.ready}{tr(" waiting · ")}{row.cancelled}{tr(" cancelled")}</b>
      <p>{tr("Collected ")}{fmt(row.collected)} {order.paidDate && tr('· Paid ') + order.paidDate}{tr(" · Advance ")}{fmt(row.advance)}{tr(" · Due ")}{fmt(row.due)}</p>
      <p>{tr("Earned ")}{fmt(row.earned)}{tr(" · Fees ")}{fmt(row.earnedFees)}{tr(" · Cost ")}{fmt(row.cost)}{tr(" · Profit ")}{fmt(row.profit)}</p>
      {row.movements.map((m, k) => <p key={k}>{m.date} · {m.qty}{tr(" fulfilled · ")}{fmt(m.revenue)}{tr(" earned")}</p>)}
      {order.holds.map(h => <p key={h.batchId}>{tr("Original reservation · ")}{h.qty}{tr(" from batch ")}{h.batchId.slice(0, 8)}</p>)}
      {order.cancel && <p>{tr("Cancelled ")}{order.cancel.date}{tr(" · Repaid ")}{fmt(row.refund)}</p>}
    </section>
    <label>{tr("Order action")}
      <select required value={action} onChange={e => choose(e.target.value)}>
        <option value="">{tr("Choose an action")}</option>
        {!!row.ready && <option value="ship">{tr("Fulfill received units")}</option>}
        {!order.paidDate && (!row.cancelled || row.fulfilled > 0) && <option value="collect">{tr("Record full payment")}</option>}
        {!!row.reserved && <option value="cancel">{tr("Cancel remaining reservation")}</option>}
        <option value="edit">{tr("Correct order details")}</option>
      </select>
    </label>
    {action === 'edit' ? <div className="formGrid mt-3">
      <label>{tr("Original total")}<input {...moneyInput} name="total" required defaultValue={decimal(sale.total)} /></label>
      <label>{tr("Original fees")}<input {...moneyInput} name="fees" required defaultValue={decimal(sale.fees)} /></label>
      <label className="full">{tr("Channel")}<input dir="auto" name="channel" maxLength={120} defaultValue={sale.channel} /></label>
      <label className="full">{tr("Notes")}<textarea dir="auto" name="notes" maxLength={5000} defaultValue={sale.notes} /></label>
    </div> : action && <>
      <label className="mt-3">{tr("Effective date")}<input name="date" type="date" required min={action === 'collect' ? order.cancel?.date ?? sale.date : action === 'cancel'
        ? [sale.date, order.paidDate ?? '', order.shipments.at(-1)?.date ?? ''].sort().at(-1)
        : order.shipments.at(-1)?.date ?? sale.date} max={today()} defaultValue={today()} /></label>
      {action === 'ship' && <label className="mt-3">{tr("Units to fulfill")}<input name="qty" type="number" required min={1} max={row.ready} defaultValue={row.ready} /></label>}
      {action === 'collect' && <p>{tr("Record ")}{fmt(row.due)}{tr(" collected and ")}{fmt(row.cancelled ? row.earnedFees : sale.fees)}{tr(" in fees.")}</p>}
      {action === 'cancel' && <p>{tr("Release ")}{row.reserved}{tr(" units. ")}{order.paidDate
        ? tr('Confirm you repaid ') + fmt(row.advance) + tr(' and recovered ') + fmt(sale.fees - row.earnedFees) + tr(' in fees.')
        : tr('Only the fulfilled amount remains payable.')}{tr(" This records the adjustment locally.")}</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" onClick={close}>{tr("Cancel")}</button>
      <button className="primary" disabled={!action} type="submit">{action === 'cancel' ? tr('Confirm cancellation') : tr('Save changes')}</button>
    </footer>
  </form>
}
