import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import type { Lot } from '../types'
import { Empty, Money } from '../components/ui'
import { useToday } from '../components/pickers'
import { MonthGroup, StatusTag, Stub, groupByMonth } from '../components/agenda'
import { LotForm } from './LotForm'
import {
  lotCostEur, lotState, lotStatus, lotUnitCost, needsAttention, remainingQty, saleCalc, salesOf,
} from '../lib/calc'

type Filter = 'todo' | 'stock' | 'money' | 'done' | 'all'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'todo', label: 'Treba riešiť' },
  { value: 'stock', label: 'Nepredané' },
  { value: 'money', label: 'Čaká na peniaze' },
  { value: 'done', label: 'Hotové' },
  { value: 'all', label: 'Všetko' },
]

export default function InventoryPage() {
  const { data, eventById, contactById } = useStore()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const raw = params.get('f') as Filter | null
  const filter: Filter = raw && FILTERS.some((f) => f.value === raw) ? raw : 'todo'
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
        return { lot, ev, sales, state: lotState(lot, data.sales, ev, today), status: lotStatus(lot, data.sales, ev, today) }
      })
      .filter(({ sales, state, status }) => {
        switch (filter) {
          case 'todo': return needsAttention(status)
          case 'stock': return state === 'in_stock' || state === 'listed'
          case 'money': return sales.some((s) => !s.paid)
          case 'done': return !needsAttention(status)
          default: return true
        }
      })
      .filter(({ lot }) => !account || lot.account === account)
      .filter(({ lot, ev }) =>
        !ql ||
        [ev?.name, ev?.artist, ev?.venue, ev?.city, lot.account, lot.section, lot.order_number, lot.source, contactById(lot.puller_id)?.name, lot.notes]
          .join(' ').toLowerCase().includes(ql),
      )
  }, [data, filter, q, account, today, eventById, contactById])

  const groups = groupByMonth(rows, (r) => r.ev?.event_date, filter === 'done')
  const accounts = [...new Set(data.lots.map((l) => l.account).filter(Boolean) as string[])].sort()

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
        <button className="btn primary" onClick={() => setEdit('new')}>Pridať nákup</button>
      </div>
      <div className="segmented" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            role="tab"
            aria-selected={filter === f.value}
            className={filter === f.value ? 'on' : ''}
            onClick={() => { params.set('f', f.value); setParams(params, { replace: true }) }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <input className="search" type="search" placeholder="Hľadať podujatie, účet, sekciu…" value={q} onChange={(e) => setQ(e.target.value)} />
        {accounts.length > 1 && (
          <select value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Účet">
            <option value="">Všetky účty</option>
            {accounts.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        )}
      </div>

      {rows.length === 0 ? (
        <Empty>
          {filter === 'todo' ? 'Nič netreba riešiť. ' : 'Nič tu nie je. '}
          <button className="link accent" onClick={() => setEdit('new')}>Pridať nákup</button>
        </Empty>
      ) : (
        groups.map((g) => {
          const stockCost = g.items.reduce((a, r) => (r.state === 'in_stock' || r.state === 'listed' ? a + lotUnitCost(r.lot) * remainingQty(r.lot, data.sales) : a), 0)
          return (
            <MonthGroup key={g.key} label={g.label} aside={stockCost > 0 ? <>na sklade <Money value={stockCost} /></> : undefined}>
              {g.items.map(({ lot, ev, sales, status }) => {
                const rem = remainingQty(lot, data.sales)
                const profit = sales.reduce((a, s) => a + saleCalc(s, lot).profit, 0)
                const puller = contactById(lot.puller_id)
                const where = [ev?.venue, ev?.city].filter(Boolean).join(', ')
                const seat = [lot.section && `sekcia ${lot.section}`, lot.row && `rad ${lot.row}`].filter(Boolean).join(', ')
                return (
                  <button key={lot.id} className="row" onClick={() => setEdit(lot)}>
                    <Stub date={ev?.event_date} today={today} />
                    <span className="row-main">
                      <span className="row-title">{ev?.name ?? 'Bez podujatia'}</span>
                      <span className="row-sub">
                        <span>{lot.quantity > 1 ? `${rem} z ${lot.quantity} ks` : rem ? '1 ks' : 'predané'}</span>
                        {where && <span>{where}</span>}
                        {seat && <span>{seat}</span>}
                      </span>
                      {(lot.account || puller) && (
                        <span className="row-sub dim">
                          {puller && <span className="who">kúpil {puller.name}</span>}
                          {lot.account && <span className="acct">{lot.account}</span>}
                        </span>
                      )}
                    </span>
                    <span className="row-end">
                      {sales.length ? (
                        <span className="amount"><Money value={profit} signed /><small>zisk</small></span>
                      ) : (
                        <span className="amount"><Money value={lotCostEur(lot)} /><small>nákup</small></span>
                      )}
                      <StatusTag status={status} />
                    </span>
                  </button>
                )
              })}
            </MonthGroup>
          )
        })
      )}
      {(edit || openLot) && <LotForm lot={edit === 'new' ? undefined : (edit ?? openLot)} onClose={close} />}
    </div>
  )
}
