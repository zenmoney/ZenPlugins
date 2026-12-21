import { convertReceipt } from '../converters'
import text from './convertReceipt-01.json'

// Public Posmatic PDF from the dashboards.posmatic.eu QR in receipts.csv.gz,
// retrieved 2026-12-21. The JSON is the full pdfUtils text including the TSE block.
// No separate sale, line discount or mixed payment samples were available.
test('keeps the signed cancellation prices and cash refund without adding VAT again', () => {
  expect(convertReceipt(text, '16351')).toStrictEqual({
    completeness: 'full',
    id: 'B72B87C7-240614-163816-STORNO-99',
    operation: 'refund',
    issuedAt: { date: '2024-06-14', time: '16:38:18' },
    currency: 'EUR',
    merchant: {
      name: 'Botan Shop',
      address: 'Gustav-Adolf-Str. 160, 13086 Berlin, Deutschland',
      identifiers: [{ value: '35/229/01829', scheme: 'VAT', countryCode: 'DE' }]
    },
    totalAmount: '-74',
    items: [
      { name: 'Erdinger Alkoholfrei 0,5l MW', quantity: '2', unitPrice: '-2', totalAmount: '-4' },
      { name: 'Terea Amber 20st', quantity: '10', unitPrice: '-7', totalAmount: '-70' }
    ],
    payments: [{ method: 'cash', name: 'Bar', amount: '-74' }]
  })
})
