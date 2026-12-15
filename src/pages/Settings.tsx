import { useState } from 'react'
import { useStore, errText } from '../store'
import { supabase } from '../lib/backend'
import { Badge, Money } from '../components/ui'
import { download, parseLegacyCsv, parsePullsText, parseTransactionsText, planImport, planPullImport, toCsv, type ImportRow, type PullImportRow, type TxImportRow } from '../lib/csv'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './Finance'
import { fmtDate, lotCostEur, saleCalc, todayISO } from '../lib/calc'
import { TABLES, type Data, type TableName } from '../types'

export default function SettingsPage({ email }: { email: string | null }) {
  const { data, backend, insert, reload } = useStore()
  const [rows, setRows] = useState<ImportRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const [pullText, setPullText] = useState('')
  const [pullRows, setPullRows] = useState<PullImportRow[] | null>(null)

  async function runPullImport() {
    if (!pullRows) return
    setBusy(true)
    setErr(null)
    try {
      const plan = planPullImport(pullRows, data)
      if (plan.events.length) await insert('events', plan.events)
      if (plan.contacts.length) await insert('contacts', plan.contacts)
      if (plan.pulls.length) await insert('pulls', plan.pulls)
      setMsg(`Hotovo: ${plan.pulls.length} pullov, ${plan.contacts.length} nových kontaktov, ${plan.events.length} nových podujatí.`)
      setPullRows(null)
      setPullText('')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const [txText, setTxText] = useState('')
  const [txRows, setTxRows] = useState<TxImportRow[] | null>(null)

  async function runTxImport() {
    if (!txRows) return
    setBusy(true)
    setErr(null)
    try {
      const rows = txRows.filter((r) => !r.duplicate).map((r) => ({
        kind: r.kind, date: r.date, category: r.category, amount: r.amount, currency: 'EUR', fx_rate: 1, note: r.name,
      }))
      await insert('transactions', rows)
      setMsg(`Hotovo: ${rows.length} príjmov/výdavkov. Nájdeš ich vo Financiách.`)
      setTxRows(null)
      setTxText('')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  async function readFile(file: File | undefined, then: (text: string) => void) {
    if (!file) return
    setErr(null)
    setMsg(null)
    then(await file.text())
  }

  async function runImport() {
    if (!rows) return
    setBusy(true)
    setErr(null)
    try {
      const plan = planImport(rows, data)
      if (plan.events.length) await insert('events', plan.events)
      if (plan.lots.length) await insert('lots', plan.lots)
      if (plan.sales.length) await insert('sales', plan.sales)
      setMsg(`Hotovo: ${plan.events.length} podujatí, ${plan.lots.length} nákupov, ${plan.sales.length} predajov.`)
      setRows(null)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  function exportCsv() {
    const ev = new Map(data.events.map((e) => [e.id, e]))
    const contacts = new Map(data.contacts.map((c) => [c.id, c]))
    const lots = new Map(data.lots.map((l) => [l.id, l]))
    download(`vstupenky_${todayISO()}.csv`, toCsv(data.lots.map((l) => {
      const e = l.event_id ? ev.get(l.event_id) : undefined
      return {
        podujatie: e?.name ?? '', datum: e?.event_date ?? '', miesto: e?.venue ?? '', mesto: e?.city ?? '', kategoria: e?.category ?? '',
        pocet: l.quantity, sekcia: l.section ?? '', rad: l.row ?? '', sedadla: l.seats ?? '',
        nakupna_cena: l.purchase_price, mena: l.currency, kurz: l.fx_rate, naklad_eur: round(lotCostEur(l)),
        kupene_cez: l.source ?? '', objednavka: l.order_number ?? '', datum_nakupu: l.purchase_date ?? '', ucet: l.account ?? '',
        stav: l.status, puller: l.puller_id ? contacts.get(l.puller_id)?.name ?? '' : '', poplatok_pullerovi: l.pull_fee, podiel_pullera_pct: l.pull_share_pct,
        poznamka: l.notes ?? '',
      }
    })))
    download(`predaje_${todayISO()}.csv`, toCsv(data.sales.map((s) => {
      const l = lots.get(s.lot_id)
      const e = l?.event_id ? ev.get(l.event_id) : undefined
      const c = saleCalc(s, l)
      return {
        podujatie: e?.name ?? '', datum_podujatia: e?.event_date ?? '', datum_predaja: s.sale_date ?? '', platforma: s.platform ?? '',
        objednavka: s.order_number ?? '', kupujuci: s.buyer ?? '', pocet: s.quantity, predajna_cena: s.sale_price, poplatok: s.fee,
        vyplata: s.payout, mena: s.currency, vyplata_eur: round(c.payoutEur), naklad_eur: round(c.cost), podiel_pullera_eur: round(c.pullerShare),
        zisk_eur: round(c.profit), dorucene: s.delivered ? 'áno' : 'nie', vyplatene: s.paid ? 'áno' : 'nie', datum_vyplaty: s.paid_date ?? '',
      }
    })))
    download(`pully_${todayISO()}.csv`, toCsv(data.pulls.map((p) => ({
      klient: p.client_id ? contacts.get(p.client_id)?.name ?? '' : '', podujatie: p.event_id ? ev.get(p.event_id)?.name ?? '' : '',
      datum_nakupu: p.purchase_date ?? '', pocet: p.quantity, ucet: p.account ?? '', zaplatil_som: p.cost, dohodnute: p.agreed ?? 0, dostal_som: p.received,
      mena: p.currency, zisk_eur: round((p.received - p.cost) * p.fx_rate), dohoda: p.deal_note ?? p.deal ?? '',
      odoslane: p.transferred ? 'áno' : 'nie', vyrovnane: p.settled ? 'áno' : 'nie',
    }))))
    download(`prijmy_vydavky_${todayISO()}.csv`, toCsv(data.transactions.map((t) => ({
      datum: t.date, typ: t.kind === 'income' ? 'príjem' : 'výdavok', kategoria: t.category ?? '', suma: t.amount, mena: t.currency,
      suma_eur: round(t.amount * t.fx_rate), popis: t.note ?? '',
    }))))
  }

  function backup() {
    download(`ticketmanager_zaloha_${todayISO()}.json`, JSON.stringify({ version: 1, exported: new Date().toISOString(), data }, null, 2), 'application/json')
  }

  async function restore(text: string) {
    setBusy(true)
    try {
      const parsed = JSON.parse(text) as { data?: Partial<Data> }
      if (!parsed.data) throw new Error('Toto nie je záloha z Ticket Managera')
      let count = 0
      // Order matters: parents before children.
      for (const t of TABLES) {
        const existing = new Set((data[t] as { id: string }[]).map((r) => r.id))
        const fresh = ((parsed.data[t] ?? []) as { id: string }[]).filter((r) => !existing.has(r.id))
        if (fresh.length) {
          await backend.insert(t as TableName, fresh as never[])
          count += fresh.length
        }
      }
      await reload()
      setMsg(`Obnovených ${count} záznamov (existujúce sa preskočili).`)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const toImport = rows?.filter((r) => !r.duplicate) ?? []

  return (
    <div className="page">
      <div className="page-head"><h1>Nastavenia</h1></div>

      <section className="card">
        <h2>Účet</h2>
        {backend.mode === 'supabase' ? (
          <>
            <p>Prihlásený ako <strong>{email}</strong>. Dáta sú uložené online (Supabase).</p>
            <button className="btn" onClick={() => supabase?.auth.signOut()}>Odhlásiť sa</button>
          </>
        ) : (
          <p>
            <Badge tone="amber">Demo režim</Badge> Dáta sú uložené len v tomto prehliadači. Na online verziu (mobil + počítač)
            postupuj podľa návodu v súbore <code>NAVOD.md</code>.
          </p>
        )}
      </section>

      <section className="card">
        <h2>Import zo starého programu (CSV)</h2>
        <p className="muted small">
          Stĺpce: Event Name, Artist, Venue, Date, Source, Purchase Price, Sale Price, Payment Status, Transfer Status.
          E-mail v stĺpci „Artist“ sa uloží ako nákupný účet. Každý riadok = 1 lístok (počet si potom môžeš upraviť).
          Riadky, ktoré už v databáze sú, sa preskočia.
        </p>
        <label className="btn">
          Vybrať CSV súbor
          <input type="file" accept=".csv,text/csv" hidden onChange={(e) => readFile(e.target.files?.[0], (t) => setRows(parseLegacyCsv(t, data)))} />
        </label>
        {rows && (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Podujatie</th><th>Dátum</th><th>Miesto</th><th>Účet</th><th className="num">Nákup</th><th className="num">Predaj</th><th>Stav</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className={r.duplicate ? 'dim' : ''}>
                      <td>{r.eventName}{r.duplicate && <> <Badge>už existuje</Badge></>}</td>
                      <td className="nowrap">{fmtDate(r.date)}</td>
                      <td>{r.venue}</td>
                      <td className="small mono">{r.account}</td>
                      <td className="num"><Money value={r.purchasePrice} /></td>
                      <td className="num">{r.salePrice ? <Money value={r.salePrice} /> : '—'}</td>
                      <td className="small">
                        {r.salePrice > 0 ? (
                          <>{r.transferred ? <Badge tone="green">doručené</Badge> : <Badge tone="amber">nedoručené</Badge>} {r.paid ? <Badge tone="green">vyplatené</Badge> : <Badge tone="amber">čaká</Badge>}</>
                        ) : <Badge tone="blue">na sklade</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row-gap">
              <button className="btn primary" disabled={busy || toImport.length === 0} onClick={runImport}>
                {busy ? 'Importujem…' : `Importovať ${toImport.length} riadkov`}
              </button>
              <button className="btn ghost" onClick={() => setRows(null)}>Zrušiť</button>
            </div>
            <p className="muted small">Pozn.: starý export nemá dátum predaja, takže sa nastaví dátum podujatia (alebo dnešok, ak ešte nebolo). Mena sa berie ako EUR.</p>
          </>
        )}
      </section>

      <section className="card">
        <h2>Import pullov (skopírovaný text)</h2>
        <p className="muted small">
          Skopíruj riadky tabuľky pullov zo starého programu a vlož ich sem. Stĺpce: podujatie, dátum, pre koho, účet, suma, stav platby, stav prevodu.
          Pri „pre koho“ sa prvá časť pred čiarkou použije ako meno, zvyšok ako kontakt. Suma sa uloží ako dohodnutá odmena; ak je „Paid“, berie sa ako zaplatená.
        </p>
        <textarea rows={5} placeholder="Sem vlož skopírované riadky…" value={pullText} onChange={(e) => { setPullText(e.target.value); setPullRows(null) }} />
        <div className="row-gap" style={{ marginTop: '.5rem' }}>
          <button className="btn" disabled={!pullText.trim()} onClick={() => { setErr(null); setMsg(null); setPullRows(parsePullsText(pullText, data)) }}>Načítať náhľad</button>
        </div>
        {pullRows && (pullRows.length === 0 ? <div className="error">Nenašiel som žiadne riadky. Skontroluj, či je v druhom stĺpci dátum (napr. 26/02/2027).</div> : (
          <>
            <div className="table-wrap" style={{ marginTop: '.6rem' }}>
              <table className="table">
                <thead><tr><th>Podujatie</th><th>Dátum</th><th>Pre koho</th><th>Účet</th><th className="num">Suma</th><th>Stav</th></tr></thead>
                <tbody>
                  {pullRows.map((r, i) => (
                    <tr key={i} className={r.duplicate ? 'dim' : ''}>
                      <td>{r.eventName}{r.duplicate && <> <Badge>už existuje</Badge></>}</td>
                      <td className="nowrap">{fmtDate(r.date)}</td>
                      <td><strong>{r.clientName}</strong>{r.clientContact && <div className="muted small">{r.clientContact}</div>}</td>
                      <td className="small mono">{r.account}</td>
                      <td className="num"><Money value={r.amount} /></td>
                      <td className="small">
                        {r.paid ? <Badge tone="green">zaplatené</Badge> : <Badge tone="amber">čaká na platbu</Badge>}{' '}
                        {r.transferred ? <Badge tone="green">odoslané</Badge> : <Badge tone="amber">neodoslané</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row-gap">
              <button className="btn primary" disabled={busy || pullRows.every((r) => r.duplicate)} onClick={runPullImport}>
                {busy ? 'Importujem…' : `Importovať ${pullRows.filter((r) => !r.duplicate).length} pullov`}
              </button>
              <button className="btn ghost" onClick={() => setPullRows(null)}>Zrušiť</button>
            </div>
          </>
        ))}
      </section>

      <section className="card">
        <h2>Import financií (skopírovaný text)</h2>
        <p className="muted small">
          Vlož príjmy a výdavky zo starého programu (názov, pod ním „dátum • kategória“ a suma s + alebo −).
          Kategóriu odhadnem podľa názvu; pred importom ju môžeš zmeniť.
        </p>
        <textarea rows={5} placeholder="Sem vlož skopírované položky…" value={txText} onChange={(e) => { setTxText(e.target.value); setTxRows(null) }} />
        <div className="row-gap" style={{ marginTop: '.5rem' }}>
          <button className="btn" disabled={!txText.trim()} onClick={() => { setErr(null); setMsg(null); setTxRows(parseTransactionsText(txText, data)) }}>Načítať náhľad</button>
        </div>
        {txRows && (txRows.length === 0 ? <div className="error">Nenašiel som žiadne položky.</div> : (
          <>
            <div className="table-wrap" style={{ marginTop: '.6rem' }}>
              <table className="table">
                <thead><tr><th>Dátum</th><th>Názov</th><th>Kategória</th><th className="num">Suma</th></tr></thead>
                <tbody>
                  {txRows.map((r, i) => (
                    <tr key={i} className={r.duplicate ? 'dim' : ''}>
                      <td className="nowrap">{fmtDate(r.date)}</td>
                      <td>{r.name}{r.duplicate && <> <Badge>už existuje</Badge></>}</td>
                      <td>
                        <select className="cell-input" value={r.category} disabled={r.duplicate}
                          onChange={(e) => setTxRows(txRows.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}>
                          {[...new Set([r.category, ...(r.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)])].map((c) => <option key={c}>{c}</option>)}
                        </select>
                      </td>
                      <td className="num"><Money value={r.kind === 'income' ? r.amount : -r.amount} signed /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small">
              Spolu: príjmy <Money value={txRows.filter((r) => !r.duplicate && r.kind === 'income').reduce((a, r) => a + r.amount, 0)} /> ·
              výdavky <Money value={txRows.filter((r) => !r.duplicate && r.kind === 'expense').reduce((a, r) => a + r.amount, 0)} />
            </p>
            <div className="row-gap">
              <button className="btn primary" disabled={busy || txRows.every((r) => r.duplicate)} onClick={runTxImport}>
                {busy ? 'Importujem…' : `Importovať ${txRows.filter((r) => !r.duplicate).length} položiek`}
              </button>
              <button className="btn ghost" onClick={() => setTxRows(null)}>Zrušiť</button>
            </div>
          </>
        ))}
      </section>

      <section className="card">
        <h2>Export a záloha</h2>
        <div className="row-gap">
          <button className="btn" onClick={exportCsv}>Export do CSV (Excel)</button>
          <button className="btn" onClick={backup}>Stiahnuť zálohu (JSON)</button>
          <label className="btn">
            Obnoviť zo zálohy
            <input type="file" accept=".json,application/json" hidden onChange={(e) => readFile(e.target.files?.[0], restore)} />
          </label>
        </div>
        <p className="muted small">CSV sa otvorí v Exceli (oddeľovač bodkočiarka). Záloha JSON obsahuje všetky dáta okrem nahraných súborov.</p>
      </section>

      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}
    </div>
  )
}

const round = (n: number) => Math.round(n * 100) / 100
