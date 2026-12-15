import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import type { Lot } from '../types'
import { Badge, Empty, Money } from '../components/ui'
import { useToday } from '../components/pickers'
import { LotForm } from './LotForm'
import { TICKET_TYPES } from './LotForm'
import {
  LOT_STATE_LABEL, fmtDate, fmtMoney, lotCostEur, lotState, pullerOutstanding, remainingQty, saleCalc, salesOf, type LotState,
} from '../lib/calc'

type Filter = 'active' | 'in_stock' | 'listed' | 'sold' | 'unpaid' | 'undelivered' | 'pulls' | 'expired' | 'cancelled' | 'all'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'active', label: 'Aktívne' },
  { value: 'in_stock', label: 'Na sklade' },
  { value: 'listed', label: 'V ponuke' },
  { value: 'sold', label: 'Predané' },
  { value: 'undelivered', label: 'Nedoručené' },
  { value: 'unpaid', label: 'Čaká na výplatu' },
  { value: 'pulls', label: 'Pully pre mňa' },
  { value: 'expired', label: 'Prepadnuté' },
  { value: 'cancelled', label: 'Zrušené' },
  { value: 'all', label: 'Všetko' },
]

const STATE_TONE: Record<LotState, 'neutral' | 'green' | 'red' | 'amber' | 'blue' | 'violet'> = {
  in_stock: 'blue',
  listed: 'violet',
  sold: 'green',
  cancelled: 'neutral',
  expired: 'red',
}

export default function InventoryPage() {
  const { data, eventById, contactById } = useStore()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const filter = (params.get('f') as Filter) || 'active'
  const [q, setQ] = useState('')
  const [account, setAccount] = useState('')
  const [edit, setEdit] = useState<Lot | 'new' | null>(null)
  const openId = params.get('lot')
  const openLot = openId ? data.lots.find((l) => l.id === openId) : undefined

  const rows = useMemo(() => {
    const ql = q.toLowerCase()
    return data.lots
      .map((lot) => {
        const ev = eventById(lot.event_id)
        const sales = salesOf(lot.id, data.sales)
        return { lot, ev, sales, state: lotState(lot, data.sales, ev, today) }
      })
      .filter(({ lot, sales, state }) => {
        switch (filter) {
          case 'active': return state === 'in_stock' || state === 'listed' || sales.some((s) => !s.delivered || !s.paid)
          case 'in_stock': return state === 'in_stock'
          case 'listed': return state === 'listed'
          case 'sold': return sales.length > 0
          case 'undelivered': return sales.some((s) => !s.delivered)
          case 'unpaid': return sales.some((s) => !s.paid)
          case 'pulls': return !!lot.puller_id
          case 'expired': return state === 'expired'
          case 'cancelled': return state === 'cancelled'
          default: return true
        }
      })
      .filter(({ lot }) => !account || lot.account === account)
      .filter(({ lot, ev }) =>
        !ql ||
        [ev?.name, ev?.artist, ev?.venue, ev?.city, lot.account, lot.section, lot.order_number, lot.source, contactById(lot.puller_id)?.name, lot.notes]
          .join(' ').toLowerCase().includes(ql),
      )
      .sort((a, b) => {
        const da = a.ev?.event_date ?? '9999'
        const db = b.ev?.event_date ?? '9999'
        return filter === 'sold' || filter === 'expired' || filter === 'cancelled' ? db.localeCompare(da) : da.localeCompare(db)
      })
  }, [data, filter, q, account, today, eventById, contactById])

  const accounts = [...new Set(data.lots.map((l) => l.account).filter(Boolean) as string[])].sort()
  const totals = rows.reduce(
    (a, r) => {
      const rem = remainingQty(r.lot, data.sales)
      a.tickets += rem
      a.cost += r.state === 'in_stock' || r.state === 'listed' ? (lotCostEur(r.lot) / r.lot.quantity) * rem : 0
      return a
    },
    { tickets: 0, cost: 0 },
  )

  const close = () => {
    setEdit(null)
    if (openId) {
      params.delete('lot')
      setParams(params, { replace: true })
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Vstupenky</h1>
        <button className="btn primary" onClick={() => setEdit('new')}>+ Nákup</button>
      </div>
      <div className="chips">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            className={`chip ${filter === f.value ? 'on' : ''}`}
            onClick={() => { params.set('f', f.value); setParams(params, { replace: true }) }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Hľadať (podujatie, účet, sekcia, objednávka…)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={account} onChange={(e) => setAccount(e.target.value)}>
          <option value="">Všetky účty</option>
          {accounts.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <p className="muted small">{rows.length} položiek · na sklade {totals.tickets} ks za <Money value={totals.cost} /></p>

      {rows.length === 0 ? (
        <Empty>Nič tu nie je. Pridaj nákup cez „+ Nákup“.</Empty>
      ) : (
        <div className="cards">
          {rows.map(({ lot, ev, sales, state }) => {
            const rem = remainingQty(lot, data.sales)
            const profit = sales.reduce((a, s) => a + saleCalc(s, lot).profit, 0)
            const puller = contactById(lot.puller_id)
            const owed = pullerOutstanding(lot, data.sales)
            return (
              <button key={lot.id} className="card lot-card" onClick={() => setEdit(lot)}>
                <div className="lot-top">
                  <div>
                    <div className="lot-title">{ev?.name ?? 'Bez podujatia'}</div>
                    <div className="muted small">
                      {fmtDate(ev?.event_date)}{ev?.venue ? ` · ${ev.venue}` : ''}{ev?.city ? `, ${ev.city}` : ''}
                    </div>
                  </div>
                  <Badge tone={STATE_TONE[state]}>{LOT_STATE_LABEL[state]}</Badge>
                </div>
                <div className="lot-meta">
                  <span><strong>{rem}</strong>/{lot.quantity} ks</span>
                  {(lot.section || lot.row) && <span>{[lot.section && `sek. ${lot.section}`, lot.row && `rad ${lot.row}`, lot.seats && `m. ${lot.seats}`].filter(Boolean).join(', ')}</span>}
                  <span>náklad {fmtMoney(lot.purchase_price, lot.currency)}{lot.pull_fee ? ` + ${fmtMoney(lot.pull_fee)}` : ''}</span>
                  {lot.ticket_type && <span>{TICKET_TYPES.find((t) => t.value === lot.ticket_type)?.label.split(' ')[0]}</span>}
                  {lot.status === 'listed' && lot.list_price ? <span>ponuka {fmtMoney(lot.list_price, lot.currency)}/ks</span> : null}
                </div>
                {lot.account && <div className="small mono">📧 {lot.account}</div>}
                {puller && (
                  <div className="small">
                    <Badge tone="violet">Pull: {puller.name}</Badge>{' '}
                    {!lot.pull_received && <Badge tone="amber">lístky neposlal</Badge>}{' '}
                    {owed > 0.004 && <Badge tone="red">dlžím <Money value={owed} /></Badge>}
                    {lot.pull_settled && <Badge tone="green">vyrovnané</Badge>}
                  </div>
                )}
                {sales.length > 0 && (
                  <div className="lot-sales">
                    {sales.map((s) => (
                      <div key={s.id} className="small">
                        {s.quantity} ks · {s.platform ?? 'predaj'} · {fmtMoney(s.payout, s.currency)}{' '}
                        {s.delivered ? <Badge tone="green">doručené</Badge> : <Badge tone="amber">nedoručené</Badge>}{' '}
                        {s.paid ? <Badge tone="green">vyplatené</Badge> : <Badge tone="amber">čaká na výplatu</Badge>}
                      </div>
                    ))}
                    <div className="small">Zisk: <Money value={profit} signed /></div>
                  </div>
                )}
              </button>
            )
          })}
        </div>
      )}
      {(edit || openLot) && (
        <LotForm lot={edit === 'new' ? undefined : (edit ?? openLot)} onClose={close} />
      )}
    </div>
  )
}
