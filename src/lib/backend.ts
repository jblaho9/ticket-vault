import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js'
import { TABLES, type Data, type TableName, type Tables } from '../types'

/**
 * Data layer. With VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY set, data lives
 * online in Supabase. Without them the app runs in local demo mode and keeps
 * data in this browser's localStorage.
 */
export interface Backend {
  mode: 'supabase' | 'local'
  loadAll(): Promise<Data>
  insert<T extends TableName>(table: T, rows: Partial<Tables[T]>[]): Promise<Tables[T][]>
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<Tables[T]>
  remove(table: TableName, ids: string[]): Promise<void>
  uploadFile(file: File): Promise<string>
  fileUrl(path: string): Promise<string>
  removeFile(path: string): Promise<void>
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// VITE_DEMO=1 forces the local demo mode (for trying things out without touching real data).
const demo = import.meta.env.VITE_DEMO === '1'

export const supabase: SupabaseClient | null = url && key && !demo ? createClient(url, key) : null

const BUCKET = 'tm-attachments'

/** Database table names: prefixed, because the Supabase project also holds other apps' tables. */
const DB: Record<TableName, string> = {
  contacts: 'tm_contacts',
  events: 'tm_events',
  lots: 'tm_lots',
  sales: 'tm_sales',
  pulls: 'tm_pulls',
  transactions: 'tm_transactions',
  attachments: 'tm_attachments',
}

function emptyData(): Data {
  return Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Data
}

class SupabaseBackend implements Backend {
  mode = 'supabase' as const
  private sb: SupabaseClient
  private session: Session
  constructor(sb: SupabaseClient, session: Session) {
    this.sb = sb
    this.session = session
  }

  async loadAll(): Promise<Data> {
    const data = emptyData()
    await Promise.all(
      TABLES.map(async (t) => {
        // Supabase returns max 1000 rows per request: page through.
        const rows: Record<string, unknown>[] = []
        for (let from = 0; ; from += 1000) {
          const { data: page, error } = await this.sb
            .from(DB[t])
            .select('*')
            .order('created_at')
            .range(from, from + 999)
          if (error) throw error
          rows.push(...page)
          if (page.length < 1000) break
        }
        ;(data as Record<string, unknown[]>)[t] = rows.map(normalize)
      }),
    )
    return data
  }

  async insert<T extends TableName>(table: T, rows: Partial<Tables[T]>[]) {
    const out: Tables[T][] = []
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await this.sb
        .from(DB[table])
        .insert(rows.slice(i, i + 500).map(stripForInsert) as never[])
        .select('*')
      if (error) throw error
      out.push(...(data.map(normalize) as unknown as Tables[T][]))
    }
    return out
  }

  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    const { data, error } = await this.sb
      .from(DB[table])
      .update(stripMeta(patch) as never)
      .eq('id', id)
      .select('*')
      .single()
    if (error) throw error
    return normalize(data) as unknown as Tables[T]
  }

  async remove(table: TableName, ids: string[]) {
    if (!ids.length) return
    const { error } = await this.sb.from(DB[table]).delete().in('id', ids)
    if (error) throw error
  }

  async uploadFile(file: File) {
    const safe = file.name.replace(/[^\w.-]+/g, '_')
    const path = `${this.session.user.id}/${crypto.randomUUID()}-${safe}`
    const { error } = await this.sb.storage.from(BUCKET).upload(path, file)
    if (error) throw error
    return path
  }

  async fileUrl(path: string) {
    const { data, error } = await this.sb.storage.from(BUCKET).createSignedUrl(path, 600)
    if (error) throw error
    return data.signedUrl
  }

  async removeFile(path: string) {
    await this.sb.storage.from(BUCKET).remove([path])
  }
}

const LOCAL_KEY = 'ticketmanager-local-db'

class LocalBackend implements Backend {
  mode = 'local' as const
  private data: Data

  constructor() {
    const raw = localStorage.getItem(LOCAL_KEY)
    this.data = { ...emptyData(), ...(raw ? JSON.parse(raw) : {}) }
  }

  private save() {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(this.data))
  }

  async loadAll() {
    return structuredClone(this.data)
  }

  async insert<T extends TableName>(table: T, rows: Partial<Tables[T]>[]) {
    const now = new Date().toISOString()
    const created = rows.map(
      (r) => ({ ...r, id: r.id ?? crypto.randomUUID(), created_at: r.created_at ?? now }) as unknown as Tables[T],
    )
    ;(this.data[table] as Tables[T][]).push(...created)
    this.save()
    return structuredClone(created)
  }

  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    const list = this.data[table] as Tables[T][]
    const i = list.findIndex((r) => r.id === id)
    if (i < 0) throw new Error('Záznam neexistuje')
    list[i] = { ...list[i], ...stripMeta(patch) }
    this.save()
    return structuredClone(list[i])
  }

  async remove(table: TableName, ids: string[]) {
    const set = new Set(ids)
    ;(this.data as Record<string, { id: string }[]>)[table] = this.data[table].filter(
      (r) => !set.has(r.id),
    )
    this.save()
  }

  async uploadFile(): Promise<string> {
    throw new Error('Prílohy fungujú až po pripojení Supabase (online režim).')
  }
  async fileUrl(): Promise<string> {
    throw new Error('Prílohy nie sú v demo režime dostupné.')
  }
  async removeFile() {}
}

export function createBackend(session: Session | null): Backend {
  if (supabase && session) return new SupabaseBackend(supabase, session)
  return new LocalBackend()
}

/** Inserts may carry their own id (import / backup restore). */
function stripForInsert<T extends object>(row: T): T {
  const copy = { ...row } as Record<string, unknown>
  delete copy.user_id
  if (!copy.id) delete copy.id
  if (!copy.created_at) delete copy.created_at
  return copy as T
}

function stripMeta<T extends object>(row: T): T {
  const copy = { ...row } as Record<string, unknown>
  delete copy.id
  delete copy.created_at
  delete copy.user_id
  return copy as T
}

// Postgres numeric columns come back as strings in some setups: coerce them.
const NUMERIC = new Set([
  'quantity', 'face_value', 'purchase_price', 'fx_rate', 'list_price', 'refunded',
  'pull_fee', 'pull_share_pct', 'pull_paid', 'sale_price', 'fee', 'payout', 'cost',
  'received', 'agreed', 'amount',
])

function normalize(row: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...row }
  delete out.user_id
  for (const k of Object.keys(out)) {
    if (NUMERIC.has(k) && out[k] !== null && out[k] !== undefined) out[k] = Number(out[k])
  }
  return out
}
