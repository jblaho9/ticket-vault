import { useState, type FormEvent } from 'react'
import { useStore, errText } from '../store'
import type { EventRow } from '../types'
import { useNavigate } from 'react-router-dom'
import { Datalist, DateInput, Empty, Field, Modal, SaveBar, TextArea, TextInput, useForm, Money } from '../components/ui'
import { useToday } from '../components/pickers'
import { MonthGroup, StatusTag, Stub, groupByMonth } from '../components/agenda'
import { lotStatus, needsAttention, pullProfit, pullStatus, remainingQty, saleCalc, salesOf } from '../lib/calc'

export const CATEGORIES = ['Koncert', 'Šport', 'Festival', 'Divadlo', 'Iné']

export function EventForm({ event, onClose }: { event?: EventRow; onClose(id?: string): void }) {
  const { data, insert, update, remove } = useStore()
  const [f, set] = useForm<Partial<EventRow>>(event ?? { category: 'Koncert' })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!f.name?.trim()) return setErr('Zadaj názov podujatia')
    setSaving(true)
    try {
      const row = {
        name: f.name.trim(), artist: f.artist ?? null, venue: f.venue ?? null, city: f.city ?? null,
        event_date: f.event_date ?? null, category: f.category ?? null, notes: f.notes ?? null,
      }
      if (event) {
        await update('events', event.id, row)
        onClose(event.id)
      } else {
        const [created] = await insert('events', [row])
        onClose(created.id)
      }
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  async function del() {
    if (!event) return
    const used = data.lots.filter((l) => l.event_id === event.id).length + data.pulls.filter((p) => p.event_id === event.id).length
    if (!confirm(used ? `Podujatie má ${used} nákup(ov)/pull(ov). Tie ostanú, ale bez podujatia. Zmazať?` : 'Zmazať podujatie?')) return
    setSaving(true)
    try {
      await remove('events', [event.id])
      onClose()
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  return (
    <Modal
      title={event ? 'Upraviť podujatie' : 'Nové podujatie'}
      onClose={() => onClose()}
      footer={<SaveBar formId="event-form" onCancel={() => onClose()} onDelete={event ? del : undefined} saving={saving} />}
    >
      <form id="event-form" className="grid" onSubmit={submit}>
        <Field label="Názov *" span={2}><TextInput value={f.name} onChange={(v) => set('name', v ?? '')} required /></Field>
        <Field label="Dátum"><DateInput value={f.event_date} onChange={(v) => set('event_date', v)} /></Field>
        <Field label="Kategória">
          <TextInput value={f.category} onChange={(v) => set('category', v)} list="dl-categories" />
        </Field>
        <Field label="Umelec / tímy"><TextInput value={f.artist} onChange={(v) => set('artist', v)} list="dl-artists" /></Field>
        <Field label="Miesto (štadión, hala)"><TextInput value={f.venue} onChange={(v) => set('venue', v)} list="dl-venues" /></Field>
        <Field label="Mesto / krajina"><TextInput value={f.city} onChange={(v) => set('city', v)} list="dl-cities" /></Field>
        <Field label="Poznámka" span={2}><TextArea value={f.notes} onChange={(v) => set('notes', v)} /></Field>
        <Datalist id="dl-categories" values={[...CATEGORIES, ...data.events.map((e) => e.category)]} />
        <Datalist id="dl-artists" values={data.events.map((e) => e.artist)} />
        <Datalist id="dl-venues" values={data.events.map((e) => e.venue)} />
        <Datalist id="dl-cities" values={data.events.map((e) => e.city)} />
        {err && <div className="error span-2">{err}</div>}
      </form>
    </Modal>
  )
}


export default function EventsPage() {
  const { data, contactById } = useStore()
  const today = useToday()
  const nav = useNavigate()
  const [edit, setEdit] = useState<EventRow | 'new' | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [showPast, setShowPast] = useState(false)

  const rows = data.events
    .filter((e) => (showPast ? !!e.event_date && e.event_date < today : !e.event_date || e.event_date >= today))
    .filter((e) => !q || [e.name, e.artist, e.venue, e.city].join(' ').toLowerCase().includes(q.toLowerCase()))
  const groups = groupByMonth(rows, (e) => e.event_date, showPast)

  return (
    <div className="page">
      <div className="page-head">
        <h1>Kalendár</h1>
        <button className="btn primary" onClick={() => setEdit('new')}>Pridať podujatie</button>
      </div>
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={!showPast} className={!showPast ? 'on' : ''} onClick={() => setShowPast(false)}>Nadchádzajúce</button>
        <button role="tab" aria-selected={showPast} className={showPast ? 'on' : ''} onClick={() => setShowPast(true)}>Minulé</button>
      </div>
      <div className="toolbar">
        <input className="search" type="search" placeholder="Hľadať podujatie, miesto…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {rows.length === 0 ? (
        <Empty>{showPast ? 'Žiadne minulé podujatia.' : 'Žiadne nadchádzajúce podujatia.'}</Empty>
      ) : (
        groups.map((g) => (
          <MonthGroup key={g.key} label={g.label}>
            {g.items.map((e) => {
              const lots = data.lots.filter((l) => l.event_id === e.id)
              const pulls = data.pulls.filter((p) => p.event_id === e.id)
              const total = lots.reduce((a, l) => a + l.quantity, 0)
              const rem = lots.reduce((a, l) => a + remainingQty(l, data.sales), 0)
              const profit = lots.reduce((a, l) => a + salesOf(l.id, data.sales).reduce((b, s) => b + saleCalc(s, l).profit, 0), 0)
                + pulls.reduce((a, p) => a + pullProfit(p), 0)
              const todo = lots.filter((l) => needsAttention(lotStatus(l, data.sales, e, today))).length
                + pulls.filter((p) => needsAttention(pullStatus(p, e, today))).length
              const isOpen = open === e.id
              return (
                <div key={e.id} className={`event ${isOpen ? 'open' : ''}`}>
                  <button className="row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)}>
                    <Stub date={e.event_date} today={today} />
                    <span className="row-main">
                      <span className="row-title">{e.name}</span>
                      <span className="row-sub">
                        {[e.venue, e.city].filter(Boolean).join(', ') && <span>{[e.venue, e.city].filter(Boolean).join(', ')}</span>}
                        {total > 0 && <span>{rem ? `nepredané ${rem} z ${total} ks` : `predané ${total} ks`}</span>}
                        {pulls.length > 0 && <span>{pulls.length === 1 ? '1 pull' : `${pulls.length} pully`}</span>}
                      </span>
                    </span>
                    <span className="row-end">
                      {(lots.length > 0 || pulls.length > 0) && <span className="amount"><Money value={profit} signed /></span>}
                      {todo > 0 ? <span className="status act">{todo === 1 ? '1 vec na riešenie' : `${todo} veci na riešenie`}</span> : (lots.length + pulls.length > 0 && <span className="status done">Hotovo</span>)}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="event-detail">
                      {lots.length === 0 && pulls.length === 0 && <p className="dim">Zatiaľ bez lístkov a pullov.</p>}
                      {lots.map((l) => (
                        <button key={l.id} className="detail-line" onClick={() => nav(`/vstupenky?f=all&lot=${l.id}`)}>
                          <span>{l.puller_id ? `Pull od ${contactById(l.puller_id)?.name ?? '?'}` : 'Môj nákup'}, {l.quantity} ks{l.account ? `, ${l.account}` : ''}</span>
                          <StatusTag status={lotStatus(l, data.sales, e, today)} />
                        </button>
                      ))}
                      {pulls.map((p) => (
                        <button key={p.id} className="detail-line" onClick={() => nav('/pully')}>
                          <span>Pull pre {contactById(p.client_id)?.name ?? '?'}{p.account ? `, ${p.account}` : ''}</span>
                          <StatusTag status={pullStatus(p, e, today)} />
                        </button>
                      ))}
                      <div className="detail-actions">
                        <button className="btn small" onClick={() => setEdit(e)}>Upraviť podujatie</button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </MonthGroup>
        ))
      )}
      {edit && <EventForm event={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
