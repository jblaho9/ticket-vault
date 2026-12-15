import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Backend } from './lib/backend'
import { TABLES, type Data, type TableName, type Tables } from './types'

interface Store {
  data: Data
  backend: Backend
  loading: boolean
  error: string | null
  reload(): Promise<void>
  insert<T extends TableName>(table: T, rows: Partial<Tables[T]>[]): Promise<Tables[T][]>
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<Tables[T]>
  remove(table: TableName, ids: string[]): Promise<void>
  /** Convenience lookups */
  eventById(id: string | null | undefined): Tables['events'] | undefined
  contactById(id: string | null | undefined): Tables['contacts'] | undefined
}

const Ctx = createContext<Store | null>(null)

const empty = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Data

export function StoreProvider({ backend, children }: { backend: Backend; children: ReactNode }) {
  const [data, setData] = useState<Data>(empty)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setData(await backend.loadAll())
      setError(null)
    } catch (e) {
      setError(errText(e))
    } finally {
      setLoading(false)
    }
  }, [backend])

  useEffect(() => {
    reload()
  }, [reload])

  const store = useMemo<Store>(() => {
    const events = new Map(data.events.map((e) => [e.id, e]))
    const contacts = new Map(data.contacts.map((c) => [c.id, c]))
    return {
      data,
      backend,
      loading,
      error,
      reload,
      async insert(table, rows) {
        const created = await backend.insert(table, rows)
        setData((d) => ({ ...d, [table]: [...d[table], ...created] }))
        return created
      },
      async update(table, id, patch) {
        const row = await backend.update(table, id, patch)
        setData((d) => ({ ...d, [table]: (d[table] as { id: string }[]).map((r) => (r.id === id ? row : r)) }))
        return row
      },
      async remove(table, ids) {
        await backend.remove(table, ids)
        const set = new Set(ids)
        setData((d) => {
          const next = { ...d, [table]: (d[table] as { id: string }[]).filter((r) => !set.has(r.id)) }
          // Mirror the database's cascades so the screen stays consistent.
          if (table === 'lots') next.sales = next.sales.filter((s) => !set.has(s.lot_id))
          return next as Data
        })
      },
      eventById: (id) => (id ? events.get(id) : undefined),
      contactById: (id) => (id ? contacts.get(id) : undefined),
    }
  }, [data, backend, loading, error, reload])

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}

export function errText(e: unknown): string {
  if (e instanceof Error) return e.message
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message)
  return String(e)
}
