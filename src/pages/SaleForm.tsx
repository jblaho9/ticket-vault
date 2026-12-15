import { useState, type FormEvent } from 'react'
import { useStore, errText } from '../store'
import type { Lot, Sale } from '../types'
import { Check, Datalist, DateInput, Field, Modal, Money, NumInput, SaveBar, TextArea, TextInput, useForm } from '../components/ui'
import { Attachments, CurrencyFields } from '../components/pickers'
import { remainingQty, saleCalc, todayISO } from '../lib/calc'

export const PLATFORMS = ['StubHub', 'Viagogo', 'Ticketswap', 'Vivid Seats', 'SeatGeek', 'Gigsberg', 'Fanpass', 'Lysted', 'Tixstock', 'Facebook', 'Instagram', 'Súkromne']

export function SaleForm({ lot, sale, onClose }: { lot: Lot; sale?: Sale; onClose(): void }) {
  const { data, insert, update, remove } = useStore()
  const maxQty = remainingQty(lot, data.sales) + (sale?.quantity ?? 0)
  const [f, set] = useForm<Partial<Sale>>(
    sale ?? {
      quantity: maxQty || 1,
      sale_date: todayISO(),
      currency: 'EUR',
      fx_rate: 1,
      sale_price: 0,
      fee: 0,
      payout: 0,
      delivered: false,
      paid: false,
    },
  )
  // Payout follows "price - fee" until edited by hand.
  const [payoutManual, setPayoutManual] = useState(!!sale && Math.abs((sale.sale_price - sale.fee) - sale.payout) > 0.004)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const setPrice = (price: number | null, fee: number | null) => {
    set('sale_price', price ?? 0)
    set('fee', fee ?? 0)
    if (!payoutManual) set('payout', Math.round(((price ?? 0) - (fee ?? 0)) * 100) / 100)
  }

  const preview = saleCalc({ ...(f as Sale), quantity: f.quantity ?? 1 }, lot)

  async function submit(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    const qty = f.quantity ?? 0
    if (qty < 1) return setErr('Počet musí byť aspoň 1')
    if (qty > maxQty) return setErr(`Na sklade je len ${maxQty} ks`)
    setSaving(true)
    try {
      const row: Partial<Sale> = {
        lot_id: lot.id,
        quantity: qty,
        sale_date: f.sale_date ?? null,
        platform: f.platform ?? null,
        order_number: f.order_number ?? null,
        buyer: f.buyer ?? null,
        sale_price: f.sale_price ?? 0,
        fee: f.fee ?? 0,
        payout: f.payout ?? 0,
        currency: f.currency ?? 'EUR',
        fx_rate: f.fx_rate ?? 1,
        delivery_deadline: f.delivery_deadline ?? null,
        delivered: !!f.delivered,
        delivered_date: f.delivered ? (f.delivered_date ?? todayISO()) : null,
        payout_expected: f.payout_expected ?? null,
        paid: !!f.paid,
        paid_date: f.paid ? (f.paid_date ?? todayISO()) : null,
        notes: f.notes ?? null,
      }
      if (sale) await update('sales', sale.id, row)
      else await insert('sales', [row])
      onClose()
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  async function del() {
    if (!sale || !confirm('Zmazať tento predaj? Lístky sa vrátia na sklad.')) return
    setSaving(true)
    try {
      await remove('sales', [sale.id])
      onClose()
    } catch (e) {
      setErr(errText(e))
      setSaving(false)
    }
  }

  return (
    <Modal
      title={sale ? 'Upraviť predaj' : 'Nový predaj'}
      onClose={onClose}
      footer={<SaveBar formId="sale-form" onCancel={onClose} onDelete={sale ? del : undefined} saving={saving} />}
    >
      <form id="sale-form" className="grid" onSubmit={submit}>
        <Field label={`Počet lístkov (max ${maxQty})`}><NumInput value={f.quantity} onChange={(v) => set('quantity', v ?? 0)} step="1" /></Field>
        <Field label="Dátum predaja"><DateInput value={f.sale_date} onChange={(v) => set('sale_date', v)} /></Field>
        <Field label="Platforma"><TextInput value={f.platform} onChange={(v) => set('platform', v)} list="dl-platforms" /></Field>
        <Field label="Číslo objednávky"><TextInput value={f.order_number} onChange={(v) => set('order_number', v)} /></Field>
        <Field label="Kupujúci (meno / e-mail)" span={2}><TextInput value={f.buyer} onChange={(v) => set('buyer', v)} /></Field>

        <h3 className="span-2">Peniaze</h3>
        <Field label="Predajná cena spolu"><NumInput value={f.sale_price} onChange={(v) => setPrice(v, f.fee ?? 0)} /></Field>
        <Field label="Poplatok platformy"><NumInput value={f.fee} onChange={(v) => setPrice(f.sale_price ?? 0, v)} /></Field>
        <Field label="Čistá výplata" hint={payoutManual ? 'zadané ručne' : 'automaticky = cena − poplatok'}>
          <NumInput value={f.payout} onChange={(v) => { setPayoutManual(true); set('payout', v ?? 0) }} />
        </Field>
        <CurrencyFields
          currency={f.currency ?? 'EUR'}
          fxRate={f.fx_rate ?? 1}
          date={f.sale_date}
          onChange={(c, r) => { set('currency', c); set('fx_rate', r) }}
        />
        <div className="calc-box span-2">
          Náklad: <Money value={preview.cost} /> · Výplata: <Money value={preview.payoutEur} />
          {preview.pullerShare > 0 && <> · Podiel pullera: <Money value={-preview.pullerShare} /></>}
          {' '}· <strong>Zisk: <Money value={preview.profit} signed /></strong>
        </div>

        <h3 className="span-2">Doručenie a výplata</h3>
        <Field label="Doručiť do"><DateInput value={f.delivery_deadline} onChange={(v) => set('delivery_deadline', v)} /></Field>
        <Field label="Výplata očakávaná"><DateInput value={f.payout_expected} onChange={(v) => set('payout_expected', v)} /></Field>
        <div className="field">
          <Check checked={!!f.delivered} onChange={(v) => { set('delivered', v); if (v && !f.delivered_date) set('delivered_date', todayISO()) }} label="Lístky doručené kupujúcemu" />
          {f.delivered && <DateInput value={f.delivered_date} onChange={(v) => set('delivered_date', v)} />}
        </div>
        <div className="field">
          <Check checked={!!f.paid} onChange={(v) => { set('paid', v); if (v && !f.paid_date) set('paid_date', todayISO()) }} label="Výplata prijatá" />
          {f.paid && <DateInput value={f.paid_date} onChange={(v) => set('paid_date', v)} />}
        </div>
        <Field label="Poznámka" span={2}><TextArea value={f.notes} onChange={(v) => set('notes', v)} /></Field>
        {sale && (
          <div className="span-2">
            <h3>Prílohy</h3>
            <Attachments parentType="sale" parentId={sale.id} />
          </div>
        )}
        <Datalist id="dl-platforms" values={[...PLATFORMS, ...data.sales.map((s) => s.platform)]} />
        {err && <div className="error span-2">{err}</div>}
      </form>
    </Modal>
  )
}
