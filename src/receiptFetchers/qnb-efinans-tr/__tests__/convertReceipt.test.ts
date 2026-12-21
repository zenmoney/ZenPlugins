import { convertReceipt } from '../converters'
import source from './convertReceipt-01.json'

// QNB e-Arşiv, METRO invoice 28P2023000003227 from receipts.csv.gz,
// viewed on 2026-12-21 after the CAPTCHA. Complete JSON returned by the
// WebView extraction on the rendered HTML, not the original HTML or UBL.
// Other templates, multi-page invoices, returns and split tenders are unverified.
test('keeps all six lines, weights, item KDV and the independent invoice total', () => {
  // Gross rows sum to 425.95, with 12.56 in KDV. The invoice reports
  // 425.94, including 12.55 in KDV. Neither difference is an extra discount.
  expect(convertReceipt(source)).toStrictEqual({
    completeness: 'full',
    id: '1de13813-a1c9-41d9-96d7-91f36159668d',
    operation: 'unknown',
    issuedAt: { date: '2023-03-06', time: '20:06:04' },
    currency: 'TRY',
    merchant: {
      name: 'METRO GROSMARKET BAKIRKÖY ALIŞVERİŞ HİZMETLERİ TİC. LTD. ŞTİ.',
      address: '50. Yıl Mahallesi 3. Cd. No:38 33150 Yenişehir / Mersin',
      identifiers: [
        { value: '6200031354', countryCode: 'TR', scheme: 'VKN' },
        { value: '3472527343295770', countryCode: 'TR', scheme: 'MERSIS' }
      ]
    },
    originalTotalAmount: '413.39',
    totalAmount: '425.94',
    payments: [{ method: 'card', name: 'Debit Kart', amount: '425.94' }],
    items: [
      {
        name: 'COMFORT EKOSE BAT. TK 150X200',
        quantity: '1',
        originalUnitPrice: '120.28',
        originalTotalAmount: '120.28',
        unitPrice: '129.9',
        totalAmount: '129.9',
        adjustments: [{ kind: 'tax', name: 'KDV', baseAmount: '120.28', percent: '8', amount: '9.62' }]
      },
      {
        name: 'BANVİT TAB. BUT IZGARA KG',
        quantity: '1.013',
        originalUnitPrice: '92.56',
        originalTotalAmount: '93.76',
        totalAmount: '94.7',
        adjustments: [{ kind: 'tax', name: 'KDV', baseAmount: '93.76', percent: '1', amount: '0.94' }]
      },
      {
        name: 'BANVİT TAB. BUT IZGARA KG',
        quantity: '1.078',
        originalUnitPrice: '92.56',
        originalTotalAmount: '99.78',
        totalAmount: '100.78',
        adjustments: [{ kind: 'tax', name: 'KDV', baseAmount: '99.78', percent: '1', amount: '1' }]
      },
      {
        name: 'METRO CHEF BİBER KAPYA KUTU KG',
        quantity: '0.54',
        originalUnitPrice: '44.54',
        originalTotalAmount: '24.05',
        totalAmount: '24.29',
        adjustments: [{ kind: 'tax', name: 'KDV', baseAmount: '24.05', percent: '1', amount: '0.24' }]
      },
      {
        name: 'ARO GARLAND İNCİR 250G _',
        quantity: '1',
        originalUnitPrice: '26.63',
        originalTotalAmount: '26.63',
        unitPrice: '26.9',
        totalAmount: '26.9',
        adjustments: [{ kind: 'tax', name: 'KDV', baseAmount: '26.63', percent: '1', amount: '0.27' }]
      },
      {
        name: 'HELLMANNS MAYONEZ 395G _',
        quantity: '1',
        originalUnitPrice: '48.89',
        originalTotalAmount: '48.89',
        unitPrice: '49.38',
        totalAmount: '49.38',
        adjustments: [{ kind: 'tax', name: 'KDV', baseAmount: '48.89', percent: '1', amount: '0.49' }]
      }
    ]
  })
})
