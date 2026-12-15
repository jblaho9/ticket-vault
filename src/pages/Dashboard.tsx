import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { Empty, Money, Stat } from '../components/ui'
import { useToday } from '../components/pickers'
import { LotForm } from './LotForm'
import { TransactionForm } from './Finance'
import { PullForm } from './Pulls'
import { alerts, daysBetween, fmtDate, fmtMonth, ledger, lotState, monthlySummary, monthOf, overview, remainingQty } from '../lib/calc'

export default function Dashboard() {
  const { data } = useStore()
  const today = useToday()
  const nav = useNavigate()
  const [add, setAdd] = useState<'lot' | 'pull' | 'expense' | null>(null)

  const o = useMemo(() => overview(data, today), [data, today])
  const al = useMemo(() => alerts(data, today), [data, today])
  const months = useMemo(() => monthlySummary(ledger(data, today)), [data, today])
  const thisMonth = months.find((m) => m.month === monthOf(today))
  const lastMonth = months.find((m) => m.month < monthOf(today))

  const upcoming = data.events
    .filter((e) => e.event_date && e.event_date >= today)
    .map((e) => {
      const lots = data.lots.filter((l) => l.event_id === e.id)
      const rem = lots.reduce((a, l) => {
        const st = lotState(l, data.sales, e, today)
        return st === 'in_stock' || st === 'listed' ? a + remainingQty(l, data.sales) : a
      }, 0)
      return { e, rem, total: lots.reduce((a, l) => a + l.quantity, 0) }
    })
    .filter((x) => x.total > 0)
    .sort((a, b) => a.e.event_date!.localeCompare(b.e.event_date!))
    .slice(0, 8)

  return (
    <div className="page">
      <div className="page-head">
        <h1>Prehľad</h1>
        <div className="row-gap">
          <button className="btn primary" onClick={() => setAdd('lot')}>+ Nákup</button>
          <button className="btn" onClick={() => setAdd('pull')}>+ Pull</button>
          <button className="btn" onClick={() => setAdd('expense')}>+ Výdavok</button>
        </div>
      </div>

      <div className="stats">
        <Stat label={`Zisk – ${fmtMonth(monthOf(today))}`} value={<Money value={thisMonth?.net ?? 0} signed />} tone={(thisMonth?.net ?? 0) >= 0 ? 'pos' : 'neg'}
          sub={lastMonth ? <>{fmtMonth(lastMonth.month)}: <Money value={lastMonth.net} signed /></> : undefined} />
        <Stat label="Na sklade" value={<Money value={o.stockValue} />} sub={`${o.stockTickets} lístkov (nákupná cena)`} />
        <Stat label="Čaká na výplatu" value={<Money value={o.pendingPayouts} />} sub={`${o.unpaidSales} predajov`} />
        <Stat label="Klienti mi dlžia" value={<Money value={o.clientsOwe} />} sub="pully pre iných" />
        <Stat label="Dlžím pullerom" value={<Money value={o.owedToPullers} />} />
        <Stat label="Nedoručené predaje" value={o.undelivered} />
      </div>

      <div className="two-col">
        <section>
          <h2>Upozornenia</h2>
          {al.length === 0 ? <Empty>Všetko v poriadku 👌</Empty> : (
            <ul className="alerts">
              {al.slice(0, 30).map((a, i) => (
                <li key={i} className={`alert ${a.level}`}>
                  <button className="link" onClick={() => nav(a.lotId ? `/vstupenky?f=all&lot=${a.lotId}` : '/pully')}>{a.text}</button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2>Najbližšie podujatia</h2>
          {upcoming.length === 0 ? <Empty>Žiadne nadchádzajúce podujatia so vstupenkami.</Empty> : (
            <ul className="upcoming">
              {upcoming.map(({ e, rem, total }) => {
                const d = daysBetween(today, e.event_date!)
                return (
                  <li key={e.id}>
                    <Link to="/vstupenky?f=active" className="upcoming-row">
                      <span className="upcoming-date">{fmtDate(e.event_date)}<span className="muted small"> · {d === 0 ? 'dnes' : `o ${d} d`}</span></span>
                      <span className="upcoming-name">{e.name}</span>
                      <span className={rem ? 'neg' : 'pos'}>{rem ? `${rem}/${total} nepredané` : 'všetko predané'}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="small"><Link to="/financie">Mesačný prehľad →</Link></p>
        </section>
      </div>

      {data.lots.length === 0 && data.pulls.length === 0 && (
        <div className="card welcome">
          <h2>Vitaj 👋</h2>
          <p>Začni pridaním prvého nákupu, alebo si naimportuj dáta zo starého programu v <Link to="/nastavenia">Nastaveniach</Link>.</p>
        </div>
      )}

      {add === 'lot' && <LotForm onClose={() => setAdd(null)} />}
      {add === 'pull' && <PullForm onClose={() => setAdd(null)} />}
      {add === 'expense' && <TransactionForm kind="expense" onClose={() => setAdd(null)} />}
    </div>
  )
}
