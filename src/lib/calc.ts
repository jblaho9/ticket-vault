import type { Data, EventRow, Lot, Pull, Sale } from '../types'

export const round2 = (n: number) => Math.round(n * 100) / 100

export function todayISO(d = new Date()): string {
  const off = d.getTimezoneOffset()
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10)
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string): number {
  return Math.round(
    (new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 86400000,
  )
}

export const monthOf = (iso: string | null | undefined) => (iso ? iso.slice(0, 7) : '')

const dateOf = (iso: string | null | undefined, fallback?: string) =>
  iso || (fallback ? fallback.slice(0, 10) : todayISO())

// ---------- Lots ----------

/** Total cost of a lot in EUR: tickets + fee paid to a puller. */
export const lotCostEur = (lot: Lot) => lot.purchase_price * (lot.fx_rate || 1) + (lot.pull_fee || 0)

export const lotUnitCost = (lot: Lot) => (lot.quantity > 0 ? lotCostEur(lot) / lot.quantity : 0)

export function salesOf(lotId: string, sales: Sale[]) {
  return sales.filter((s) => s.lot_id === lotId)
}

export function soldQty(lot: Lot, sales: Sale[]) {
  return salesOf(lot.id, sales).reduce((a, s) => a + (s.quantity || 0), 0)
}

export function remainingQty(lot: Lot, sales: Sale[]) {
  if (lot.status === 'cancelled') return 0
  return Math.max(0, lot.quantity - soldQty(lot, sales))
}

export type LotState = 'in_stock' | 'listed' | 'sold' | 'cancelled' | 'expired'

export const LOT_STATE_LABEL: Record<LotState, string> = {
  in_stock: 'Na sklade',
  listed: 'V ponuke',
  sold: 'Predané',
  cancelled: 'Zrušené',
  expired: 'Prepadnuté',
}

export function lotState(lot: Lot, sales: Sale[], event: EventRow | undefined, today = todayISO()): LotState {
  if (lot.status === 'cancelled') return 'cancelled'
  const rem = remainingQty(lot, sales)
  if (rem === 0) return 'sold'
  if (event?.event_date && event.event_date < today) return 'expired'
  return lot.status === 'listed' ? 'listed' : 'in_stock'
}

// ---------- Next step (one status per item) ----------

/** act = needs doing, wait = waiting on someone else, bad = late / owed, done, muted */
export type StatusTone = 'act' | 'wait' | 'bad' | 'done' | 'muted'
export interface Status { label: string; tone: StatusTone }

export const needsAttention = (s: Status) => s.tone === 'act' || s.tone === 'bad' || s.tone === 'wait'

/** The single most important next step for a purchase. */
export function lotStatus(lot: Lot, sales: Sale[], event: EventRow | undefined, today = todayISO()): Status {
  const own = salesOf(lot.id, sales)
  const st = lotState(lot, sales, event, today)
  const daysTo = event?.event_date ? daysBetween(today, event.event_date) : 999
  if (st === 'cancelled') return { label: 'Zrušené', tone: 'muted' }
  if (lot.puller_id && !lot.pull_received && daysTo >= 0)
    return { label: 'Čaká na lístky od pullera', tone: daysTo <= 5 ? 'bad' : 'wait' }
  const undelivered = own.filter((s) => !s.delivered)
  if (undelivered.length) {
    const late = undelivered.some((s) => s.delivery_deadline && s.delivery_deadline < today) || daysTo < 0
    return { label: 'Doručiť kupujúcemu', tone: late || daysTo <= 2 ? 'bad' : 'act' }
  }
  const rem = remainingQty(lot, sales)
  if (st === 'expired') return { label: `Nepredané ${rem} ks po termíne`, tone: 'bad' }
  if (rem > 0) {
    if (lot.status === 'listed') return { label: `V ponuke, ${rem} ks`, tone: daysTo <= 7 ? 'act' : 'wait' }
    return { label: `Predať ${rem} ks`, tone: 'act' }
  }
  if (own.some((s) => !s.paid)) return { label: 'Čaká na výplatu', tone: 'wait' }
  if (pullerOutstanding(lot, sales) > 0.004) return { label: 'Vyrovnať s pullerom', tone: 'act' }
  return { label: 'Hotovo', tone: 'done' }
}

/** The single most important next step for a pull I did for someone. */
export function pullStatus(p: Pull, event: EventRow | undefined, today = todayISO()): Status {
  const daysTo = event?.event_date ? daysBetween(today, event.event_date) : 999
  const owes = pullClientOwes(p)
  if (!p.transferred && daysTo >= 0) return { label: 'Poslať lístky', tone: daysTo <= 3 ? 'bad' : daysTo <= 14 ? 'act' : 'wait' }
  if (owes > 0.004) return { label: `Dlží ${fmtEur(owes)}`, tone: daysTo < 0 ? 'bad' : 'wait' }
  if (!p.settled) return { label: 'Nevyrovnané', tone: 'wait' }
  return { label: 'Hotovo', tone: 'done' }
}

// ---------- Sales ----------

export interface SaleCalc {
  payoutEur: number
  revenueEur: number
  cost: number
  grossProfit: number
  pullerShare: number
  profit: number
}

export function saleCalc(sale: Sale, lot: Lot | undefined): SaleCalc {
  const fx = sale.fx_rate || 1
  const payoutEur = sale.payout * fx
  const revenueEur = sale.sale_price * fx
  const cost = lot ? lotUnitCost(lot) * sale.quantity : 0
  const grossProfit = payoutEur - cost
  const pullerShare =
    lot && lot.puller_id && lot.pull_share_pct > 0
      ? Math.max(0, grossProfit) * (lot.pull_share_pct / 100)
      : 0
  return { payoutEur, revenueEur, cost, grossProfit, pullerShare, profit: grossProfit - pullerShare }
}

// ---------- Pull for me (someone bought for me) ----------

/** What I owe the puller in total: ticket price + fee + profit share. */
export function pullerTotalDue(lot: Lot, sales: Sale[]) {
  if (!lot.puller_id) return 0
  const share = salesOf(lot.id, sales).reduce((a, s) => a + saleCalc(s, lot).pullerShare, 0)
  return lot.purchase_price * (lot.fx_rate || 1) + (lot.pull_fee || 0) + share
}

export function pullerOutstanding(lot: Lot, sales: Sale[]) {
  if (!lot.puller_id || lot.pull_settled) return 0
  return Math.max(0, pullerTotalDue(lot, sales) - (lot.pull_paid || 0))
}

// ---------- Pull for others (I bought for someone) ----------

export const pullCostEur = (p: Pull) => p.cost * (p.fx_rate || 1)
export const pullReceivedEur = (p: Pull) => p.received * (p.fx_rate || 1)
export const pullProfit = (p: Pull) => pullReceivedEur(p) - pullCostEur(p)
/** Money a client still owes me: the agreed amount (at least my outlay), until settled. */
export const pullClientOwes = (p: Pull) =>
  p.settled ? 0 : Math.max(0, Math.max(pullCostEur(p), (p.agreed || 0) * (p.fx_rate || 1)) - pullReceivedEur(p))

// ---------- Ledger & monthly summary ----------

export type LedgerKind = 'sale' | 'loss' | 'pull' | 'income' | 'expense'

export interface LedgerEntry {
  date: string
  kind: LedgerKind
  amount: number // signed profit impact in EUR
  revenue: number
  tickets: number
  label: string
  category?: string | null
}

export function ledger(data: Data, today = todayISO()): LedgerEntry[] {
  const events = new Map(data.events.map((e) => [e.id, e]))
  const lots = new Map(data.lots.map((l) => [l.id, l]))
  const out: LedgerEntry[] = []

  for (const s of data.sales) {
    const lot = lots.get(s.lot_id)
    const ev = lot?.event_id ? events.get(lot.event_id) : undefined
    const c = saleCalc(s, lot)
    out.push({
      date: dateOf(s.sale_date, s.created_at),
      kind: 'sale',
      amount: c.profit,
      revenue: c.payoutEur,
      tickets: s.quantity,
      label: ev?.name ?? 'Predaj',
    })
  }

  for (const lot of data.lots) {
    const ev = lot.event_id ? events.get(lot.event_id) : undefined
    const unsold = Math.max(0, lot.quantity - soldQty(lot, data.sales))
    if (unsold === 0 && lot.status !== 'cancelled') continue
    const when = dateOf(ev?.event_date ?? lot.purchase_date, lot.created_at)
    if (lot.status === 'cancelled') {
      const loss = lotUnitCost(lot) * unsold - (lot.refunded || 0)
      if (Math.abs(loss) > 0.004)
        out.push({ date: when, kind: 'loss', amount: -loss, revenue: 0, tickets: 0, label: `${ev?.name ?? 'Nákup'} (zrušené)` })
    } else if (ev?.event_date && ev.event_date < today) {
      out.push({
        date: when,
        kind: 'loss',
        amount: -lotUnitCost(lot) * unsold,
        revenue: 0,
        tickets: 0,
        label: `${ev.name} (nepredané ${unsold} ks)`,
      })
    }
  }

  for (const p of data.pulls) {
    const ev = p.event_id ? events.get(p.event_id) : undefined
    const client = data.contacts.find((c) => c.id === p.client_id)
    out.push({
      date: dateOf(p.purchase_date, p.created_at),
      kind: 'pull',
      amount: pullProfit(p),
      revenue: 0,
      tickets: 0,
      label: ['Pull', ev?.name ?? p.details, client && `pre ${client.name}`].filter(Boolean).join(' · '),
    })
  }

  for (const t of data.transactions) {
    const v = t.amount * (t.fx_rate || 1)
    out.push({
      date: t.date,
      kind: t.kind,
      amount: t.kind === 'income' ? v : -v,
      revenue: 0,
      tickets: 0,
      label: t.note || t.category || (t.kind === 'income' ? 'Príjem' : 'Výdavok'),
      category: t.category,
    })
  }

  return out.sort((a, b) => a.date.localeCompare(b.date))
}

export interface MonthSummary {
  month: string
  revenue: number
  tickets: number
  salesProfit: number
  pullsProfit: number
  otherIncome: number
  expenses: number
  losses: number
  net: number
}

export function monthlySummary(entries: LedgerEntry[]): MonthSummary[] {
  const map = new Map<string, MonthSummary>()
  for (const e of entries) {
    const m = monthOf(e.date)
    let s = map.get(m)
    if (!s) {
      s = { month: m, revenue: 0, tickets: 0, salesProfit: 0, pullsProfit: 0, otherIncome: 0, expenses: 0, losses: 0, net: 0 }
      map.set(m, s)
    }
    s.revenue += e.revenue
    s.tickets += e.tickets
    if (e.kind === 'sale') s.salesProfit += e.amount
    if (e.kind === 'pull') s.pullsProfit += e.amount
    if (e.kind === 'income') s.otherIncome += e.amount
    if (e.kind === 'expense') s.expenses += -e.amount
    if (e.kind === 'loss') s.losses += -e.amount
    s.net += e.amount
  }
  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month))
}

// ---------- Dashboard figures ----------

export function overview(data: Data, today = todayISO()) {
  const events = new Map(data.events.map((e) => [e.id, e]))
  let stockValue = 0
  let stockTickets = 0
  for (const lot of data.lots) {
    const ev = lot.event_id ? events.get(lot.event_id) : undefined
    const st = lotState(lot, data.sales, ev, today)
    if (st === 'in_stock' || st === 'listed') {
      const rem = remainingQty(lot, data.sales)
      stockTickets += rem
      stockValue += lotUnitCost(lot) * rem
    }
  }
  const unpaidSales = data.sales.filter((s) => !s.paid)
  const pendingPayouts = unpaidSales.reduce((a, s) => a + s.payout * (s.fx_rate || 1), 0)
  const owedToPullers = data.lots.reduce((a, l) => a + pullerOutstanding(l, data.sales), 0)
  const clientsOwe = data.pulls.reduce((a, p) => a + pullClientOwes(p), 0)
  const undelivered = data.sales.filter((s) => !s.delivered).length
  return { stockValue, stockTickets, pendingPayouts, unpaidSales: unpaidSales.length, owedToPullers, clientsOwe, undelivered }
}

// ---------- Alerts ----------

export interface Alert {
  level: 'danger' | 'warn' | 'info'
  text: string
  lotId?: string
  pullId?: string
}

export function alerts(data: Data, today = todayISO()): Alert[] {
  const events = new Map(data.events.map((e) => [e.id, e]))
  const lots = new Map(data.lots.map((l) => [l.id, l]))
  const out: Alert[] = []
  const evName = (id: string | null) => (id ? events.get(id)?.name : undefined) ?? 'Bez podujatia'

  for (const lot of data.lots) {
    const ev = lot.event_id ? events.get(lot.event_id) : undefined
    const st = lotState(lot, data.sales, ev, today)
    const rem = remainingQty(lot, data.sales)
    if (ev?.event_date && (st === 'in_stock' || st === 'listed')) {
      const d = daysBetween(today, ev.event_date)
      if (d <= 14)
        out.push({
          level: d <= 3 ? 'danger' : 'warn',
          text: `${ev.name}: ${rem} ks nepredaných, podujatie ${d === 0 ? 'dnes' : `o ${d} dní`}`,
          lotId: lot.id,
        })
    }
    if (st === 'expired')
      out.push({ level: 'info', text: `${evName(lot.event_id)}: podujatie prebehlo, ${rem} ks nepredaných (zapíš predaj alebo nechaj ako stratu)`, lotId: lot.id })
    if (lot.puller_id && !lot.pull_received && st !== 'cancelled') {
      const d = ev?.event_date ? daysBetween(today, ev.event_date) : 999
      if (d <= 21)
        out.push({ level: d <= 5 ? 'danger' : 'warn', text: `${evName(lot.event_id)}: puller ti ešte neposlal lístky`, lotId: lot.id })
    }
    if (lot.puller_id && !lot.pull_settled && ev?.event_date && ev.event_date < today) {
      const owed = pullerOutstanding(lot, data.sales)
      if (owed > 0.004)
        out.push({ level: 'warn', text: `${evName(lot.event_id)}: nevyrovnané s pullerom (${fmtEur(owed)})`, lotId: lot.id })
    }
  }

  for (const s of data.sales) {
    const lot = lots.get(s.lot_id)
    const ev = lot?.event_id ? events.get(lot.event_id) : undefined
    if (!s.delivered) {
      const deadline = s.delivery_deadline ?? (ev?.event_date ? addDays(ev.event_date, -2) : null)
      if (deadline) {
        const d = daysBetween(today, deadline)
        if (d <= 3)
          out.push({
            level: d <= 1 ? 'danger' : 'warn',
            text: `${evName(lot?.event_id ?? null)}: doruč lístky kupujúcemu (${s.platform ?? 'predaj'}) – termín ${d < 0 ? 'zmeškaný!' : d === 0 ? 'dnes' : `o ${d} dní`}`,
            lotId: s.lot_id,
          })
      }
    }
    if (!s.paid) {
      const expected = s.payout_expected ?? (ev?.event_date ? addDays(ev.event_date, 10) : null)
      if (expected && expected < today)
        out.push({
          level: 'warn',
          text: `${evName(lot?.event_id ?? null)}: výplata ${fmtEur(s.payout * (s.fx_rate || 1))} od ${s.platform ?? 'platformy'} mešká`,
          lotId: s.lot_id,
        })
    }
  }

  for (const p of data.pulls) {
    const ev = p.event_id ? events.get(p.event_id) : undefined
    const client = data.contacts.find((c) => c.id === p.client_id)?.name ?? 'klient'
    if (!p.transferred && ev?.event_date) {
      const d = daysBetween(today, ev.event_date)
      if (d <= 7 && d >= 0)
        out.push({ level: d <= 2 ? 'danger' : 'warn', text: `Pull pre ${client}: pošli lístky na ${ev.name}`, pullId: p.id })
    }
    if (!p.settled && ev?.event_date && ev.event_date < today)
      out.push({ level: 'warn', text: `Pull pre ${client} (${ev.name}): ešte nie je vyrovnaný`, pullId: p.id })
  }

  const order = { danger: 0, warn: 1, info: 2 }
  return out.sort((a, b) => order[a.level] - order[b.level])
}

// ---------- Stats ----------

export interface GroupStat {
  key: string
  sales: number
  tickets: number
  revenue: number
  profit: number
  avgDaysToSell: number | null
}

export function statsBy(data: Data, keyOf: (sale: Sale, lot: Lot | undefined, ev: EventRow | undefined) => string): GroupStat[] {
  const events = new Map(data.events.map((e) => [e.id, e]))
  const lots = new Map(data.lots.map((l) => [l.id, l]))
  const map = new Map<string, GroupStat & { _days: number[] }>()
  for (const s of data.sales) {
    const lot = lots.get(s.lot_id)
    const ev = lot?.event_id ? events.get(lot.event_id) : undefined
    const k = keyOf(s, lot, ev) || '—'
    let g = map.get(k)
    if (!g) {
      g = { key: k, sales: 0, tickets: 0, revenue: 0, profit: 0, avgDaysToSell: null, _days: [] }
      map.set(k, g)
    }
    const c = saleCalc(s, lot)
    g.sales++
    g.tickets += s.quantity
    g.revenue += c.payoutEur
    g.profit += c.profit
    if (lot?.purchase_date && s.sale_date) g._days.push(daysBetween(lot.purchase_date, s.sale_date))
  }
  return [...map.values()]
    .map(({ _days, ...g }) => ({
      ...g,
      avgDaysToSell: _days.length ? _days.reduce((a, b) => a + b, 0) / _days.length : null,
    }))
    .sort((a, b) => b.profit - a.profit)
}

// ---------- Formatting ----------

const eurFmt = new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' })
export const fmtEur = (n: number) => eurFmt.format(round2(n) || 0)

export function fmtMoney(n: number, currency = 'EUR') {
  try {
    return new Intl.NumberFormat('sk-SK', { style: 'currency', currency }).format(n || 0)
  } catch {
    return `${(n || 0).toFixed(2)} ${currency}`
  }
}

export function fmtDate(iso: string | null | undefined) {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${Number(d)}. ${Number(m)}. ${y}`
}

const MONTHS = ['január', 'február', 'marec', 'apríl', 'máj', 'jún', 'júl', 'august', 'september', 'október', 'november', 'december']
export function fmtMonth(ym: string) {
  const [y, m] = ym.split('-')
  return `${MONTHS[Number(m) - 1]} ${y}`
}
