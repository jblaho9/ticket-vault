export type ID = string

export interface Contact {
  id: ID
  name: string
  contact: string | null
  notes: string | null
  created_at?: string
}

export interface EventRow {
  id: ID
  name: string
  artist: string | null
  venue: string | null
  city: string | null
  event_date: string | null // YYYY-MM-DD
  category: string | null
  notes: string | null
  created_at?: string
}

export type LotStatus = 'in_stock' | 'listed' | 'cancelled'
export type TicketType = 'pdf' | 'mobile' | 'paper' | 'other'

export interface Lot {
  id: ID
  event_id: ID | null
  quantity: number
  section: string | null
  row: string | null
  seats: string | null
  face_value: number | null
  purchase_price: number
  currency: string
  fx_rate: number
  source: string | null
  order_number: string | null
  purchase_date: string | null
  account: string | null
  ticket_type: TicketType | null
  status: LotStatus
  list_price: number | null
  list_platforms: string | null
  refunded: number
  puller_id: ID | null
  pull_fee: number
  pull_share_pct: number
  pull_paid: number
  pull_received: boolean
  pull_settled: boolean
  notes: string | null
  created_at?: string
}

export interface Sale {
  id: ID
  lot_id: ID
  quantity: number
  sale_date: string | null
  platform: string | null
  order_number: string | null
  buyer: string | null
  sale_price: number
  fee: number
  payout: number
  currency: string
  fx_rate: number
  delivery_deadline: string | null
  delivered: boolean
  delivered_date: string | null
  payout_expected: string | null
  paid: boolean
  paid_date: string | null
  notes: string | null
  created_at?: string
}

export type PullDeal = 'fee' | 'split' | 'other'

export interface Pull {
  id: ID
  client_id: ID | null
  event_id: ID | null
  quantity: number
  details: string | null
  account: string | null
  purchase_date: string | null
  cost: number
  agreed: number
  received: number
  currency: string
  fx_rate: number
  deal: PullDeal | null
  deal_note: string | null
  transferred: boolean
  settled: boolean
  notes: string | null
  created_at?: string
}

export interface Transaction {
  id: ID
  date: string
  kind: 'income' | 'expense'
  category: string | null
  amount: number
  currency: string
  fx_rate: number
  note: string | null
  created_at?: string
}

export interface Attachment {
  id: ID
  parent_type: 'lot' | 'sale' | 'pull'
  parent_id: ID
  name: string
  path: string
  created_at?: string
}

export interface Tables {
  contacts: Contact
  events: EventRow
  lots: Lot
  sales: Sale
  pulls: Pull
  transactions: Transaction
  attachments: Attachment
}

export type TableName = keyof Tables

export type Data = { [K in TableName]: Tables[K][] }

export const TABLES: TableName[] = [
  'contacts',
  'events',
  'lots',
  'sales',
  'pulls',
  'transactions',
  'attachments',
]
