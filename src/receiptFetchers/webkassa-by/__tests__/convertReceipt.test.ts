import { convertReceipt } from '../converters'
import source1 from './convertReceipt-01.json'
import source2 from './convertReceipt-02.json'

// Complete public receipt captured 2026-11-05 from logs/receipts.csv row 1917.
// JSON retains the complete pdfUtils text; the adjacent PDF is the original document.
test('does not duplicate the terminal slip or bonus accrual as settlement', () => {
  expect(convertReceipt(source1)).toEqual({
    completeness: 'full',
    currency: 'BYN',
    operation: 'sale',
    issuedAt: {
      date: '2026-10-27',
      time: '17:07:22'
    },
    totalAmount: '7.12',
    merchant: {
      name: 'ООО "Санта Ритейл"',
      address: 'г. Витебск, ул.Лазо, 6',
      identifiers: [
        {
          value: '291313486',
          countryCode: 'BY',
          scheme: 'UNP'
        }
      ]
    },
    items: [
      {
        name: 'M Напиток сывороточный Савушкин Свежесть апельси',
        quantity: '1',
        unitPrice: '2.73',
        totalAmount: '2.73'
      },
      {
        name: 'M Молоко сгущенное Глубокое Лакомка варен с саха',
        quantity: '1',
        unitPrice: '4.39',
        totalAmount: '4.39'
      }
    ],
    id: '8BC7ECF87B3595650D0E1DE1',
    payments: [
      {
        method: 'card',
        amount: '7.12'
      }
    ]
  })
})

// mail_inbound 279752, build 8. The adjacent JSON and PDF preserve the complete public receipt.
test('keeps discounts and VAT per unit without counting the summary or the terminal slip twice', () => {
  expect(convertReceipt(source2)).toEqual({
    completeness: 'full',
    currency: 'BYN',
    operation: 'sale',
    issuedAt: { date: '2026-12-19', time: '13:26:08' },
    totalAmount: '45.99',
    merchant: {
      name: 'ООО "ОМА"',
      address: 'Минск, ул. Ванеева, 38',
      identifiers: [{ value: '100005713', countryCode: 'BY', scheme: 'UNP' }]
    },
    items: [
      {
        name: '6941372160036 <A> Рамка Lezard Zima 1-местн. черн. барх. 704-4200-146',
        quantity: '3',
        unit: 'шт',
        unitPrice: '4.76',
        totalAmount: '14.28',
        adjustments: [
          { kind: 'tax', name: 'НДС', percent: '20', amount: '2.37' }
        ]
      },
      {
        name: '4670012414223 Клей обойный QUELYD универсальный Мульти-Обои 160г',
        quantity: '1',
        unit: 'шт',
        originalUnitPrice: '10.14',
        unitPrice: '8.12',
        totalAmount: '8.12',
        adjustments: [
          { kind: 'discount', name: 'скидка', amount: '-2.02' },
          { kind: 'tax', name: 'НДС', percent: '20', amount: '1.35' }
        ]
      },
      {
        name: '4690216635651 Клипса-крепеж\u00a0EKF\u00a0Plast\u00a0d16мм\u00a010шт\u00a0серый derj-z-16sn-r-10',
        quantity: '1',
        unit: 'УП',
        originalUnitPrice: '2.16',
        unitPrice: '1.73',
        totalAmount: '1.73',
        adjustments: [
          { kind: 'discount', name: 'скидка', amount: '-0.43' },
          { kind: 'tax', name: 'НДС', percent: '20', amount: '0.29' }
        ]
      },
      {
        name: '4813426531425 Дюбель\u00a0полипр.\u00a0многофункц.\u00a0\u00a06х37\u00a0(50шт)\u00a0FixHaus',
        quantity: '1',
        unit: 'УП',
        originalUnitPrice: '5.6',
        unitPrice: '4.48',
        totalAmount: '4.48',
        adjustments: [
          { kind: 'discount', name: 'скидка', amount: '-1.12' },
          { kind: 'tax', name: 'НДС', percent: '20', amount: '0.75' }
        ]
      },
      {
        name: '4044996062150 Лезвия 18мм 10штук Sparta 78969',
        quantity: '1',
        unit: 'шт',
        originalUnitPrice: '4.43',
        unitPrice: '3.54',
        totalAmount: '3.54',
        adjustments: [
          { kind: 'discount', name: 'скидка', amount: '-0.89' },
          { kind: 'tax', name: 'НДС', percent: '20', amount: '0.59' }
        ]
      },
      {
        name: '6911900259471 Клеммы с рычагами 4 отверстия - 5шт/уп. аналог WAGO SBE-cwcc-4-гр5',
        quantity: '1',
        unit: 'шт',
        originalUnitPrice: '11.11',
        unitPrice: '8.89',
        totalAmount: '8.89',
        adjustments: [
          { kind: 'discount', name: 'скидка', amount: '-2.22' },
          { kind: 'tax', name: 'НДС', percent: '20', amount: '1.48' }
        ]
      },
      {
        name: '6911900260279 Наконечник НКИ GNKI-1,25-5 Красный, 10штук',
        quantity: '1',
        unit: 'УП',
        originalUnitPrice: '6.19',
        unitPrice: '4.95',
        totalAmount: '4.95',
        adjustments: [
          { kind: 'discount', name: 'скидка', amount: '-1.24' },
          { kind: 'tax', name: 'НДС', percent: '20', amount: '0.83' }
        ]
      }
    ],
    id: 'C39EE5CBAA2ECF310718B71F',
    payments: [{ method: 'card', amount: '45.99' }]
  })
})
