import { decimal, divideExact } from '../../common/decimal'
import { assertReceipt, optional } from '../../common/receiptFetcher/receipt'
import get from '../../types/get'
import type { Receipt, ReceiptItem } from '../../types/receiptFetcher'

function table (source: unknown, key: string): string[][] {
  const rows = get(source, key)
  assert(Array.isArray(rows) && rows.length > 0, 'Missing e-Arşiv table', { key })
  return rows.map((row: unknown) => {
    assert(Array.isArray(row) && row.every(cell => typeof cell === 'string'), 'Invalid e-Arşiv row', { key })
    return row as string[]
  })
}

function field (rows: string[][], label: string): string {
  const matches = rows.filter(row => row[0] === label)
  assert(matches.length === 1 && matches[0].length === 2, 'Expected one e-Arşiv field', { label })
  return matches[0][1]
}

// Turkish amounts and weights use a decimal comma. KdvTut. and the
// payment note independently use a decimal point.
function numberTR (value: string): string {
  assert(/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(value), 'Invalid e-Arşiv decimal')
  return decimal(value.replace(/\./g, '').replace(',', '.'))
}

function lira (value: string): string {
  assert(value.endsWith(' TL'), 'Unsupported e-Arşiv currency')
  return numberTR(value.slice(0, -3))
}

const columns = ['MG', 'EAN', 'ART-No', 'Artikel Tanımı', 'Brm.Fiy', 'İçeriği', 'Koli.Fiy', 'Mikt', 'NetTop.', 'KdvKd', 'KdvTut.', 'BrütTop.', 'PROMO', 'SbpK']

function convertItem (row: string[]): ReceiptItem {
  assert(row.length === columns.length, 'Unexpected e-Arşiv item columns')
  const [, , , name, price, packSize, , count, net, rate, tax, gross] = row
  const vat = rate.match(/^%(\d+)$/)
  assert(vat !== null, 'Unknown e-Arşiv KDV rate')
  const quantity = numberTR(count)
  const originalTotalAmount = numberTR(net)
  const totalAmount = numberTR(gross)
  return {
    name,
    quantity,
    // Brm.Fiy is the pre-tax quote per single unit. Do not mix units and packs.
    ...optional('originalUnitPrice', packSize === '1' ? numberTR(price) : undefined),
    originalTotalAmount,
    ...optional('unitPrice', divideExact(totalAmount, quantity)),
    totalAmount,
    adjustments: [{ kind: 'tax', name: 'KDV', baseAmount: originalTotalAmount, percent: decimal(vat[1]), amount: decimal(tax) }]
  }
}

export function convertReceipt (source: unknown): Receipt {
  const identity = table(source, 'identity')
  assert(field(identity, '') === 'Sayfa 1 / 1', 'Expected a single-page e-Arşiv invoice')
  const timestamp = field(table(source, 'invoice'), 'Oluşturma Tarihi').match(/^(\d{2})-(\d{2})-(\d{4}) (\d{2}:\d{2}:\d{2})$/)
  assert(timestamp !== null, 'Invalid e-Arşiv invoice timestamp')

  const seller = table(source, 'seller')
  const name = seller[0][0]
  const vkn = seller[4]?.[0]
  const branch = table(source, 'branch')
  const address = branch[1]?.[0]
  assert(name?.length > 0 && address?.length > 0 && /^\d{10}$/.test(vkn), 'Incomplete e-Arşiv seller')
  const mersis = branch.find(row => row[0]?.startsWith('MERSİS No:'))?.[0].match(/^MERSİS No: (\d+)$/)
  const identifiers = [{ value: vkn, countryCode: 'TR', scheme: 'VKN' }]
  if (mersis != null) identifiers.push({ value: mersis[1], countryCode: 'TR', scheme: 'MERSIS' })

  const [header, ...items] = table(source, 'items')
  assert(header.length === columns.length && columns.every((name, i) => header[i] === name), 'Unknown e-Arşiv item layout')
  const totals = table(source, 'totals')
  const note = get(source, 'payment')
  assert(typeof note === 'string', 'Invalid e-Arşiv payment note')
  const card = note.match(/Ödeme Notu : 1 , Ödeme Tutarı: (\d+(?:\.\d+)?) , Ödeme Şekli: (Debit Kart)$/)

  // BrütTop. already includes KDV. The invoice rounds tax by rate, so the
  // printed amount due can differ from the sum of gross lines by one kuruş.
  const receipt: Receipt = {
    completeness: 'full',
    id: field(identity, 'ETTN'),
    issuedAt: { date: `${timestamp[3]}-${timestamp[2]}-${timestamp[1]}`, time: timestamp[4] },
    operation: 'unknown',
    currency: 'TRY',
    merchant: { name, address, identifiers },
    originalTotalAmount: lira(field(totals, 'Mal Hizmet Toplam Tutarı')),
    totalAmount: lira(field(totals, 'Ödenecek Tutar')),
    items: items.map(convertItem),
    ...(card === null ? {} : { payments: [{ method: 'card', name: card[2], amount: decimal(card[1]) }] })
  }
  assertReceipt(receipt)
  return receipt
}
