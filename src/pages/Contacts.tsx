import { useState, type FormEvent } from 'react'
import { useStore, errText } from '../store'
import type { Contact } from '../types'
import { Empty, Field, Modal, Money, TextArea, TextInput, useForm } from '../components/ui'
import { pullClientOwes, pullerOutstanding, pullProfit } from '../lib/calc'

export function ContactForm({ contact, onClose }: { contact?: Contact; onClose(id?: string): void }) {
  const { insert, update, remove } = useStore()
  const [f, set] = useForm<Partial<Contact>>(contact ?? {})
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!f.name?.trim()) return setErr('Zadaj meno')
    setSaving(true)
    try {
      const row = { name: f.name.trim(), contact: f.contact ?? null, notes: f.notes ?? null }
      if (contact) {
        await update('contacts', contact.id, row)
        onClose(contact.id)
      } else {
        const [c] = await insert('contacts', [row])
        onClose(c.id)
      }
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  async function del() {
    if (!contact || !confirm('Zmazať kontakt? Pully s ním ostanú, len bez mena.')) return
    await remove('contacts', [contact.id])
    onClose()
  }

  return (
    <Modal
      title={contact ? 'Upraviť kontakt' : 'Nový kontakt'}
      onClose={() => onClose()}
      footer={
        <>
          {contact && <button type="button" className="btn danger ghost" onClick={del}>Zmazať</button>}
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={() => onClose()}>Zrušiť</button>
          <button type="submit" form="contact-form" className="btn primary" disabled={saving}>Uložiť</button>
        </>
      }
    >
      <form id="contact-form" className="grid" onSubmit={submit}>
        <Field label="Meno / prezývka *" span={2}><TextInput value={f.name} onChange={(v) => set('name', v ?? '')} required /></Field>
        <Field label="Kontakt (tel., IG, Discord…)" span={2}><TextInput value={f.contact} onChange={(v) => set('contact', v)} /></Field>
        <Field label="Poznámka" span={2}><TextArea value={f.notes} onChange={(v) => set('notes', v)} /></Field>
        {err && <div className="error span-2">{err}</div>}
      </form>
    </Modal>
  )
}

export default function ContactsPage() {
  const { data } = useStore()
  const [edit, setEdit] = useState<Contact | 'new' | null>(null)
  const rows = [...data.contacts].sort((a, b) => a.name.localeCompare(b.name, 'sk'))
  return (
    <div className="page">
      <div className="page-head">
        <h1>Kontakty</h1>
        <button className="btn primary" onClick={() => setEdit('new')}>+ Kontakt</button>
      </div>
      <p className="muted">Ľudia, pre ktorých pulluješ, a pulleri, ktorí kupujú pre teba.</p>
      {rows.length === 0 ? (
        <Empty>Zatiaľ žiadne kontakty.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Meno</th><th>Kontakt</th><th className="num">Pully pre neho</th><th className="num">Môj zisk z nich</th><th className="num">Dlží mi</th><th className="num">Pulloval pre mňa</th><th className="num">Dlžím mu</th></tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const forThem = data.pulls.filter((p) => p.client_id === c.id)
                const forMe = data.lots.filter((l) => l.puller_id === c.id)
                return (
                  <tr key={c.id} className="clickable" onClick={() => setEdit(c)}>
                    <td><strong>{c.name}</strong>{c.notes && <div className="muted small">{c.notes}</div>}</td>
                    <td>{c.contact ?? '—'}</td>
                    <td className="num">{forThem.length}</td>
                    <td className="num"><Money value={forThem.reduce((a, p) => a + pullProfit(p), 0)} signed /></td>
                    <td className="num"><Money value={forThem.reduce((a, p) => a + pullClientOwes(p), 0)} /></td>
                    <td className="num">{forMe.length}</td>
                    <td className="num"><Money value={forMe.reduce((a, l) => a + pullerOutstanding(l, data.sales), 0)} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <ContactForm contact={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
