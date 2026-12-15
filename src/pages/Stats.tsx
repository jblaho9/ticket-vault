import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { Empty, Money, Stat } from '../components/ui'
import { saleCalc, statsBy, todayISO, type GroupStat } from '../lib/calc'
import type { Data } from '../types'

type Dim = 'category' | 'platform' | 'artist' | 'source' | 'account' | 'month'

const DIMS: { value: Dim; label: string }[] = [
  { value: 'category', label: 'Kategória' },
  { value: 'platform', label: 'Predajná platforma' },
  { value: 'artist', label: 'Podujatie / umelec' },
  { value: 'source', label: 'Kde kúpené' },
  { value: 'account', label: 'Nákupný účet' },
  { value: 'month', label: 'Mesiac predaja' },
]

export default function StatsPage() {
  const { data, contactById } = useStore()
  const [dim, setDim] = useState<Dim>('category')
  const [year, setYear] = useState<string>('all')

  const filtered: Data = useMemo(() => {
    if (year === 'all') return data
    return { ...data, sales: data.sales.filter((s) => (s.sale_date ?? s.created_at ?? '').startsWith(year)) }
  }, [data, year])

  const rows = useMemo(
    () =>
      statsBy(filtered, (s, lot, ev) => {
        switch (dim) {
          case 'category': return ev?.category ?? ''
          case 'platform': return s.platform ?? ''
          case 'artist': return ev?.artist || ev?.name || ''
          case 'source': return lot?.source ?? ''
          case 'account': return lot?.puller_id ? `Pull: ${contactById(lot.puller_id)?.name ?? '?'}` : (lot?.account ?? '')
          case 'month': return (s.sale_date ?? '').slice(0, 7)
        }
      }),
    [filtered, dim, contactById],
  )
  if (dim === 'month') rows.sort((a, b) => b.key.localeCompare(a.key))

  const lots = new Map(data.lots.map((l) => [l.id, l]))
  const totals = filtered.sales.reduce(
    (a, s) => {
      const c = saleCalc(s, lots.get(s.lot_id))
      a.revenue += c.payoutEur
      a.cost += c.cost
      a.profit += c.profit
      a.tickets += s.quantity
      return a
    },
    { revenue: 0, cost: 0, profit: 0, tickets: 0 },
  )
  const years = [...new Set(data.sales.map((s) => (s.sale_date ?? '').slice(0, 4)).filter(Boolean))].sort().reverse()
  const all = statsBy(filtered, () => 'x')[0] as GroupStat | undefined

  return (
    <div className="page">
      <div className="page-head"><h1>Štatistiky</h1></div>
      <div className="toolbar">
        <select value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="all">Celé obdobie</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
          {!years.includes(todayISO().slice(0, 4)) && <option value={todayISO().slice(0, 4)}>{todayISO().slice(0, 4)}</option>}
        </select>
      </div>
      <div className="stats">
        <Stat label="Predané lístky" value={totals.tickets} />
        <Stat label="Výplaty spolu" value={<Money value={totals.revenue} />} />
        <Stat label="Zisk z predajov" value={<Money value={totals.profit} signed />} tone={totals.profit >= 0 ? 'pos' : 'neg'} />
        <Stat label="ROI" value={totals.cost > 0 ? `${((totals.profit / totals.cost) * 100).toFixed(1)} %` : '—'} sub="zisk / náklad" />
        <Stat label="Priem. čas predaja" value={all?.avgDaysToSell != null ? `${all.avgDaysToSell.toFixed(0)} dní` : '—'} sub="od nákupu po predaj" />
      </div>

      <div className="chips">
        {DIMS.map((d) => (
          <button key={d.value} className={`chip ${dim === d.value ? 'on' : ''}`} onClick={() => setDim(d.value)}>{d.label}</button>
        ))}
      </div>

      {rows.length === 0 ? <Empty>Zatiaľ žiadne predaje.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{DIMS.find((d) => d.value === dim)?.label}</th><th className="num">Predaje</th><th className="num">Lístky</th><th className="num">Výplaty</th><th className="num">Zisk</th><th className="num">Zisk / lístok</th><th className="num">ROI</th><th className="num">Dni do predaja</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const cost = r.revenue - r.profit
                return (
                  <tr key={r.key}>
                    <td><strong>{r.key}</strong></td>
                    <td className="num">{r.sales}</td>
                    <td className="num">{r.tickets}</td>
                    <td className="num"><Money value={r.revenue} /></td>
                    <td className="num"><Money value={r.profit} signed /></td>
                    <td className="num"><Money value={r.tickets ? r.profit / r.tickets : 0} signed /></td>
                    <td className="num">{cost > 0 ? `${((r.profit / cost) * 100).toFixed(0)} %` : '—'}</td>
                    <td className="num">{r.avgDaysToSell != null ? r.avgDaysToSell.toFixed(0) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Štatistiky rátajú len predaje. Pully pre iných, ostatné výdavky a straty sú vo Financiách.</p>
    </div>
  )
}
