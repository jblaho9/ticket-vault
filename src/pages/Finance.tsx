import { useMemo, useState, type FormEvent } from 'react'
import { useStore, errText } from '../store'
import type { Transaction } from '../types'
import { Badge, Datalist, DateInput, Empty, Field, Modal, Money, NumInput, SaveBar, Select, Stat, TextInput, useForm } from '../components/ui'
import { CurrencyFields } from '../components/pickers'
import { fmtDate, fmtMonth, fmtMoney, ledger, monthlySummary, monthOf, todayISO, type LedgerKind } from '../lib/calc'

export const EXPENSE_CATEGORIES = ['Členstvá / fan kluby', 'Skupiny / cook groups', 'Presale kódy', 'Signupy', 'Prenájom účtov', 'Softvér / predplatné', 'Proxy / VPN', 'SIM karty / čísla', 'Poplatky banky / karty', 'Doprava / poštovné', 'Dane / odvody', 'Iné výdavky']
export const INCOME_CATEGORIES = ['Predaj kódov', 'Signupy', 'Prenájom účtov', 'Referral / bonus', 'Cashback', 'Vrátené peniaze', 'Iné príjmy']

export function TransactionForm({ tx, onClose, kind }: { tx?: Transaction; onClose(): void; kind?: 'income' | 'expense' }) {
  const { data, insert, update, remove } = useStore()
  const [f, set] = useForm<Partial<Transaction>>(tx ?? { kind: kind ?? 'expense', date: todayISO(), amount: 0, currency: 'EUR', fx_rate: 1 })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!f.amount) return setErr('Zadaj sumu')
    setSaving(true)
    try {
      const row: Partial<Transaction> = {
        kind: f.kind ?? 'expense', date: f.date ?? todayISO(), category: f.category ?? null,
        amount: Math.abs(f.amount ?? 0), currency: f.currency ?? 'EUR', fx_rate: f.fx_rate ?? 1, note: f.note ?? null,
      }
      if (tx) await update('transactions', tx.id, row)
      else await insert('transactions', [row])
      onClose()
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  async function del() {
    if (!tx || !confirm('Zmazať záznam?')) return
    await remove('transactions', [tx.id])
    onClose()
  }

  const cats = f.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  return (
    <Modal title={tx ? 'Upraviť záznam' : f.kind === 'income' ? 'Nový príjem' : 'Nový výdavok'} onClose={onClose}
      footer={<SaveBar formId="tx-form" onCancel={onClose} onDelete={tx ? del : undefined} saving={saving} />}>
      <form id="tx-form" className="grid" onSubmit={submit}>
        <Field label="Typ">
          <Select value={f.kind ?? 'expense'} onChange={(v) => set('kind', v ?? 'expense')} options={[{ value: 'expense', label: 'Výdavok' }, { value: 'income', label: 'Príjem' }]} />
        </Field>
        <Field label="Dátum"><DateInput value={f.date} onChange={(v) => set('date', v ?? todayISO())} /></Field>
        <Field label="Suma"><NumInput value={f.amount} onChange={(v) => set('amount', v ?? 0)} /></Field>
        <Field label="Kategória"><TextInput value={f.category} onChange={(v) => set('category', v)} list="dl-tx-cat" /></Field>
        <CurrencyFields currency={f.currency ?? 'EUR'} fxRate={f.fx_rate ?? 1} date={f.date} onChange={(c, r) => { set('currency', c); set('fx_rate', r) }} />
        <Field label="Popis" span={2}><TextInput value={f.note} onChange={(v) => set('note', v)} /></Field>
        <Datalist id="dl-tx-cat" values={[...cats, ...data.transactions.filter((t) => t.kind === f.kind).map((t) => t.category)]} />
        {err && <div className="error span-2">{err}</div>}
      </form>
    </Modal>
  )
}

/** Income and expenses of the year grouped by category, with bars. */
function CategoryBreakdown({ year }: { year: string }) {
  const { data } = useStore()
  const groups = (kind: 'income' | 'expense') => {
    const map = new Map<string, { total: number; count: number }>()
    for (const t of data.transactions) {
      if (t.kind !== kind || !t.date.startsWith(year)) continue
      const k = t.category || (kind === 'income' ? 'Iné príjmy' : 'Iné výdavky')
      const g = map.get(k) ?? { total: 0, count: 0 }
      g.total += t.amount * (t.fx_rate || 1)
      g.count++
      map.set(k, g)
    }
    return [...map.entries()].map(([name, g]) => ({ name, ...g })).sort((a, b) => b.total - a.total)
  }
  const income = groups('income')
  const expense = groups('expense')
  if (!income.length && !expense.length) return null
  const max = Math.max(1, ...income.map((g) => g.total), ...expense.map((g) => g.total))
  const block = (title: string, rows: typeof income, tone: 'pos' | 'neg') => (
    <section className="card">
      <h3 className="plain">{title} <span className="muted small">· spolu <Money value={rows.reduce((a, r) => a + r.total, 0)} /></span></h3>
      {rows.length === 0 ? <p className="muted small">Žiadne.</p> : (
        <div className="cat-list">
          {rows.map((r) => (
            <div key={r.name} className="cat-row">
              <span className="cat-name">{r.name} <span className="muted small">({r.count})</span></span>
              <span className="cat-bar"><span className={`bar ${tone}`} style={{ width: `${(r.total / max) * 100}%` }} /></span>
              <span className={`money ${tone}`}>{fmtMoney(r.total)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
  return (
    <>
      <h2>Ostatné príjmy a výdavky podľa kategórie ({year})</h2>
      <div className="two-col">
        {block('Príjmy', income, 'pos')}
        {block('Výdavky', expense, 'neg')}
      </div>
    </>
  )
}

const KIND_LABEL: Record<LedgerKind, string> = { sale: 'Predaj', loss: 'Strata', pull: 'Pull', income: 'Príjem', expense: 'Výdavok' }
const KIND_TONE: Record<LedgerKind, 'green' | 'red' | 'violet' | 'blue' | 'amber'> = { sale: 'green', loss: 'red', pull: 'violet', income: 'blue', expense: 'amber' }

export default function FinancePage() {
  const { data } = useStore()
  const [edit, setEdit] = useState<Transaction | 'income' | 'expense' | null>(null)
  const entries = useMemo(() => ledger(data), [data])
  const months = useMemo(() => monthlySummary(entries), [entries])
  const [month, setMonth] = useState(monthOf(todayISO()))
  const [year, setYear] = useState(todayISO().slice(0, 4))

  const years = [...new Set([todayISO().slice(0, 4), ...months.map((m) => m.month.slice(0, 4))])].sort().reverse()
  const yearMonths = months.filter((m) => m.month.startsWith(year))
  const yearTotal = yearMonths.reduce(
    (a, m) => ({ net: a.net + m.net, revenue: a.revenue + m.revenue, expenses: a.expenses + m.expenses, tickets: a.tickets + m.tickets }),
    { net: 0, revenue: 0, expenses: 0, tickets: 0 },
  )
  const maxAbs = Math.max(1, ...yearMonths.map((m) => Math.abs(m.net)))
  const sel = months.find((m) => m.month === month)
  const monthEntries = entries.filter((e) => monthOf(e.date) === month).reverse()
  const monthTx = data.transactions.filter((t) => monthOf(t.date) === month).sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="page">
      <div className="page-head">
        <h1>Financie</h1>
        <div className="row-gap">
          <button className="btn" onClick={() => setEdit('income')}>+ Príjem</button>
          <button className="btn primary" onClick={() => setEdit('expense')}>+ Výdavok</button>
        </div>
      </div>

      <div className="toolbar">
        <select value={year} onChange={(e) => setYear(e.target.value)}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <div className="stats">
        <Stat label={`Čistý zisk ${year}`} value={<Money value={yearTotal.net} signed />} tone={yearTotal.net >= 0 ? 'pos' : 'neg'} />
        <Stat label="Výplaty z predajov" value={<Money value={yearTotal.revenue} />} sub={`${yearTotal.tickets} lístkov`} />
        <Stat label="Ostatné výdavky" value={<Money value={yearTotal.expenses} />} />
      </div>

      <h2>Mesačný prehľad</h2>
      {yearMonths.length === 0 ? <Empty>V roku {year} zatiaľ nič.</Empty> : (
        <div className="table-wrap">
          <table className="table months">
            <thead>
              <tr>
                <th>Mesiac</th><th className="num">Lístky</th><th className="num">Výplaty</th><th className="num">Zisk z predajov</th>
                <th className="num">Pully</th><th className="num">Príjmy</th><th className="num">Výdavky</th><th className="num">Straty</th><th className="num">Čistý zisk</th><th className="bar-col"></th>
              </tr>
            </thead>
            <tbody>
              {yearMonths.map((m) => (
                <tr key={m.month} className={`clickable ${m.month === month ? 'selected' : ''}`} onClick={() => setMonth(m.month)}>
                  <td className="nowrap"><strong>{fmtMonth(m.month)}</strong></td>
                  <td className="num">{m.tickets}</td>
                  <td className="num"><Money value={m.revenue} /></td>
                  <td className="num"><Money value={m.salesProfit} signed /></td>
                  <td className="num"><Money value={m.pullsProfit} signed /></td>
                  <td className="num"><Money value={m.otherIncome} /></td>
                  <td className="num"><Money value={-m.expenses} signed /></td>
                  <td className="num"><Money value={-m.losses} signed /></td>
                  <td className="num"><strong><Money value={m.net} signed /></strong></td>
                  <td className="bar-col">
                    <div className="bar-track">
                      <div className={`bar ${m.net >= 0 ? 'pos' : 'neg'}`} style={{ width: `${(Math.abs(m.net) / maxAbs) * 100}%` }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CategoryBreakdown year={year} />

      <div className="page-head">
        <h2>Detail: {fmtMonth(month)}</h2>
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </div>
      {sel && (
        <div className="stats">
          <Stat label="Čistý zisk" value={<Money value={sel.net} signed />} tone={sel.net >= 0 ? 'pos' : 'neg'} />
          <Stat label="Zisk z predajov" value={<Money value={sel.salesProfit} signed />} sub={`${sel.tickets} lístkov`} />
          <Stat label="Pully" value={<Money value={sel.pullsProfit} signed />} />
          <Stat label="Výdavky + straty" value={<Money value={-(sel.expenses + sel.losses)} signed />} />
        </div>
      )}
      {monthEntries.length === 0 ? <Empty>V tomto mesiaci nič.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Dátum</th><th>Typ</th><th>Popis</th><th className="num">Vplyv na zisk</th></tr></thead>
            <tbody>
              {monthEntries.map((e, i) => (
                <tr key={i}>
                  <td className="nowrap">{fmtDate(e.date)}</td>
                  <td><Badge tone={KIND_TONE[e.kind]}>{KIND_LABEL[e.kind]}</Badge></td>
                  <td>{e.label}{e.category && e.category !== e.label ? <span className="muted small"> · {e.category}</span> : null}</td>
                  <td className="num"><Money value={e.amount} signed /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Ostatné príjmy a výdavky v mesiaci</h2>
      {monthTx.length === 0 ? <Empty>Žiadne. Pridaj cez „+ Výdavok“ / „+ Príjem“.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Dátum</th><th>Kategória</th><th>Popis</th><th className="num">Suma</th></tr></thead>
            <tbody>
              {monthTx.map((t) => (
                <tr key={t.id} className="clickable" onClick={() => setEdit(t)}>
                  <td className="nowrap">{fmtDate(t.date)}</td>
                  <td>{t.category ?? '—'}</td>
                  <td>{t.note ?? ''}</td>
                  <td className="num">
                    <span className={t.kind === 'income' ? 'pos' : 'neg'}>{t.kind === 'income' ? '+' : '−'}{fmtMoney(t.amount, t.currency)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        Ako sa ráta zisk: predaj = čistá výplata − nákupná cena predaných lístkov − poplatok a podiel pullera (v mesiaci predaja).
        Nepredané lístky po termíne podujatia a zrušené nákupy (mínus vrátené peniaze) sa rátajú ako strata v mesiaci podujatia.
        Pully pre iných = dostal − zaplatil (v mesiaci nákupu).
      </p>

      {edit && (
        <TransactionForm
          tx={typeof edit === 'object' ? edit : undefined}
          kind={typeof edit === 'string' ? edit : undefined}
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  )
}
