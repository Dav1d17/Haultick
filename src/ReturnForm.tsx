import { tr } from './i18n'
import { moneyInput } from './moneyInput'
import { useState, type FormEvent } from 'react'
import { calculate, decimal, id, money, nextEntriesSinceBackup, parseMoney, today, validate, type Data, type Report } from './model'
import { nextSequence } from './ledger'
import { Impact, type Ask } from './Review'
import type { Commit } from './session'

export function ReturnForm({data,r,saleId,ask,commit,close}: {
  data:Data; r:Report; saleId:string; ask:Ask; commit:Commit; close:()=>void
}) {
  const s = r.sales.find(s => s.id === saleId)!
  const fmt = (n:number) => money(n,data.currency)
  const [correct,setCorrect] = useState(false)
  const [error,setError] = useState('')
  const latest = correct ? s.returns?.at(-1) : undefined
  const remaining = s.fulfilled - s.returned + (latest?.qty ?? 0)
  const [kind,setKind] = useState(remaining ? 'sellable' : 'refund')
  const blocked = s.reserved || !s.fulfilled || (s.order && !s.order.paidDate)
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    try {
      const a = {
        id:latest?.id ?? id(), sequence:latest?.sequence ?? nextSequence(data),
        offset:s.returned - (latest?.qty ?? 0), date:String(f.get('date')),
        qty: Number(f.get('qty')), disposition:kind as 'sellable'|'damaged'|'refund',
        credit:parseMoney(String(f.get('credit'))), refund:parseMoney(String(f.get('refund'))),
        reason:String(f.get('reason')).trim(),
      }
      const prior = s.returns ?? []
      const returns = [...(correct ? prior.slice(0,-1) : prior),a]
      const next = validate({...data,schemaVersion:data.schemaVersion === 6 ? 6 : 5,entriesSinceBackup:nextEntriesSinceBackup(data),
        sales:data.sales.map(row => row.id === saleId ? {...row,returns} : row)})
      const after = calculate(next)
      if (await ask({title:correct ? tr('Correct latest adjustment?') : tr('Record adjustment?'),accept:tr('Confirm adjustment'),
        content:<>
          <p><bdi>{s.name}</bdi>{tr(" · Order ")}{s.id} · {s.date}</p>
          {latest && <p>{tr("Replacing ")}{latest.date} · {latest.qty} {tr(latest.disposition)}{tr(" · Refund ")}{fmt(latest.refund)}{tr(" · Fee credit ")}{fmt(latest.credit)}</p>}
          <p>{a.date} · {a.qty} {tr(kind)}{tr(" · Refund ")}{fmt(a.refund)}{tr(" · Fee credit ")}{fmt(a.credit)}</p>
          <p>{tr("This records a repayment on that date. Haultick sends no money.")}</p>
          <Impact before={r} after={after}/>
        </>})) await commit(next,correct ? tr('Adjustment corrected') : tr('Adjustment recorded'))
    } catch (e) { setError(tr((e as Error).message)) }
  }
  return <form onSubmit={submit} data-state={String(correct)}>
    <p><bdi>{s.name}</bdi> · {s.date} · {s.qty}{tr(" for ")}{fmt(s.total)}{tr(" · Fees ")}{fmt(s.fees)}</p>
    {s.returns?.map(a => <div className="reviewBlock" key={a.id}>
      {a.date} · {a.qty} {tr(a.disposition)}{tr(" · Refund ")}{fmt(a.refund)}{tr(" · Fee credit ")}{fmt(a.credit)} · <bdi>{a.reason}</bdi>
    </div>)}
    {blocked ? <p>{tr("Complete or cancel reservations and record payment first. Only paid, fulfilled units can be returned.")}</p> : <>
      {s.returns && <button type="button" aria-pressed={correct} onClick={() => {
        setKind(correct ? (s.fulfilled > s.returned ? 'sellable' : 'refund') : s.returns!.at(-1)!.disposition)
        setCorrect(!correct)
        setError('')
      }}>{correct ? tr('Start a new adjustment') : tr('Correct latest adjustment')}</button>}
      <p>{remaining}{tr(" returnable · ")}{fmt(s.earned + (latest?.refund ?? 0))}{tr(" refundable · ")}{fmt(s.earnedFees + (latest?.credit ?? 0))}{tr(" fees recoverable")}</p>
      <p className="hint">{tr("Earliest fulfilled units first. Enter the actual refund and fee credit. Leave the credit at zero for retained fees.")}</p>
      <div className="formGrid" key={String(correct)}>
        <label>{tr("Return and repayment date")}<input name="date" type="date" required max={today()} defaultValue={latest?.date ?? today()}/></label>
        <label>{tr("Disposition")}<select value={kind} onChange={e => setKind(e.target.value)}>
          <option value="sellable">{tr("Restock sellable")}</option><option value="damaged">{tr("Write off damaged")}</option><option value="refund">{tr("Refund only")}</option>
        </select></label>
        {kind !== 'refund' && <label>{tr("Units")}<input type="number" name="qty" required min={1} max={remaining} defaultValue={latest?.qty || 1}/></label>}
        <label>{tr("Refund amount")}<input {...moneyInput} name="refund" required defaultValue={decimal(latest?.refund ?? 0)}/></label>
        <label>{tr("Fee credit")}<input {...moneyInput} name="credit" required defaultValue={decimal(latest?.credit ?? 0)}/></label>
        <label className="full">{tr("Reason (optional)")}<input dir="auto" name="reason" maxLength={500} defaultValue={latest?.reason}/></label>
      </div>
    </>}
    {error && <p role="alert" className="negative">{error}</p>}
    <footer><button type="button" onClick={close}>{tr("Cancel")}</button>
      {!blocked && <button className="primary">{tr("Review adjustment")}</button>}</footer>
  </form>
}
