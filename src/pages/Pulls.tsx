import { useState, type FormEvent } from 'react'
import { useStore, errText } from '../store'
import type { Lot, Pull } from '../types'
import { Check, Datalist, DateInput, Empty, Field, Modal, Money, NumInput, SaveBar, Select, TextArea, TextInput, useForm } from '../components/ui'
import { Attachments, ContactPicker, CurrencyFields, EventPicker, useToday } from '../components/pickers'
import { MonthGroup, StatusTag, Stub, daysLabel, groupByMonth } from '../components/agenda'
import { LotForm } from './LotForm'
import { fmtEur, needsAttention, pullClientOwes, pullerOutstanding, pullerTotalDue, pullProfit, pullStatus, salesOf, todayISO, type Status } from '../lib/calc'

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
  const today = useToday()
  const [tab, setTab] = useState<'others' | 'me'>('others')
  const [edit, setEdit] = useState<Pull | 'new' | null>(null)
  const [lotEdit, setLotEdit] = useState<Lot | 'new' | null>(null)
  const [showDone, setShowDone] = useState(false)

  const othersProfit = data.pulls.reduce((a, p) => a + pullProfit(p), 0)
  const clientsOwe = data.pulls.reduce((a, p) => a + pullClientOwes(p), 0)
  const iOwe = data.lots.reduce((a, l) => a + pullerOutstanding(l, data.sales), 0)

  // Pulls for others, grouped by event
  const pulls = data.pulls
    .map((p) => ({ p, ev: eventById(p.event_id), status: pullStatus(p, eventById(p.event_id), today) }))
    .filter((x) => showDone || needsAttention(x.status))
  const byEvent = new Map<string, typeof pulls>()
  for (const x of pulls) {
    const k = x.p.event_id ?? `none:${x.p.details ?? ''}`
    if (!byEvent.has(k)) byEvent.set(k, [])
    byEvent.get(k)!.push(x)
  }
  const eventGroups = [...byEvent.values()].sort((a, b) =>
    (a[0].ev?.event_date ?? '9999').localeCompare(b[0].ev?.event_date ?? '9999'),
  )

  // Pulls for me = purchases with a puller
  const mine = data.lots
    .filter((l) => l.puller_id)
    .map((l) => {
      const ev = eventById(l.event_id)
      const owed = pullerOutstanding(l, data.sales)
      const status: Status = !l.pull_received
        ? { label: 'Čaká na lístky', tone: 'wait' }
        : owed > 0.004
          ? { label: `Dlžím ${fmtEur(owed)}`, tone: 'act' }
          : { label: 'Hotovo', tone: 'done' }
      return { l, ev, owed, status }
    })
    .filter((x) => showDone || needsAttention(x.status))

  const paidInFull = (p: Pull) => update('pulls', p.id, { received: Math.max(p.received, p.agreed || 0, p.cost || 0), settled: true })

  return (
    <div className="page">
      <div className="page-head">
        <h1>Pully</h1>
        {tab === 'others'
          ? <button className="btn primary" onClick={() => setEdit('new')}>Pridať pull</button>
          : <button className="btn primary" onClick={() => setLotEdit('new')}>Pridať pull pre mňa</button>}
      </div>

      <div className="summary">
        <span>Zarobené na pulloch <Money value={othersProfit} signed /></span>
        <span>Dlžia mi <strong className={clientsOwe > 0.004 ? 'neg' : ''}><Money value={clientsOwe} /></strong></span>
        <span>Dlžím ja <strong className={iOwe > 0.004 ? 'neg' : ''}><Money value={iOwe} /></strong></span>
      </div>

      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={tab === 'others'} className={tab === 'others' ? 'on' : ''} onClick={() => setTab('others')}>Kupujem pre iných</button>
        <button role="tab" aria-selected={tab === 'me'} className={tab === 'me' ? 'on' : ''} onClick={() => setTab('me')}>Kupujú pre mňa</button>
      </div>
      <label className="check toggle-done"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> <span>Zobraziť aj vybavené</span></label>

      {tab === 'others' && (eventGroups.length === 0 ? (
        <Empty>Žiadne otvorené pully. <button className="link accent" onClick={() => setEdit('new')}>Pridať pull</button></Empty>
      ) : (
        <div className="event-groups">
          {eventGroups.map((group) => {
            const ev = group[0].ev
            const earned = group.reduce((a, x) => a + (x.p.agreed || x.p.received) - x.p.cost, 0)
            return (
              <section key={ev?.id ?? group[0].p.id} className="event-group">
                <header className="event-group-head">
                  <Stub date={ev?.event_date} today={today} />
                  <div>
                    <h2>{ev?.name ?? group[0].p.details ?? 'Bez podujatia'}</h2>
                    <p className="dim">{group.length === 1 ? '1 pull' : `${group.length} pully`}, spolu <Money value={earned} />{daysLabel(ev?.event_date, today) && `, ${daysLabel(ev?.event_date, today)}`}</p>
                  </div>
                </header>
                <div className="rows">
                  {group.map(({ p, status }) => (
                    <div key={p.id} className="row compact">
                      <button className="row-click" onClick={() => setEdit(p)}>
                        <span className="row-main">
                          <span className="row-title">{contactById(p.client_id)?.name ?? 'Bez mena'}</span>
                          <span className="row-sub dim">
                            {p.account && <span className="acct">{p.account}</span>}
                            {p.quantity > 1 && <span>{p.quantity} ks</span>}
                          </span>
                        </span>
                        <span className="row-end">
                          <span className="amount"><Money value={(p.agreed || p.received) - p.cost} /></span>
                          <StatusTag status={status} />
                        </span>
                      </button>
                      {status.label === 'Poslať lístky' && (
                        <button className="quick" onClick={() => update('pulls', p.id, { transferred: true })}>Odoslané</button>
                      )}
                      {status.tone !== 'done' && status.label !== 'Poslať lístky' && (
                        <button className="quick" onClick={() => paidInFull(p)}>Zaplatil</button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      ))}

      {tab === 'me' && (mine.length === 0 ? (
        <Empty>Žiadne otvorené pully pre teba. <button className="link accent" onClick={() => setLotEdit('new')}>Pridať pull pre mňa</button></Empty>
      ) : (
        groupByMonth(mine, (x) => x.ev?.event_date).map((g) => (
          <MonthGroup key={g.key} label={g.label}>
            {g.items.map(({ l, ev, owed, status }) => (
              <div key={l.id} className="row">
                <button className="row-click" onClick={() => setLotEdit(l)}>
                  <Stub date={ev?.event_date} today={today} />
                  <span className="row-main">
                    <span className="row-title">{ev?.name ?? 'Bez podujatia'}</span>
                    <span className="row-sub">
                      <span className="who">od {contactById(l.puller_id)?.name ?? '?'}</span>
                      <span>{l.quantity} ks</span>
                    </span>
                    {l.account && <span className="row-sub dim"><span className="acct">{l.account}</span></span>}
                  </span>
                  <span className="row-end">
                    <span className="amount"><Money value={pullerTotalDue(l, salesOf(l.id, data.sales))} /><small>patrí mu</small></span>
                    <StatusTag status={status} />
                  </span>
                </button>
                {!l.pull_received && (
                  <button className="quick" onClick={() => update('lots', l.id, { pull_received: true })}>Lístky prišli</button>
                )}
                {l.pull_received && owed > 0.004 && (
                  <button className="quick" onClick={() => update('lots', l.id, { pull_settled: true, pull_paid: Math.round(pullerTotalDue(l, salesOf(l.id, data.sales)) * 100) / 100 })}>Zaplatené</button>
                )}
              </div>
            ))}
          </MonthGroup>
        ))
      ))}

      {edit && <PullForm pull={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
      {lotEdit && <LotForm lot={lotEdit === 'new' ? undefined : lotEdit} pullMode onClose={() => setLotEdit(null)} />}
    </div>
  )
}
