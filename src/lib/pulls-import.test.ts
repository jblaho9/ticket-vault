import { describe, expect, it } from 'vitest'
import type { Contact, Data, EventRow, Pull } from '../types'
import { parseDate, parsePullsText, planPullImport } from './csv'
import { pullClientOwes } from './calc'

const empty = (): Data => ({ contacts: [], events: [], lots: [], sales: [], pulls: [], transactions: [], attachments: [] })

const text = [
  'U2 mexico\t26/02/2027\tklient@example.com\tacc1 (ticketmaster.mx)\t20.00 €\tPaid 🔄\tNot Transferred 🔄\t',
  'U2 mexico\t26/02/2027\tklient@example.com\tacc2 (ticketmaster.mx)\t20.00 €\tPaid 🔄\tNot Transferred 🔄\t',
  'U2 milano\t05/07/2027\tjano\tacc3 (ticketmaster.it)\t0.00 €\tWaiting for Payment 🔄\tNot Transferred 🔄\t',
  'Cricket-eng-nz\t27/10/2027\tlaček,lacek@example.com,0900111222\tacc4 (icc.cricket)\t15.00 €\tPaid 🔄\tTransferred 🔄\t',
  'Cricket-Super 7\t01/11/2027\tlombo\tacc5 (icc.cricket)\t35.00 €\tWaiting for Payment 🔄\tNot Transferred 🔄',
].join('\n')

describe('pull text import', () => {
  it('parses dates', () => {
    expect(parseDate('26/02/2027')).toBe('2027-02-26')
    expect(parseDate('5.7.2027')).toBe('2027-07-05')
    expect(parseDate('2027-07-05T00:00')).toBe('2027-07-05')
    expect(parseDate('idk')).toBeNull()
  })

  it('parses rows, client contact and statuses', () => {
    const rows = parsePullsText(text, empty())
    expect(rows).toHaveLength(5)
    expect(rows[3]).toMatchObject({ eventName: 'Cricket-eng-nz', date: '2027-10-27', clientName: 'laček', clientContact: 'lacek@example.com, 0900111222', account: 'acc4 (icc.cricket)', amount: 15, paid: true, transferred: true })
    expect(rows[4]).toMatchObject({ amount: 35, paid: false, transferred: false })
  })

  it('creates shared events/contacts and tracks what clients owe', () => {
    const plan = planPullImport(parsePullsText(text, empty()), empty())
    expect(plan.pulls).toHaveLength(5)
    expect(plan.events).toHaveLength(4)
    expect(plan.contacts).toHaveLength(4)
    const unpaid = plan.pulls[4] as Pull
    expect(unpaid).toMatchObject({ agreed: 35, received: 0, settled: false })
    expect(pullClientOwes(unpaid)).toBe(35)
    expect(pullClientOwes(plan.pulls[0] as Pull)).toBe(0)
  })

  it('skips pulls that were already imported', () => {
    const plan = planPullImport(parsePullsText(text, empty()), empty())
    const d = { ...empty(), events: plan.events as EventRow[], contacts: plan.contacts as Contact[], pulls: plan.pulls as Pull[] }
    expect(parsePullsText(text, d).every((r) => r.duplicate)).toBe(true)
  })
})
