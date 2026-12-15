import { useState, type FormEvent } from 'react'
import { useStore, errText } from '../store'
import type { EventRow } from '../types'
import { Datalist, DateInput, Empty, Field, Modal, SaveBar, TextArea, TextInput, useForm, Badge, Money } from '../components/ui'
import { fmtDate, lotState, lotUnitCost, remainingQty, saleCalc, salesOf, todayISO } from '../lib/calc'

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
  const { data } = useStore()
  const [edit, setEdit] = useState<EventRow | 'new' | null>(null)
  const [q, setQ] = useState('')
  const [showPast, setShowPast] = useState(false)
  const today = todayISO()

  const rows = data.events
    .filter((e) => showPast || !e.event_date || e.event_date >= today)
    .filter((e) => !q || [e.name, e.artist, e.venue, e.city].join(' ').toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (showPast ? -1 : 1) * (a.event_date ?? '9999').localeCompare(b.event_date ?? '9999'))

  return (
    <div className="page">
      <div className="page-head">
        <h1>Podujatia</h1>
        <button className="btn primary" onClick={() => setEdit('new')}>+ Podujatie</button>
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Hľadať…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> <span>Aj minulé</span></label>
      </div>
      {rows.length === 0 ? (
        <Empty>Žiadne podujatia.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Dátum</th><th>Podujatie</th><th>Miesto</th><th className="num">Lístky</th><th className="num">Na sklade (cena)</th><th className="num">Zisk</th></tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const lots = data.lots.filter((l) => l.event_id === e.id)
                const total = lots.reduce((a, l) => a + l.quantity, 0)
                const rem = lots.reduce((a, l) => a + remainingQty(l, data.sales), 0)
                const stockCost = lots.reduce((a, l) => {
                  const st = lotState(l, data.sales, e, today)
                  return st === 'in_stock' || st === 'listed' ? a + lotUnitCost(l) * remainingQty(l, data.sales) : a
                }, 0)
                const profit = lots.reduce((a, l) => a + salesOf(l.id, data.sales).reduce((b, s) => b + saleCalc(s, l).profit, 0), 0)
                return (
                  <tr key={e.id} className="clickable" onClick={() => setEdit(e)}>
                    <td className="nowrap">{fmtDate(e.event_date)}</td>
                    <td>
                      <strong>{e.name}</strong>
                      {e.category && <> <Badge>{e.category}</Badge></>}
                      {e.artist && <div className="muted small">{e.artist}</div>}
                    </td>
                    <td>{[e.venue, e.city].filter(Boolean).join(', ') || '—'}</td>
                    <td className="num">{total ? `${rem}/${total}` : '—'}</td>
                    <td className="num"><Money value={stockCost} /></td>
                    <td className="num"><Money value={profit} signed /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <EventForm event={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
