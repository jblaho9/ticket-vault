import { useState, type FormEvent } from 'react'
import { useStore, errText } from '../store'
import type { Lot, Sale } from '../types'
import { Badge, Check, Datalist, DateInput, Field, Modal, Money, NumInput, SaveBar, Select, TextArea, TextInput, useForm } from '../components/ui'
import { Attachments, ContactPicker, CurrencyFields, EventPicker } from '../components/pickers'
import { SaleForm } from './SaleForm'
import { fmtDate, fmtMoney, lotCostEur, pullerOutstanding, pullerTotalDue, remainingQty, saleCalc, salesOf, todayISO } from '../lib/calc'

export const SOURCES = ['Ticketmaster', 'Eventim', 'AXS', 'See Tickets', 'Ticketportal', 'GoOut', 'Dice', 'UEFA', 'FIFA', 'Klubový predpredaj', 'Box office']

export const TICKET_TYPES = [
  { value: 'mobile' as const, label: 'Mobilný (prevod v appke)' },
  { value: 'pdf' as const, label: 'PDF / e-ticket' },
  { value: 'paper' as const, label: 'Papierový' },
  { value: 'other' as const, label: 'Iný' },
]

const STATUS = [
  { value: 'in_stock' as const, label: 'Na sklade (neponúkané)' },
  { value: 'listed' as const, label: 'V ponuke na predaj' },
  { value: 'cancelled' as const, label: 'Zrušené / vrátené' },
]

const blank: Partial<Lot> = {
  quantity: 1,
  purchase_price: 0,
  currency: 'EUR',
  fx_rate: 1,
  status: 'in_stock',
  ticket_type: 'mobile',
  refunded: 0,
  pull_fee: 0,
  pull_share_pct: 0,
  pull_paid: 0,
  pull_received: false,
  pull_settled: false,
}

export function LotForm({ lot, onClose, pullMode }: { lot?: Lot; onClose(): void; pullMode?: boolean }) {
  const { data, insert, update, remove } = useStore()
  const [f, set] = useForm<Partial<Lot>>(lot ?? { ...blank, purchase_date: todayISO() })
  const [isPull, setIsPull] = useState(!!lot?.puller_id || !!pullMode)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [saleEdit, setSaleEdit] = useState<Sale | 'new' | null>(null)

  const sales = lot ? salesOf(lot.id, data.sales) : []
  const draft = { ...blank, ...f, id: lot?.id ?? 'draft', puller_id: isPull ? (f.puller_id ?? 'x') : null } as Lot
  const totalDue = isPull ? pullerTotalDue(draft, sales) : 0

  async function submit(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if ((f.quantity ?? 0) < 1) return setErr('Počet lístkov musí byť aspoň 1')
    const soldCount = sales.reduce((a, s) => a + s.quantity, 0)
    if ((f.quantity ?? 0) < soldCount) return setErr(`Už je predaných ${soldCount} ks – počet nemôže byť menší`)
    if (isPull && !f.puller_id) return setErr('Vyber pullera (kto ti lístky kúpil)')
    setSaving(true)
    try {
      const row: Partial<Lot> = {
        event_id: f.event_id ?? null,
        quantity: f.quantity ?? 1,
        section: f.section ?? null,
        row: f.row ?? null,
        seats: f.seats ?? null,
        face_value: f.face_value ?? null,
        purchase_price: f.purchase_price ?? 0,
        currency: f.currency ?? 'EUR',
        fx_rate: f.fx_rate ?? 1,
        source: f.source ?? null,
        order_number: f.order_number ?? null,
        purchase_date: f.purchase_date ?? null,
        account: f.account ?? null,
        ticket_type: f.ticket_type ?? null,
        status: f.status ?? 'in_stock',
        list_price: f.list_price ?? null,
        list_platforms: f.list_platforms ?? null,
        refunded: f.status === 'cancelled' ? (f.refunded ?? 0) : 0,
        puller_id: isPull ? (f.puller_id ?? null) : null,
        pull_fee: isPull ? (f.pull_fee ?? 0) : 0,
        pull_share_pct: isPull ? (f.pull_share_pct ?? 0) : 0,
        pull_paid: isPull ? (f.pull_paid ?? 0) : 0,
        pull_received: isPull ? !!f.pull_received : false,
        pull_settled: isPull ? !!f.pull_settled : false,
        notes: f.notes ?? null,
      }
      if (lot) await update('lots', lot.id, row)
      else await insert('lots', [row])
      onClose()
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  async function del() {
    if (!lot) return
    if (!confirm(sales.length ? `Zmazať nákup aj s ${sales.length} predajom(-ami)?` : 'Zmazať tento nákup?')) return
    setSaving(true)
    try {
      await remove('lots', [lot.id])
      onClose()
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  const accounts = [...data.lots.map((l) => l.account), ...data.pulls.map((p) => p.account)]

  return (
    <Modal
      wide
      title={lot ? 'Nákup vstupeniek' : 'Nový nákup vstupeniek'}
      onClose={onClose}
      footer={<SaveBar formId="lot-form" onCancel={onClose} onDelete={lot ? del : undefined} saving={saving} />}
    >
      <form id="lot-form" className="grid three" onSubmit={submit}>
        <Field label="Podujatie" span={3}>
          <EventPicker value={f.event_id ?? null} onChange={(v) => set('event_id', v)} />
        </Field>

        <h3 className="span-3">Lístky</h3>
        <Field label="Počet"><NumInput value={f.quantity} onChange={(v) => set('quantity', v ?? 0)} step="1" /></Field>
        <Field label="Sekcia / blok"><TextInput value={f.section} onChange={(v) => set('section', v)} /></Field>
        <Field label="Rad"><TextInput value={f.row} onChange={(v) => set('row', v)} /></Field>
        <Field label="Sedadlá"><TextInput value={f.seats} onChange={(v) => set('seats', v)} placeholder="napr. 12-15" /></Field>
        <Field label="Typ lístka">
          <Select value={f.ticket_type ?? null} onChange={(v) => set('ticket_type', v)} options={TICKET_TYPES} empty="—" />
        </Field>
        <Field label="Nominálna cena / ks"><NumInput value={f.face_value} onChange={(v) => set('face_value', v)} /></Field>

        <h3 className="span-3">Nákup</h3>
        <Field label="Nákupná cena SPOLU (s poplatkami)"><NumInput value={f.purchase_price} onChange={(v) => set('purchase_price', v ?? 0)} /></Field>
        <CurrencyFields
          currency={f.currency ?? 'EUR'}
          fxRate={f.fx_rate ?? 1}
          date={f.purchase_date}
          onChange={(c, r) => { set('currency', c); set('fx_rate', r) }}
        />
        <Field label="Dátum nákupu"><DateInput value={f.purchase_date} onChange={(v) => set('purchase_date', v)} /></Field>
        <Field label="Kúpené cez"><TextInput value={f.source} onChange={(v) => set('source', v)} list="dl-sources" /></Field>
        <Field label="Číslo objednávky"><TextInput value={f.order_number} onChange={(v) => set('order_number', v)} /></Field>
        <Field label="Účet / e-mail, na ktorý je kúpené" span={2}>
          <TextInput value={f.account} onChange={(v) => set('account', v)} list="dl-accounts" />
        </Field>

        <h3 className="span-3">Ponuka</h3>
        <Field label="Stav">
          <Select value={f.status ?? 'in_stock'} onChange={(v) => set('status', v ?? 'in_stock')} options={STATUS} />
        </Field>
        {f.status === 'cancelled' ? (
          <Field label="Vrátená suma (EUR)"><NumInput value={f.refunded} onChange={(v) => set('refunded', v ?? 0)} /></Field>
        ) : (
          <>
            <Field label="Ponuková cena / ks"><NumInput value={f.list_price} onChange={(v) => set('list_price', v)} /></Field>
            <Field label="Ponúkané na"><TextInput value={f.list_platforms} onChange={(v) => set('list_platforms', v)} placeholder="StubHub, Viagogo…" /></Field>
          </>
        )}

        <h3 className="span-3">Pull pre mňa</h3>
        <div className="span-3">
          <Check checked={isPull} onChange={setIsPull} label="Tieto lístky mi kúpil niekto iný (puller) na svoj účet" />
        </div>
        {isPull && (
          <>
            <Field label="Puller"><ContactPicker value={f.puller_id ?? null} onChange={(v) => set('puller_id', v)} placeholder="— vyber —" /></Field>
            <Field label="Poplatok pullerovi (EUR)" hint="pripočíta sa k nákladu"><NumInput value={f.pull_fee} onChange={(v) => set('pull_fee', v ?? 0)} /></Field>
            <Field label="Podiel pullera zo zisku (%)" hint="napr. 50 pri split 50/50"><NumInput value={f.pull_share_pct} onChange={(v) => set('pull_share_pct', v ?? 0)} /></Field>
            <Field label="Už som mu zaplatil (EUR, spolu)"><NumInput value={f.pull_paid} onChange={(v) => set('pull_paid', v ?? 0)} /></Field>
            <div className="field">
              <Check checked={!!f.pull_received} onChange={(v) => set('pull_received', v)} label="Lístky mi už poslal" />
              <Check checked={!!f.pull_settled} onChange={(v) => set('pull_settled', v)} label="Všetko vyrovnané" />
            </div>
            <div className="calc-box">
              Spolu mu patrí: <strong><Money value={totalDue} /></strong>
              <div className="small muted">cena lístkov + poplatok{(f.pull_share_pct ?? 0) > 0 ? ' + podiel z doteraz predaných' : ''}</div>
              {lot && !f.pull_settled && <div>Ešte dlžím: <strong><Money value={pullerOutstanding({ ...draft, pull_settled: false }, sales)} /></strong></div>}
            </div>
          </>
        )}

        <Field label="Poznámka" span={3}><TextArea value={f.notes} onChange={(v) => set('notes', v)} /></Field>

        {lot && (
          <>
            <h3 className="span-3">Predaje <span className="muted small">(na sklade {remainingQty(lot, data.sales)} z {lot.quantity} ks · náklad <Money value={lotCostEur(lot)} />)</span></h3>
            <div className="span-3">
              <SalesList lot={lot} sales={sales} onEdit={setSaleEdit} />
              {remainingQty(lot, data.sales) > 0 && (
                <button type="button" className="btn" onClick={() => setSaleEdit('new')}>+ Zapísať predaj</button>
              )}
            </div>
            <h3 className="span-3">Prílohy</h3>
            <div className="span-3"><Attachments parentType="lot" parentId={lot.id} /></div>
          </>
        )}
        {!lot && <p className="muted small span-3">Predaje a prílohy pridáš po uložení nákupu.</p>}

        <Datalist id="dl-sources" values={[...SOURCES, ...data.lots.map((l) => l.source)]} />
        <Datalist id="dl-accounts" values={accounts} />
        {err && <div className="error span-3">{err}</div>}
      </form>
      {saleEdit && lot && <SaleForm lot={lot} sale={saleEdit === 'new' ? undefined : saleEdit} onClose={() => setSaleEdit(null)} />}
    </Modal>
  )
}

export function SalesList({ lot, sales, onEdit }: { lot: Lot; sales: Sale[]; onEdit(s: Sale): void }) {
  const { update } = useStore()
  if (!sales.length) return <p className="muted small">Zatiaľ nepredané.</p>
  return (
    <div className="sales-list">
      {sales.map((s) => {
        const c = saleCalc(s, lot)
        return (
          <div key={s.id} className="sale-row">
            <button type="button" className="sale-main link" onClick={() => onEdit(s)}>
              <strong>{s.quantity} ks</strong> · {s.platform ?? 'predaj'} · {fmtDate(s.sale_date)} · {fmtMoney(s.payout, s.currency)}
              {' '}<Money value={c.profit} signed />
            </button>
            <label className="toggle">
              <input type="checkbox" checked={s.delivered} onChange={(e) => update('sales', s.id, { delivered: e.target.checked, delivered_date: e.target.checked ? todayISO() : null })} />
              {s.delivered ? <Badge tone="green">doručené</Badge> : <Badge tone="amber">nedoručené</Badge>}
            </label>
            <label className="toggle">
              <input type="checkbox" checked={s.paid} onChange={(e) => update('sales', s.id, { paid: e.target.checked, paid_date: e.target.checked ? todayISO() : null })} />
              {s.paid ? <Badge tone="green">vyplatené</Badge> : <Badge tone="amber">čaká na výplatu</Badge>}
            </label>
          </div>
        )
      })}
    </div>
  )
}
