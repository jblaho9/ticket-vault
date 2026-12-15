import { useEffect, useState } from 'react'
import { useStore, errText } from '../store'
import { fmtDate, todayISO } from '../lib/calc'
import { Field, NumInput, Select } from './ui'
import { EventForm } from '../pages/Events'
import { ContactForm } from '../pages/Contacts'
import type { Attachment } from '../types'

export function EventPicker({ value, onChange }: { value: string | null; onChange(id: string | null): void }) {
  const { data } = useStore()
  const [adding, setAdding] = useState(false)
  const today = todayISO()
  const events = [...data.events].sort((a, b) => {
    const pa = (a.event_date ?? '9999') < today ? 1 : 0
    const pb = (b.event_date ?? '9999') < today ? 1 : 0
    if (pa !== pb) return pa - pb
    return pa ? (b.event_date ?? '').localeCompare(a.event_date ?? '') : (a.event_date ?? '9999').localeCompare(b.event_date ?? '9999')
  })
  return (
    <div className="picker">
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">— vyber podujatie —</option>
        {events.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name} · {fmtDate(e.event_date)}{e.venue ? ` · ${e.venue}` : ''}
          </option>
        ))}
      </select>
      <button type="button" className="btn small" onClick={() => setAdding(true)}>+ Nové</button>
      {adding && (
        <EventForm
          onClose={(id) => {
            setAdding(false)
            if (id) onChange(id)
          }}
        />
      )}
    </div>
  )
}

export function ContactPicker({ value, onChange, placeholder = '— nikto —' }: {
  value: string | null
  onChange(id: string | null): void
  placeholder?: string
}) {
  const { data } = useStore()
  const [adding, setAdding] = useState(false)
  const contacts = [...data.contacts].sort((a, b) => a.name.localeCompare(b.name, 'sk'))
  return (
    <div className="picker">
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{placeholder}</option>
        {contacts.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <button type="button" className="btn small" onClick={() => setAdding(true)}>+ Nový</button>
      {adding && (
        <ContactForm
          onClose={(id) => {
            setAdding(false)
            if (id) onChange(id)
          }}
        />
      )}
    </div>
  )
}

export const CURRENCIES = ['EUR', 'GBP', 'USD', 'CZK', 'PLN', 'HUF', 'CHF', 'DKK', 'SEK', 'NOK', 'MXN', 'ZAR', 'AUD', 'CAD']

/** Currency + conversion rate to EUR, with a button that fetches the ECB rate. */
export function CurrencyFields({ currency, fxRate, date, onChange }: {
  currency: string
  fxRate: number
  date?: string | null
  onChange(currency: string, fxRate: number): void
}) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function fetchRate(cur: string) {
    if (cur === 'EUR') return onChange('EUR', 1)
    setBusy(true)
    setErr(null)
    try {
      const d = date && date <= todayISO() ? date : 'latest'
      const res = await fetch(`https://api.frankfurter.app/${d}?from=${cur}&to=EUR`)
      if (!res.ok) throw new Error('Kurz sa nepodarilo načítať')
      const json = await res.json()
      const rate = json?.rates?.EUR
      if (typeof rate !== 'number') throw new Error('Kurz sa nepodarilo načítať')
      onChange(cur, rate)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Field label="Mena">
        <Select
          value={currency}
          onChange={(v) => {
            const cur = v ?? 'EUR'
            onChange(cur, cur === 'EUR' ? 1 : fxRate)
            if (cur !== 'EUR') fetchRate(cur)
          }}
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
        />
      </Field>
      {currency !== 'EUR' && (
        <Field label={`Kurz (1 ${currency} = ? EUR)`} hint={err ?? (busy ? 'Načítavam kurz ECB…' : undefined)}>
          <div className="picker">
            <NumInput value={fxRate} onChange={(v) => onChange(currency, v ?? 1)} />
            <button type="button" className="btn small" onClick={() => fetchRate(currency)} disabled={busy}>↻</button>
          </div>
        </Field>
      )}
    </>
  )
}

export function Attachments({ parentType, parentId }: { parentType: Attachment['parent_type']; parentId: string }) {
  const { data, backend, insert, remove } = useStore()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const files = data.attachments.filter((a) => a.parent_type === parentType && a.parent_id === parentId)

  async function upload(list: FileList | null) {
    if (!list?.length) return
    setBusy(true)
    setErr(null)
    try {
      for (const file of Array.from(list)) {
        const path = await backend.uploadFile(file)
        await insert('attachments', [{ parent_type: parentType, parent_id: parentId, name: file.name, path }])
      }
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  async function open(a: Attachment) {
    try {
      window.open(await backend.fileUrl(a.path), '_blank')
    } catch (e) {
      setErr(errText(e))
    }
  }

  async function del(a: Attachment) {
    if (!confirm(`Zmazať prílohu ${a.name}?`)) return
    await backend.removeFile(a.path)
    await remove('attachments', [a.id])
  }

  return (
    <div className="attachments">
      {files.map((a) => (
        <div key={a.id} className="attachment">
          <button type="button" className="link" onClick={() => open(a)}>📄 {a.name}</button>
          <button type="button" className="icon-btn" onClick={() => del(a)} aria-label="Zmazať">✕</button>
        </div>
      ))}
      <label className={`btn small ${busy ? 'disabled' : ''}`}>
        {busy ? 'Nahrávam…' : '+ Pridať súbor (PDF, potvrdenie)'}
        <input type="file" multiple hidden onChange={(e) => upload(e.target.files)} disabled={busy} />
      </label>
      {err && <div className="error small">{err}</div>}
    </div>
  )
}

/** Re-renders periodically so "today" based views stay fresh when the app stays open. */
export function useToday() {
  const [t, setT] = useState(todayISO())
  useEffect(() => {
    const id = setInterval(() => setT(todayISO()), 60_000)
    return () => clearInterval(id)
  }, [])
  return t
}
