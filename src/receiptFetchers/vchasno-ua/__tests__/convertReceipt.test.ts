import { convertReceipt } from '../converters'
import source1 from './convertReceipt-01.html'
import card from './convertReceipt-02.html'
import cash from './convertReceipt-03.html'
import transfer from './convertReceipt-04.html'

// Complete HTML documents as logged after the response sanitizer, Vchasno build 6.
// Report 265507, response 0: the card is the means of the cashless payment.
test('reads the printed layout and applies each discount once for a card purchase', () => {
  expect(convertReceipt(card)).toEqual({
    completeness: 'full',
    currency: 'UAH',
    operation: 'sale',
    id: 'jGOTzrJpEf0',
    issuedAt: { date: '2026-12-11', time: '19:07:42' },
    totalAmount: '125.7',
    merchant: {
      name: 'DINI',
      address: 'М. КИЇВ, ДАРНИЦЬКИЙ РАЙОН ВУЛ. ЄВГЕНІЯ ХАРЧЕНКА, БУД. 65',
      identifiers: [{ value: '3659309424', countryCode: 'UA', scheme: 'ID' }]
    },
    items: [
      {
        name: 'Vintage ватні диски 50шт travel pack',
        quantity: '1',
        originalUnitPrice: '36',
        originalTotalAmount: '36',
        unitPrice: '29.9',
        totalAmount: '29.9',
        adjustments: [{ kind: 'discount', name: 'Знижка', amount: '-6.1' }]
      },
      {
        name: 'Vintage ватні палички 200шт п/е',
        quantity: '1',
        originalUnitPrice: '55',
        originalTotalAmount: '55',
        unitPrice: '44',
        totalAmount: '44',
        adjustments: [{ kind: 'discount', name: 'Знижка', amount: '-11' }]
      },
      {
        name: 'Глобус пінцет Р02Б',
        quantity: '1',
        originalUnitPrice: '74',
        originalTotalAmount: '74',
        unitPrice: '51.8',
        totalAmount: '51.8',
        adjustments: [{ kind: 'discount', name: 'Знижка', amount: '-22.2' }]
      }
    ],
    payments: [{ method: 'card', amount: '125.7' }]
  })
})

// Report 267381, response 0: the receipt prints both applied and tendered cash.
test('keeps the applied cash amount and exact discounted unit price in the printed layout', () => {
  expect(convertReceipt(cash)).toEqual({
    completeness: 'full',
    currency: 'UAH',
    operation: 'unknown',
    id: 'hOWsYdXjvQA',
    issuedAt: { date: '2026-12-10', time: '17:09:14' },
    totalAmount: '472.3',
    merchant: {
      name: 'DINI',
      address: 'М. КИЇВ, ДАРНИЦЬКИЙ РАЙОН ВУЛ. ЄВГЕНІЯ ХАРЧЕНКА, БУД. 65',
      identifiers: [{ value: '3659309424', countryCode: 'UA', scheme: 'ID' }]
    },
    items: [
      {
        name: 'Pink Stuff паста для чищення 850 г універсальна',
        quantity: '1',
        originalUnitPrice: '229',
        originalTotalAmount: '229',
        unitPrice: '190.01',
        totalAmount: '190.01',
        adjustments: [{ kind: 'discount', name: 'Знижка', amount: '-38.99' }]
      },
      {
        name: 'Chante Clair засіб д/чищення 600мл лимон запаска',
        quantity: '2',
        originalUnitPrice: '188',
        originalTotalAmount: '376',
        unitPrice: '139.895',
        totalAmount: '279.79',
        adjustments: [{ kind: 'discount', name: 'Знижка', amount: '-96.21' }]
      },
      { name: 'Пакет Dini маленький 250*500 (504)  п/е', quantity: '1', unitPrice: '2.5', totalAmount: '2.5' }
    ],
    payments: [{ method: 'cash', amount: '472.3' }]
  })
})

// Complete public receipt captured 2026-11-05 from logs/receipts.csv row 841.
// The adjacent fixture preserves the entire observed provider response.
test('retains fractional quantity and the discount attached to the last item', () => {
  expect(convertReceipt(source1)).toEqual({
    completeness: 'full',
    currency: 'UAH',
    operation: 'sale',
    issuedAt: {
      date: '2024-11-09',
      time: '18:01:35'
    },
    totalAmount: '241.5',
    merchant: {
      name: 'ТОВ "Меркурій-К"',
      address: 'УКРАЇНА, СУМСЬКА ОБЛАСТЬ, М.ОХТИРКА вул. Шевченко,3',
      identifiers: [
        {
          value: '386022718195',
          countryCode: 'UA',
          scheme: 'PN'
        }
      ]
    },
    items: [
      {
        name: 'Бананваг.',
        quantity: '1.246',
        unitPrice: '57.9',
        totalAmount: '72.14'
      },
      {
        name: 'ХлібКулиничіТостовийбілийєвропейський330г',
        quantity: '1',
        unitPrice: '24.4',
        totalAmount: '24.4'
      },
      {
        name: 'СоковийнапійСандорасицилійськийчервонийапельсин0,95л',
        quantity: '2',
        unitPrice: '72.48',
        totalAmount: '144.96',
        originalTotalAmount: '145',
        originalUnitPrice: '72.5',
        adjustments: [
          {
            kind: 'discount',
            amount: '-0.04',
            name: 'Знижка'
          }
        ]
      }
    ],
    id: 'b8rKhKHlRII',
    payments: [
      {
        method: 'card',
        amount: '241.5'
      }
    ]
  })
})

// mail_inbound 283910, Vchasno build 7, complete logged HTML response 0.
test('keeps the printed VAT number and a non-card cashless payment', () => {
  expect(convertReceipt(transfer)).toEqual({
    completeness: 'full',
    currency: 'UAH',
    operation: 'sale',
    id: 'aXUmt2B6sUo',
    issuedAt: { date: '2026-12-21', time: '19:58:25' },
    totalAmount: '27999',
    merchant: {
      name: 'МАГАЗИН Торгова точка',
      address: 'Одеська область, м. Одеса, Київський район, пр. Небесної Сотні, буд. 2',
      identifiers: [{ value: '454590813076', countryCode: 'UA', scheme: 'PN' }]
    },
    items: [{ name: 'POCO X8 Pro Max 12/512GB Black', quantity: '1', unitPrice: '27999', totalAmount: '27999' }],
    payments: [{ method: 'cashless', amount: '27999' }]
  })
})
