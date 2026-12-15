import { describe, expect, it } from 'vitest'
import type { Data, Transaction } from '../types'
import { parseTransactionsText } from './csv'

const empty = (): Data => ({ contacts: [], events: [], lots: [], sales: [], pulls: [], transactions: [], attachments: [] })

const text = `Kody ella
10/12/2026 • Subscriptions
+60.00 €

england+
30/11/2026 • Subscriptions
-22.00 €

Skupina 12/26
17/11/2026 • Subscriptions
-47.00 €

arsenal-rent
13/11/2026 • Subscriptions
+24.00 €

simky
13/11/2026 • Subscriptions
-60.00 €

proxies
13/11/2026 • Subscriptions
-18.45 €

arsenal-mebre
13/11/2026 • Subscriptions
-90.00 €

Oasis-signups
12/11/2026 • Subscriptions
+800.00 €`

describe('finance text import', () => {
  it('parses name, date, sign and amount', () => {
    const rows = parseTransactionsText(text, empty())
    expect(rows).toHaveLength(8)
    expect(rows[0]).toMatchObject({ name: 'Kody ella', date: '2026-12-10', kind: 'income', amount: 60, oldCategory: 'Subscriptions' })
    expect(rows[5]).toMatchObject({ name: 'proxies', kind: 'expense', amount: 18.45 })
  })

  it('guesses better categories from the name', () => {
    const cat = Object.fromEntries(parseTransactionsText(text, empty()).map((r) => [r.name, r.category]))
    expect(cat).toEqual({
      'Kody ella': 'Predaj kódov',
      'england+': 'Členstvá / fan kluby',
      'Skupina 12/26': 'Skupiny / cook groups',
      'arsenal-rent': 'Prenájom účtov',
      simky: 'SIM karty / čísla',
      proxies: 'Proxy / VPN',
      'arsenal-mebre': 'Členstvá / fan kluby',
      'Oasis-signups': 'Signupy',
    })
  })

  it('marks already imported entries', () => {
    const t: Transaction = { id: '1', date: '2026-11-13', kind: 'expense', category: 'x', amount: 60, currency: 'EUR', fx_rate: 1, note: 'simky' }
    const rows = parseTransactionsText(text, { ...empty(), transactions: [t] })
    expect(rows.filter((r) => r.duplicate).map((r) => r.name)).toEqual(['simky'])
  })
})
