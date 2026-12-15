import { describe, expect, it } from 'vitest'
import type { Data, EventRow, Lot, Pull, Sale, Transaction } from '../types'
import { alerts, ledger, lotState, monthlySummary, overview, pullerOutstanding, pullProfit, remainingQty, saleCalc } from './calc'
import { parseLegacyCsv, planImport } from './csv'

const ev = (id: string, date: string, name = 'Koncert'): EventRow => ({ id, name, artist: null, venue: null, city: null, event_date: date, category: 'Koncert', notes: null })

const lot = (p: Partial<Lot>): Lot => ({
  id: 'L1', event_id: 'E1', quantity: 2, section: null, row: null, seats: null, face_value: null, purchase_price: 200, currency: 'EUR', fx_rate: 1,
  source: null, order_number: null, purchase_date: '2026-11-01', account: null, ticket_type: 'mobile', status: 'in_stock', list_price: null,
  list_platforms: null, refunded: 0, puller_id: null, pull_fee: 0, pull_share_pct: 0, pull_paid: 0, pull_received: false, pull_settled: false, notes: null, ...p,
})

const sale = (p: Partial<Sale>): Sale => ({
  id: 'S1', lot_id: 'L1', quantity: 1, sale_date: '2026-12-01', platform: 'StubHub', order_number: null, buyer: null, sale_price: 180, fee: 30,
  payout: 150, currency: 'EUR', fx_rate: 1, delivery_deadline: null, delivered: false, delivered_date: null, payout_expected: null, paid: false,
  paid_date: null, notes: null, ...p,
})

const data = (p: Partial<Data>): Data => ({ contacts: [], events: [], lots: [], sales: [], pulls: [], transactions: [], attachments: [], ...p })

describe('sales profit', () => {
  it('uses per-ticket cost of the lot', () => {
    const c = saleCalc(sale({}), lot({}))
    expect(c.cost).toBe(100)
    expect(c.profit).toBe(50)
  })

  it('includes puller fee in cost and deducts puller profit share', () => {
    const l = lot({ puller_id: 'C1', pull_fee: 20, pull_share_pct: 50 }) // cost 220 → 110/ticket
    const c = saleCalc(sale({ payout: 210 }), l)
    expect(c.grossProfit).toBe(100)
    expect(c.pullerShare).toBe(50)
    expect(c.profit).toBe(50)
  })

  it('puller does not share a loss', () => {
    const l = lot({ puller_id: 'C1', pull_share_pct: 50 })
    expect(saleCalc(sale({ payout: 60 }), l).pullerShare).toBe(0)
  })

  it('converts foreign currency', () => {
    const c = saleCalc(sale({ payout: 100, currency: 'GBP', fx_rate: 1.2 }), lot({}))
    expect(c.payoutEur).toBeCloseTo(120)
  })
})

describe('puller balance', () => {
  it('owes ticket price + fee + share minus paid', () => {
    const l = lot({ puller_id: 'C1', pull_fee: 20, pull_share_pct: 50, pull_paid: 100 })
    const s = [sale({ payout: 210 })]
    // 200 tickets + 20 fee + 50 share - 100 paid
    expect(pullerOutstanding(l, s)).toBe(170)
    expect(pullerOutstanding({ ...l, pull_settled: true }, s)).toBe(0)
  })
})

describe('stock state', () => {
  it('tracks remaining tickets and expiry', () => {
    const l = lot({})
    const s = [sale({})]
    expect(remainingQty(l, s)).toBe(1)
    expect(lotState(l, s, ev('E1', '2027-01-01'), '2026-12-15')).toBe('in_stock')
    expect(lotState(l, s, ev('E1', '2026-12-10'), '2026-12-15')).toBe('expired')
    expect(lotState(l, [sale({ quantity: 2 })], ev('E1', '2026-12-10'), '2026-12-15')).toBe('sold')
  })
})

describe('monthly summary', () => {
  it('combines sales, pulls, expenses and losses per month', () => {
    const pull: Pull = { id: 'P1', client_id: null, event_id: null, quantity: 2, details: null, account: null, purchase_date: '2026-12-05', cost: 100, agreed: 140, received: 140, currency: 'EUR', fx_rate: 1, deal: 'fee', deal_note: null, transferred: true, settled: true, notes: null }
    const tx: Transaction = { id: 'T1', date: '2026-12-10', kind: 'expense', category: 'Proxy', amount: 15, currency: 'EUR', fx_rate: 1, note: null }
    const d = data({
      events: [ev('E1', '2026-12-12'), ev('E2', '2027-02-01')],
      lots: [lot({}), lot({ id: 'L2', event_id: 'E2', quantity: 1, purchase_price: 80 })],
      sales: [sale({ sale_date: '2026-12-01' })],
      pulls: [pull],
      transactions: [tx],
    })
    const months = monthlySummary(ledger(d, '2026-12-15'))
    const dec = months.find((m) => m.month === '2026-12')!
    expect(dec.salesProfit).toBe(50)
    expect(dec.pullsProfit).toBe(40)
    expect(dec.expenses).toBe(15)
    expect(dec.losses).toBe(100) // 1 unsold ticket of E1 after the event
    expect(dec.net).toBe(50 + 40 - 15 - 100)
    expect(pullProfit(pull)).toBe(40)
    expect(overview(d, '2026-12-15').stockValue).toBe(80)
  })

  it('cancelled lot counts cost minus refund as loss', () => {
    const d = data({ events: [ev('E1', '2026-12-20')], lots: [lot({ status: 'cancelled', refunded: 150 })] })
    const m = monthlySummary(ledger(d, '2026-12-15'))[0]
    expect(m.losses).toBe(50)
  })
})

describe('alerts', () => {
  it('warns about unsold tickets close to the event', () => {
    const d = data({ events: [ev('E1', '2026-12-18')], lots: [lot({})] })
    expect(alerts(d, '2026-12-15').some((a) => a.text.includes('nepredaných'))).toBe(true)
  })
})

describe('legacy CSV import', () => {
  const csv = `Event Name,Artist,Venue,Date,Source,Purchase Price,Sale Price,Payment Status,Transfer Status
"DEN-POR","","dansko",2026-10-13T00:00:00+00:00,BOUGHT,94,105,Paid,Transferred
"U2","iamlaurensmith3@gmail.com","mexico",2027-02-26T00:00:00+00:00,BOUGHT,155,260,Waiting for Payment,Pending Transfer
"ENG-NOR","a@x.com","wembley",2027-03-30T00:00:00+00:00,BOUGHT,108.2,0,Waiting for Payment,Not Transferred
"ENG-NOR","b@x.com","wembley",2027-03-30T00:00:00+00:00,BOUGHT,156.4,0,Waiting for Payment,Not Transferred`

  it('parses rows, accounts and statuses', () => {
    const rows = parseLegacyCsv(csv, data({}))
    expect(rows).toHaveLength(4)
    expect(rows[1]).toMatchObject({ eventName: 'U2', account: 'iamlaurensmith3@gmail.com', date: '2027-02-26', purchasePrice: 155, salePrice: 260, paid: false, transferred: false })
    expect(rows[0]).toMatchObject({ paid: true, transferred: true, account: null })
  })

  it('groups same event into one and creates sales only for sold rows', () => {
    const plan = planImport(parseLegacyCsv(csv, data({})), data({}))
    expect(plan.events).toHaveLength(3)
    expect(plan.lots).toHaveLength(4)
    expect(plan.sales).toHaveLength(2)
    expect(plan.events.find((e) => e.name === 'ENG-NOR')?.category).toBe('Šport')
  })

  it('skips rows that already exist', () => {
    const plan = planImport(parseLegacyCsv(csv, data({})), data({}))
    const existing = data({ events: plan.events as EventRow[], lots: plan.lots as Lot[] })
    expect(parseLegacyCsv(csv, existing).every((r) => r.duplicate)).toBe(true)
  })
})
