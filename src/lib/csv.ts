import Papa from 'papaparse'
import type { Contact, Data, EventRow, Lot, Pull, Sale } from '../types'
import { todayISO } from './calc'

export interface ImportRow {
  eventName: string
  artist: string | null
  account: string | null
  venue: string | null
  date: string | null
  purchasePrice: number
  salePrice: number
  paid: boolean
  transferred: boolean
  duplicate: boolean
}

const num = (v: unknown) => {
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

const pick = (row: Record<string, string>, ...names: string[]) => {
  for (const n of names) {
    const k = Object.keys(row).find((key) => key.trim().toLowerCase() === n.toLowerCase())
    if (k && row[k]?.trim()) return row[k].trim()
  }
  return ''
}

/**
 * Parses an export of the old program (columns: Event Name, Artist, Venue,
 * Date, Source, Purchase Price, Sale Price, Payment Status, Transfer Status).
 * In that export the "Artist" column usually holds the purchase account e-mail.
 */
export function parseLegacyCsv(text: string, data: Data): ImportRow[] {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true })
  const events = new Map(data.events.map((e) => [e.id, e]))
  const existing = new Set(
    data.lots.map((l) => {
      const ev = l.event_id ? events.get(l.event_id) : undefined
      return key(ev?.name ?? '', ev?.event_date ?? null, l.account, l.purchase_price)
    }),
  )
  return parsed.data
    .map((r) => {
      const artistCol = pick(r, 'Artist')
      const isEmail = artistCol.includes('@')
      const rawDate = pick(r, 'Date', 'Event Date')
      const date = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : null
      const row: ImportRow = {
        eventName: pick(r, 'Event Name', 'Event'),
        artist: isEmail ? null : artistCol || null,
        account: isEmail ? artistCol : pick(r, 'Account', 'Email') || null,
        venue: pick(r, 'Venue') || null,
        date,
        purchasePrice: num(pick(r, 'Purchase Price', 'Cost')),
        salePrice: num(pick(r, 'Sale Price')),
        paid: /^paid$/i.test(pick(r, 'Payment Status')),
        transferred: /^transferred$/i.test(pick(r, 'Transfer Status')),
        duplicate: false,
      }
      row.duplicate = existing.has(key(row.eventName, row.date, row.account, row.purchasePrice))
      return row
    })
    .filter((r) => r.eventName)
}

function key(name: string, date: string | null, account: string | null, price: number) {
  return [name.trim().toLowerCase(), date ?? '', (account ?? '').toLowerCase(), price.toFixed(2)].join('|')
}

export interface ImportPlan {
  events: Partial<EventRow>[]
  lots: Partial<Lot>[]
  sales: Partial<Sale>[]
}

/** Turns parsed rows into ready-to-insert records (ids generated here). */
export function planImport(rows: ImportRow[], data: Data): ImportPlan {
  const today = todayISO()
  const eventIdByKey = new Map<string, string>()
  for (const e of data.events) eventIdByKey.set(evKey(e.name, e.event_date), e.id)
  const events: Partial<EventRow>[] = []
  const lots: Partial<Lot>[] = []
  const sales: Partial<Sale>[] = []

  rows.filter((r) => !r.duplicate).forEach((r) => {
    const k = evKey(r.eventName, r.date)
    let eventId = eventIdByKey.get(k)
    if (!eventId) {
      eventId = crypto.randomUUID()
      eventIdByKey.set(k, eventId)
      events.push({ id: eventId, name: r.eventName, artist: r.artist, venue: r.venue, event_date: r.date, category: guessCategory(r.eventName) })
    }
    const lotId = crypto.randomUUID()
    lots.push({
      id: lotId,
      event_id: eventId,
      quantity: 1,
      purchase_price: r.purchasePrice,
      currency: 'EUR',
      fx_rate: 1,
      account: r.account,
      status: 'in_stock',
      refunded: 0,
      pull_fee: 0,
      pull_share_pct: 0,
      pull_paid: 0,
      pull_received: false,
      pull_settled: false,
      notes: 'Importované zo starého programu (počet lístkov skontroluj)',
    })
    if (r.salePrice > 0) {
      const saleDate = r.date && r.date < today ? r.date : today
      sales.push({
        lot_id: lotId,
        quantity: 1,
        sale_date: saleDate,
        sale_price: r.salePrice,
        fee: 0,
        payout: r.salePrice,
        currency: 'EUR',
        fx_rate: 1,
        delivered: r.transferred,
        paid: r.paid,
        notes: 'Importované – dátum predaja je odhad',
      })
    }
  })
  return { events, lots, sales }
}

const evKey = (name: string, date: string | null) => `${name.trim().toLowerCase()}|${date ?? ''}`

// ---------- Pulls pasted as text from the old program ----------

export interface PullImportRow {
  eventName: string
  date: string | null
  clientName: string
  clientContact: string | null
  account: string | null
  amount: number
  paid: boolean
  transferred: boolean
  duplicate: boolean
}

/** DD/MM/YYYY, D.M.YYYY or YYYY-MM-DD → YYYY-MM-DD */
export function parseDate(s: string): string | null {
  const t = s.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null
}

const pullKey = (event: string, date: string | null, account: string | null, client: string) =>
  [event.trim().toLowerCase(), date ?? '', (account ?? '').toLowerCase(), client.trim().toLowerCase()].join('|')

/**
 * Parses pulls copied from the old program's table. Columns (tab separated):
 * event, date, client ("name,contact,..."), account, amount, payment status, transfer status.
 */
export function parsePullsText(text: string, data: Data): PullImportRow[] {
  const events = new Map(data.events.map((e) => [e.id, e]))
  const contacts = new Map(data.contacts.map((c) => [c.id, c]))
  const existing = new Set(
    data.pulls.map((p) => {
      const ev = p.event_id ? events.get(p.event_id) : undefined
      return pullKey(ev?.name ?? '', ev?.event_date ?? null, p.account, contacts.get(p.client_id ?? '')?.name ?? '')
    }),
  )
  const seen = new Set<string>()
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/🔄/gu, '').trim())
    .filter(Boolean)
    .map((line) => (line.includes('\t') ? line.split('\t') : line.split(/ {2,}/)).map((c) => c.trim()))
    .filter((cells) => cells.length >= 5 && parseDate(cells[1]) !== null)
    .map((cells) => {
      const [eventName, date, client, account, amount, payment = '', transfer = ''] = cells
      const parts = client.split(',').map((s) => s.trim()).filter(Boolean)
      const row: PullImportRow = {
        eventName,
        date: parseDate(date),
        clientName: parts[0] ?? '?',
        clientContact: parts.slice(1).join(', ') || null,
        account: account || null,
        amount: num(amount.replace(/[^\d.,-]/g, '')),
        paid: /^paid/i.test(payment),
        transferred: /^transferred/i.test(transfer),
        duplicate: false,
      }
      const k = pullKey(row.eventName, row.date, row.account, row.clientName)
      row.duplicate = existing.has(k) || seen.has(k)
      seen.add(k)
      return row
    })
}

export function planPullImport(rows: PullImportRow[], data: Data) {
  const eventIdByKey = new Map<string, string>()
  for (const e of data.events) eventIdByKey.set(evKey(e.name, e.event_date), e.id)
  const contactIdByName = new Map<string, string>()
  for (const c of data.contacts) contactIdByName.set(c.name.trim().toLowerCase(), c.id)
  const events: Partial<EventRow>[] = []
  const contacts: Partial<Contact>[] = []
  const pulls: Partial<Pull>[] = []

  for (const r of rows.filter((x) => !x.duplicate)) {
    const ek = evKey(r.eventName, r.date)
    let eventId = eventIdByKey.get(ek)
    if (!eventId) {
      eventId = crypto.randomUUID()
      eventIdByKey.set(ek, eventId)
      events.push({ id: eventId, name: r.eventName, event_date: r.date, category: guessCategory(r.eventName) })
    }
    const ck = r.clientName.trim().toLowerCase()
    let clientId = contactIdByName.get(ck)
    if (!clientId) {
      clientId = crypto.randomUUID()
      contactIdByName.set(ck, clientId)
      contacts.push({ id: clientId, name: r.clientName, contact: r.clientContact })
    }
    pulls.push({
      event_id: eventId,
      client_id: clientId,
      quantity: 1,
      account: r.account,
      cost: 0,
      agreed: r.amount,
      received: r.paid ? r.amount : 0,
      currency: 'EUR',
      fx_rate: 1,
      deal: 'fee',
      transferred: r.transferred,
      settled: r.paid,
      notes: 'Importované zo starého programu',
    })
  }
  return { events, contacts, pulls }
}

// ---------- Income / expenses pasted from the old program ----------

export interface TxImportRow {
  name: string
  date: string
  kind: 'income' | 'expense'
  amount: number
  category: string
  oldCategory: string | null
  duplicate: boolean
}

/** Picks a meaningful category from the entry's name (the old program used "Subscriptions" for all). */
export function guessTxCategory(name: string, kind: 'income' | 'expense'): string {
  const n = name.toLowerCase()
  if (/k[oó]d|code|presale/.test(n)) return kind === 'income' ? 'Predaj kódov' : 'Presale kódy'
  if (/sign.?up/.test(n)) return kind === 'income' ? 'Signupy' : 'Signupy'
  if (/rent|pren[aá]j/.test(n)) return kind === 'income' ? 'Prenájom účtov' : 'Prenájom účtov'
  if (/prox|vpn/.test(n)) return 'Proxy / VPN'
  if (/sim|[cč][ií]sl/.test(n)) return 'SIM karty / čísla'
  if (/skupin|group|discord|cook/.test(n)) return 'Skupiny / cook groups'
  if (/memb|mebre|[cč]lens|\+|klub|club|fan/.test(n)) return 'Členstvá / fan kluby'
  if (/soft|bot|predplat|subscri/.test(n)) return 'Softvér / predplatné'
  return kind === 'income' ? 'Iné príjmy' : 'Iné výdavky'
}

/**
 * Parses entries like:
 *   Kody ella
 *   10/12/2026 • Subscriptions
 *   +60.00 €
 * Also accepts one entry per line separated by tabs: name, date, [category], amount.
 */
export function parseTransactionsText(text: string, data: Data): TxImportRow[] {
  const existing = new Set(data.transactions.map((t) => txKey(t.note ?? '', t.date, t.kind === 'income' ? t.amount : -t.amount)))
  const lines = text.split(/\r?\n/).map((l) => l.trim())
  const out: TxImportRow[] = []
  const amountRe = /^([+\-−–]?)\s*([\d\s.,]+)\s*(€|eur)?$/i
  const push = (name: string, dateStr: string, oldCat: string | null, amountStr: string) => {
    const date = parseDate(dateStr)
    const m = amountStr.replace(/\s*€\s*$/, '').trim().match(/^([+\-−–]?)\s*([\d\s.,]+)$/)
    if (!date || !m || !name) return
    const signed = (m[1] && m[1] !== '+' ? -1 : 1) * num(m[2].replace(/\s/g, ''))
    const kind = signed >= 0 ? 'income' : 'expense'
    const k = txKey(name, date, signed)
    out.push({ name, date, kind, amount: Math.abs(signed), category: guessTxCategory(name, kind), oldCategory: oldCat, duplicate: existing.has(k) })
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.includes('\t')) {
      const cells = line.split('\t').map((c) => c.trim()).filter(Boolean)
      if (cells.length >= 3 && parseDate(cells[1])) {
        push(cells[0], cells[1], cells.length > 3 ? cells[2] : null, cells[cells.length - 1])
        continue
      }
    }
    const dm = line.match(/^(\d{1,2}[/.]\d{1,2}[/.]\d{4}|\d{4}-\d{2}-\d{2})\s*(?:[•·|-]\s*(.*))?$/)
    if (!dm) continue
    let j = i - 1
    while (j >= 0 && !lines[j]) j--
    let k = i + 1
    while (k < lines.length && !lines[k]) k++
    if (j >= 0 && k < lines.length && amountRe.test(lines[k])) {
      push(lines[j], dm[1], dm[2]?.trim() || null, lines[k])
      i = k
    }
  }
  return out
}

const txKey = (name: string, date: string, signed: number) => [name.trim().toLowerCase(), date, signed.toFixed(2)].join('|')

export function guessCategory(name: string): string {
  const n = name.toLowerCase()
  if (/cricket|football|futbal|soccer|olymp|nba|nhl|tennis|f1|\b[a-z]{3}-[a-z]{3}\b|vs\.?/.test(n)) return 'Šport'
  return 'Koncert'
}

// ---------- Export ----------

export function toCsv(rows: object[]): string {
  return Papa.unparse(rows as Record<string, unknown>[], { delimiter: ';' })
}

export function download(filename: string, content: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([type.startsWith('text/csv') ? '﻿' + content : content], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
