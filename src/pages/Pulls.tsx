import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useStore, errText } from '../store'
import type { Lot, Pull } from '../types'
import { Badge, Check, Datalist, DateInput, Empty, Field, Modal, Money, NumInput, SaveBar, Select, Stat, TextArea, TextInput, useForm } from '../components/ui'
import { Attachments, ContactPicker, CurrencyFields, EventPicker } from '../components/pickers'
import { LotForm } from './LotForm'
import { fmtDate, fmtMoney, pullClientOwes, pullerOutstanding, pullerTotalDue, pullProfit, salesOf, todayISO } from '../lib/calc'

const DEALS = [
  { value: 'fee' as const, label: 'Fixný poplatok' },
  { value: 'split' as const, label: 'Split zisku' },
  { value: 'other' as const, label: 'Iné' },
]

export function PullForm({ pull, onClose }: { pull?: Pull; onClose(): void }) {
  const { data, insert, update, remove } = useStore()
  const [f, set] = useForm<Partial<Pull>>(
    pull ?? { quantity: 1, cost: 0, agreed: 0, received: 0, currency: 'EUR', fx_rate: 1, deal: 'fee', purchase_date: todayISO(), transferred: false, settled: false },
  )
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const profit = ((f.received ?? 0) - (f.cost ?? 0)) * (f.fx_rate ?? 1)
  const expected = ((f.agreed ?? 0) - (f.cost ?? 0)) * (f.fx_rate ?? 1)
  const owes = Math.max(0, Math.max(f.cost ?? 0, f.agreed ?? 0) - (f.received ?? 0)) * (f.fx_rate ?? 1)

  async function submit(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!f.client_id) return setErr('Vyber, pre koho si kupoval')
    setSaving(true)
    try {
      const row: Partial<Pull> = {
        client_id: f.client_id ?? null,
        event_id: f.event_id ?? null,
        quantity: f.quantity ?? 1,
        details: f.details ?? null,
        account: f.account ?? null,
        purchase_date: f.purchase_date ?? null,
        cost: f.cost ?? 0,
        agreed: f.agreed ?? 0,
        received: f.received ?? 0,
        currency: f.currency ?? 'EUR',
        fx_rate: f.fx_rate ?? 1,
        deal: f.deal ?? null,
        deal_note: f.deal_note ?? null,
        transferred: !!f.transferred,
        settled: !!f.settled,
        notes: f.notes ?? null,
      }
      if (pull) await update('pulls', pull.id, row)
      else await insert('pulls', [row])
      onClose()
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  async function del() {
    if (!pull || !confirm('Zmazať tento pull?')) return
    await remove('pulls', [pull.id])
    onClose()
  }

  return (
    <Modal
      wide
      title={pull ? 'Pull pre niekoho' : 'Nový pull pre niekoho'}
      onClose={onClose}
      footer={<SaveBar formId="pull-form" onCancel={onClose} onDelete={pull ? del : undefined} saving={saving} />}
    >
      <form id="pull-form" className="grid three" onSubmit={submit}>
        <Field label="Pre koho *"><ContactPicker value={f.client_id ?? null} onChange={(v) => set('client_id', v)} placeholder="— vyber —" /></Field>
        <Field label="Podujatie" span={2}><EventPicker value={f.event_id ?? null} onChange={(v) => set('event_id', v)} /></Field>
        <Field label="Počet lístkov"><NumInput value={f.quantity} onChange={(v) => set('quantity', v ?? 1)} step="1" /></Field>
        <Field label="Detaily (sekcia, rad…)" span={2}><TextInput value={f.details} onChange={(v) => set('details', v)} /></Field>
        <Field label="Môj účet / e-mail, na ktorý som kúpil" span={2}>
          <TextInput value={f.account} onChange={(v) => set('account', v)} list="dl-pull-accounts" />
        </Field>
        <Field label="Dátum nákupu"><DateInput value={f.purchase_date} onChange={(v) => set('purchase_date', v)} /></Field>

        <h3 className="span-3">Peniaze</h3>
        <Field label="Dohoda"><Select value={f.deal ?? null} onChange={(v) => set('deal', v)} options={DEALS} empty="—" /></Field>
        <Field label="Detail dohody" span={2}><TextInput value={f.deal_note} onChange={(v) => set('deal_note', v)} placeholder="napr. 20 €/lístok, split 50/50…" /></Field>
        <Field label="Koľko som zaplatil ja" hint="0, ak platil klient svojou kartou"><NumInput value={f.cost} onChange={(v) => set('cost', v ?? 0)} /></Field>
        <Field label="Dohodnutá suma SPOLU" hint="koľko mám dostať (vrátane ceny lístkov, ak ich platím ja)"><NumInput value={f.agreed} onChange={(v) => set('agreed', v ?? 0)} /></Field>
        <Field label="Koľko som už dostal SPOLU"><NumInput value={f.received} onChange={(v) => set('received', v ?? 0)} /></Field>
        <CurrencyFields currency={f.currency ?? 'EUR'} fxRate={f.fx_rate ?? 1} date={f.purchase_date} onChange={(c, r) => { set('currency', c); set('fx_rate', r) }} />
        <div className="calc-box span-3">
          Môj zisk zatiaľ: <strong><Money value={profit} signed /></strong>
          {(f.agreed ?? 0) > 0 && <> · po zaplatení celej dohodnutej sumy: <Money value={expected} signed /></>}
          {!f.settled && owes > 0.004 && <> · <span className="neg">klient mi ešte dlží <Money value={owes} /></span></>}
        </div>

        <h3 className="span-3">Stav</h3>
        <div className="span-3 row-gap">
          <Check checked={!!f.transferred} onChange={(v) => set('transferred', v)} label="Lístky odoslané klientovi" />
          <Check checked={!!f.settled} onChange={(v) => set('settled', v)} label="Všetko vyplatené / vyrovnané" />
        </div>
        <Field label="Poznámka" span={3}><TextArea value={f.notes} onChange={(v) => set('notes', v)} /></Field>
        {pull && <div className="span-3"><h3>Prílohy</h3><Attachments parentType="pull" parentId={pull.id} /></div>}
        <Datalist id="dl-pull-accounts" values={[...data.lots.map((l) => l.account), ...data.pulls.map((p) => p.account)]} />
        {err && <div className="error span-3">{err}</div>}
      </form>
    </Modal>
  )
}

export default function PullsPage() {
  const { data, eventById, contactById, update } = useStore()
  const [tab, setTab] = useState<'others' | 'me'>('others')
  const [edit, setEdit] = useState<Pull | 'new' | null>(null)
  const [lotEdit, setLotEdit] = useState<Lot | 'new' | null>(null)
  const [showDone, setShowDone] = useState(false)

  const pulls = data.pulls
    .filter((p) => showDone || !p.settled || !p.transferred)
    .sort((a, b) => (eventById(a.event_id)?.event_date ?? '9999').localeCompare(eventById(b.event_id)?.event_date ?? '9999'))
  const myPulls = data.lots
    .filter((l) => l.puller_id)
    .filter((l) => showDone || !l.pull_settled || !l.pull_received)
    .sort((a, b) => (eventById(a.event_id)?.event_date ?? '9999').localeCompare(eventById(b.event_id)?.event_date ?? '9999'))

  const othersProfit = data.pulls.reduce((a, p) => a + pullProfit(p), 0)
  const clientsOwe = data.pulls.reduce((a, p) => a + pullClientOwes(p), 0)
  const iOwe = data.lots.reduce((a, l) => a + pullerOutstanding(l, data.sales), 0)

  return (
    <div className="page">
      <div className="page-head">
        <h1>Pully</h1>
        {tab === 'others'
          ? <button className="btn primary" onClick={() => setEdit('new')}>+ Pull pre niekoho</button>
          : <button className="btn primary" onClick={() => setLotEdit('new')}>+ Niekto pullol pre mňa</button>}
      </div>
      <div className="stats">
        <Stat label="Zisk z pullov pre iných" value={<Money value={othersProfit} signed />} />
        <Stat label="Klienti mi dlžia" value={<Money value={clientsOwe} />} />
        <Stat label="Dlžím pullerom" value={<Money value={iOwe} />} />
      </div>
      <div className="tabs">
        <button className={`tab ${tab === 'others' ? 'on' : ''}`} onClick={() => setTab('others')}>Ja kupujem pre iných ({data.pulls.length})</button>
        <button className={`tab ${tab === 'me' ? 'on' : ''}`} onClick={() => setTab('me')}>Iní kupujú pre mňa ({data.lots.filter((l) => l.puller_id).length})</button>
        <label className="check push-right"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> <span>Aj vybavené</span></label>
      </div>

      {tab === 'others' && (pulls.length === 0 ? <Empty>Žiadne otvorené pully pre iných.</Empty> : (
        <div className="cards">
          {pulls.map((p) => {
            const ev = eventById(p.event_id)
            return (
              <div key={p.id} className="card">
                <button className="card-main" onClick={() => setEdit(p)}>
                  <div className="lot-top">
                    <div>
                      <div className="lot-title">{contactById(p.client_id)?.name ?? '—'} · {ev?.name ?? p.details ?? 'Pull'}</div>
                      <div className="muted small">{fmtDate(ev?.event_date)} · {p.quantity} ks{p.details && ev ? ` · ${p.details}` : ''}</div>
                    </div>
                    <Money value={pullProfit(p)} signed />
                  </div>
                  {p.account && <div className="small mono">📧 {p.account}</div>}
                  <div className="small">
                    {p.cost ? `Zaplatil som ${fmtMoney(p.cost, p.currency)} · ` : ''}
                    {p.agreed ? `dohodnuté ${fmtMoney(p.agreed, p.currency)} · ` : ''}dostal {fmtMoney(p.received, p.currency)}
                    {pullClientOwes(p) > 0.004 && <> · <Badge tone="red">dlží <Money value={pullClientOwes(p)} /></Badge></>}
                    {p.deal && ` · ${DEALS.find((d) => d.value === p.deal)?.label}`}{p.deal_note ? ` (${p.deal_note})` : ''}
                  </div>
                </button>
                <div className="card-actions">
                  <label className="toggle"><input type="checkbox" checked={p.transferred} onChange={(e) => update('pulls', p.id, { transferred: e.target.checked })} />{p.transferred ? <Badge tone="green">lístky odoslané</Badge> : <Badge tone="amber">lístky neodoslané</Badge>}</label>
                  <label className="toggle"><input type="checkbox" checked={p.settled} onChange={(e) => update('pulls', p.id, { settled: e.target.checked, received: e.target.checked ? Math.max(p.received, p.agreed || 0) : p.received })} />{p.settled ? <Badge tone="green">vyrovnané</Badge> : <Badge tone="amber">nevyrovnané</Badge>}</label>
                </div>
              </div>
            )
          })}
        </div>
      ))}

      {tab === 'me' && (myPulls.length === 0 ? <Empty>Žiadne otvorené pully pre teba. Pull pre teba sa zapisuje ako nákup s vyplneným pullerom.</Empty> : (
        <div className="cards">
          {myPulls.map((l) => {
            const ev = eventById(l.event_id)
            const due = pullerTotalDue(l, salesOf(l.id, data.sales))
            const owed = pullerOutstanding(l, data.sales)
            return (
              <div key={l.id} className="card">
                <button className="card-main" onClick={() => setLotEdit(l)}>
                  <div className="lot-top">
                    <div>
                      <div className="lot-title">{contactById(l.puller_id)?.name ?? '—'} · {ev?.name ?? 'Bez podujatia'}</div>
                      <div className="muted small">{fmtDate(ev?.event_date)} · {l.quantity} ks{l.section ? ` · sek. ${l.section}` : ''}</div>
                    </div>
                    {owed > 0.004 ? <Badge tone="red">dlžím <Money value={owed} /></Badge> : <Badge tone="green">nič nedlžím</Badge>}
                  </div>
                  {l.account && <div className="small mono">📧 jeho účet: {l.account}</div>}
                  <div className="small">
                    Lístky {fmtMoney(l.purchase_price, l.currency)} + poplatok {fmtMoney(l.pull_fee)}{l.pull_share_pct ? ` + ${l.pull_share_pct}% zo zisku` : ''} · spolu <Money value={due} /> · zaplatené {fmtMoney(l.pull_paid)}
                  </div>
                </button>
                <div className="card-actions">
                  <label className="toggle"><input type="checkbox" checked={l.pull_received} onChange={(e) => update('lots', l.id, { pull_received: e.target.checked })} />{l.pull_received ? <Badge tone="green">lístky mám</Badge> : <Badge tone="amber">lístky neposlal</Badge>}</label>
                  <label className="toggle"><input type="checkbox" checked={l.pull_settled} onChange={(e) => update('lots', l.id, { pull_settled: e.target.checked, pull_paid: e.target.checked ? Math.max(l.pull_paid, Math.round(due * 100) / 100) : l.pull_paid })} />{l.pull_settled ? <Badge tone="green">vyrovnané</Badge> : <Badge tone="amber">nevyrovnané</Badge>}</label>
                </div>
              </div>
            )
          })}
        </div>
      ))}
      <p className="muted small">Tip: pull pre teba sa správa ako bežný nákup – lístky sú v <Link to="/vstupenky?f=pulls">Vstupenkách</Link> a pri predaji sa automaticky ráta podiel pullera.</p>

      {edit && <PullForm pull={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
      {lotEdit && <LotForm lot={lotEdit === 'new' ? undefined : lotEdit} pullMode onClose={() => setLotEdit(null)} />}
    </div>
  )
}
