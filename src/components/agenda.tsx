import type { ReactNode } from 'react'
import { daysBetween, todayISO, type Status } from '../lib/calc'

const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'máj', 'jún', 'júl', 'aug', 'sep', 'okt', 'nov', 'dec']
const MONTH_LONG = ['Január', 'Február', 'Marec', 'Apríl', 'Máj', 'Jún', 'Júl', 'August', 'September', 'Október', 'November', 'December']
const WEEKDAY = ['ne', 'po', 'ut', 'st', 'št', 'pi', 'so']

/** Ticket-stub date: big day, month and weekday, with a perforated edge. */
export function Stub({ date, today = todayISO() }: { date: string | null | undefined; today?: string }) {
  if (!date) return <div className="stub empty"><span className="stub-day">?</span><span className="stub-month">bez dátumu</span></div>
  const [y, m, d] = date.split('-').map(Number)
  const wd = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  const days = daysBetween(today, date)
  const cls = days < 0 ? 'past' : days <= 7 ? 'soon' : ''
  return (
    <div className={`stub ${cls}`} title={days === 0 ? 'dnes' : days > 0 ? `o ${days} dní` : `pred ${-days} dňami`}>
      <span className="stub-day">{d}</span>
      <span className="stub-month">{MONTH_SHORT[m - 1]} {wd}</span>
    </div>
  )
}

export function StatusTag({ status }: { status: Status }) {
  return <span className={`status ${status.tone}`}>{status.label}</span>
}

/** Groups items by event month ("Február 2027"); undated items go last. */
export function groupByMonth<T>(items: T[], dateOf: (t: T) => string | null | undefined, desc = false) {
  const map = new Map<string, T[]>()
  for (const it of items) {
    const k = dateOf(it)?.slice(0, 7) ?? ''
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(it)
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : desc ? b.localeCompare(a) : a.localeCompare(b)))
    .map(([key, list]) => ({ key, label: key ? `${MONTH_LONG[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}` : 'Bez dátumu', items: list }))
}

export function MonthGroup({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="month">
      <header className="month-head">
        <h2>{label}</h2>
        {aside && <span className="month-aside">{aside}</span>}
      </header>
      <div className="rows">{children}</div>
    </section>
  )
}

export function daysLabel(date: string | null | undefined, today = todayISO()) {
  if (!date) return ''
  const d = daysBetween(today, date)
  if (d === 0) return 'dnes'
  if (d === 1) return 'zajtra'
  if (d > 0) return `o ${d} dní`
  return `pred ${-d} d`
}
