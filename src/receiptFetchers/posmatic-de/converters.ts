import { decimal } from '../../common/decimal'
import { assertReceipt, optional } from '../../common/receiptFetcher/receipt'
import type { Receipt, ReceiptItem, ReceiptPayment } from '../../types/receiptFetcher'

function euros (value: string): string {
  assert(/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2} €$/.test(value), 'Invalid Posmatic euro amount')
  return decimal(value.slice(0, -2).replace(/\./g, '').replace(',', '.'))
}

function convertItems (lines: string[]): ReceiptItem[] {
  const items: ReceiptItem[] = []
  for (let i = 0; i < lines.length; i += 2) {
    const item = lines[i].match(/^(\d+(?:,\d+)?)x (.+)$/)
    const prices = lines[i + 1]?.match(/^(\S+ €) (\S+ €) [A-Z]$/)
    assert(item !== null && prices != null, 'Unexpected Posmatic item or price row', { row: i })
    items.push({
      name: item[2],
      quantity: decimal(item[1].replace(',', '.')),
      unitPrice: euros(prices[1]),
      totalAmount: euros(prices[2])
    })
  }
  return items
}

function convertPayment (line: string): ReceiptPayment {
  const payment = line.match(/^(.+) (\S+ €)$/)
  assert(payment !== null, 'Unexpected Posmatic payment row')
  const name = payment[1]
  return { method: name === 'Bar' ? 'cash' : 'other', name, amount: euros(payment[2]) }
}

export function convertReceipt (source: unknown, store: string): Receipt {
  assert(typeof source === 'string', 'Expected Posmatic PDF text')
  const lines = source.split(/[\r\n]+/).map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean)
  const header = lines[0]?.match(/^Kasse - Rechnung (\S+) - (\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2}:\d{2})$/)
  assert(header != null, 'Missing Posmatic invoice number or issue date')
  const serial = lines.find(line => line.startsWith('Seriennummer: '))
  assert(serial?.startsWith('Seriennummer: ' + store + '-') === true, 'Posmatic store does not match the QR')

  const seller = lines.indexOf('Empfänger: So erreichen Sie uns:')
  const articles = lines.indexOf('# Artikel')
  const total = lines.indexOf('Total (Brutto)')
  const taxes = lines.indexOf('Steuersatz')
  assert(seller >= 0 && articles > seller + 1 && lines[articles + 1] === 'Einzelpreis Rabatt Preis' &&
    total > articles + 2 && taxes > total + 4 && lines.lastIndexOf('Total (Brutto)') === total, 'Unsupported Posmatic receipt layout')

  const vat = lines.find(line => line.startsWith('VAT number: '))?.slice('VAT number: '.length)
  const address = lines.slice(seller + 2, articles).join(', ')
  const totalAmount = euros(lines[total + 1])
  // Gross item prices already include the VAT summarized below the payments.
  // The invoice time is local. The TSE signing timestamps refer to different events.
  assert(lines[total + 2] === 'inkl. gesetzlicher Umsatzsteuer', 'Unknown Posmatic total section')
  const payments = lines.slice(total + 4, taxes)
  if (payments[0] === 'Inhaus') payments.shift()
  assert(payments.length > 0, 'Missing Posmatic payment')
  const receipt: Receipt = {
    completeness: 'full',
    id: header[1],
    operation: header[1].includes('-STORNO-') && totalAmount.startsWith('-') ? 'refund' : 'unknown',
    issuedAt: { date: `${header[4]}-${header[3]}-${header[2]}`, time: header[5] },
    currency: 'EUR',
    merchant: {
      name: lines[seller + 1],
      ...optional('address', address === '' ? undefined : address),
      ...optional('identifiers', vat === undefined ? undefined : [{ value: vat, scheme: 'VAT', countryCode: 'DE' }])
    },
    totalAmount,
    items: convertItems(lines.slice(articles + 2, total)),
    payments: payments.map(convertPayment)
  }
  assertReceipt(receipt)
  return receipt
}
