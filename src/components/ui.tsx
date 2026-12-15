import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Modal({ title, onClose, children, footer, wide }: {
  title: string
  onClose(): void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.classList.add('modal-open')
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('modal-open')
    }
  }, [onClose])
  // Portal: a modal opened from inside another modal's form must not nest <form>s.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zavrieť">✕</button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

type Setter<T> = <K extends keyof T>(k: K, v: T[K]) => void

/** Small form-state helper: `const [f, set] = useForm(initial)` */
export function useForm<T extends object>(initial: T): [T, Setter<T>, (v: T) => void] {
  const [f, setF] = useState(initial)
  const set: Setter<T> = (k, v) => setF((p) => ({ ...p, [k]: v }))
  return [f, set, setF]
}

export function Field({ label, children, hint, span }: { label: string; children: ReactNode; hint?: ReactNode; span?: 2 | 3 }) {
  return (
    <label className={`field ${span ? 'span-' + span : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function TextInput({ value, onChange, list, placeholder, type = 'text', required }: {
  value: string | null | undefined
  onChange(v: string | null): void
  list?: string
  placeholder?: string
  type?: string
  required?: boolean
}) {
  return (
    <input
      type={type}
      value={value ?? ''}
      list={list}
      placeholder={placeholder}
      required={required}
      onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
    />
  )
}

export function NumInput({ value, onChange, step = 'any', placeholder }: {
  value: number | null | undefined
  onChange(v: number | null): void
  step?: string
  placeholder?: string
}) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value))
  useEffect(() => {
    const parsed = parseNum(text)
    if (parsed !== (value ?? null)) setText(value === null || value === undefined ? '' : String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      inputMode="decimal"
      step={step}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(parseNum(e.target.value))
      }}
    />
  )
}

function parseNum(s: string): number | null {
  if (s.trim() === '') return null
  const n = parseFloat(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function DateInput({ value, onChange }: { value: string | null | undefined; onChange(v: string | null): void }) {
  return <input type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} />
}

export function Select<V extends string>({ value, onChange, options, empty }: {
  value: V | null | undefined
  onChange(v: V | null): void
  options: { value: V; label: string }[]
  empty?: string
}) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as V | null)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

export function TextArea({ value, onChange }: { value: string | null | undefined; onChange(v: string | null): void }) {
  return <textarea rows={2} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} />
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'green' | 'red' | 'amber' | 'blue' | 'violet'; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function Money({ value, signed }: { value: number; signed?: boolean }) {
  const cls = signed ? (value > 0.004 ? 'pos' : value < -0.004 ? 'neg' : '') : ''
  const txt = new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(Math.round(value * 100) / 100 || 0)
  return <span className={`money ${cls}`}>{signed && value > 0.004 ? '+' : ''}{txt}</span>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function SaveBar({ formId, onCancel, onDelete, saving, label = 'Uložiť' }: {
  formId: string
  onCancel(): void
  onDelete?: () => void
  saving?: boolean
  label?: string
}) {
  return (
    <>
      {onDelete && (
        <button type="button" className="btn danger ghost" onClick={onDelete} disabled={saving}>Zmazať</button>
      )}
      <span className="spacer" />
      <button type="button" className="btn ghost" onClick={onCancel} disabled={saving}>Zrušiť</button>
      <button type="submit" form={formId} className="btn primary" disabled={saving}>
        {saving ? 'Ukladám…' : label}
      </button>
    </>
  )
}

export function Datalist({ id, values }: { id: string; values: (string | null | undefined)[] }) {
  const uniq = [...new Set(values.filter((v): v is string => !!v && v.trim() !== ''))].sort()
  return (
    <datalist id={id}>
      {uniq.map((v) => <option key={v} value={v} />)}
    </datalist>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'pos' | 'neg' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}
