import astykzhan from './convertReceipt-06.json'
import basketMarket from './convertReceipt-04.json'
import fixture1 from './convertReceipt-01.json'
import fixture2 from './convertReceipt-02.json'
import fixture3 from './convertReceipt-03.json'
import { convertReceipt } from '../converters'

test('converts source case 01', () => {
  expect(convertReceipt(fixture1, 'https://cabinet.kofd.kz/consumer/?i=727064057371&f=010101779476&s=1484.00&t=20220920T101117')).toEqual({
    completeness: 'full',
    issuedAt: {
      date: '2022-09-20',
      time: '10:11:17'
    },
    currency: 'KZT',
    totalAmount: '1484',
    merchant: {
      name: 'ТОО "RIN MART"',
      identifiers: [
        {
          value: '201140012912',
          countryCode: 'KZ',
          scheme: 'BIN'
        }
      ]
    },
    items: [
      {
        name: 'Молоко MilkoBo 6% пастер.TFA 0.9л.',
        quantity: '1',
        unitPrice: '369',
        totalAmount: '369'
      },
      {
        name: 'Хлеб отрубной',
        quantity: '1',
        unitPrice: '125',
        totalAmount: '125'
      },
      {
        name: 'Яйцо 1 категории 1*10 шт.(ХМКК)',
        quantity: '1',
        unitPrice: '495',
        totalAmount: '495'
      },
      {
        name: 'Яйцо 1 категории 1*10 шт.(ХМКК)',
        quantity: '1',
        unitPrice: '495',
        totalAmount: '495'
      }
    ],
    operation: 'sale',
    payments: [
      {
        method: 'card',
        amount: '1484'
      }
    ]
  })
})

test('converts source case 02', () => {
  expect(convertReceipt(fixture2, 'https://cabinet.kofd.kz/consumer/?i=728541289911&f=010101292131&s=948010.00&t=20221007T123957')).toEqual({
    completeness: 'full',
    issuedAt: {
      date: '2022-10-07',
      time: '12:39:57'
    },
    currency: 'KZT',
    totalAmount: '948010',
    merchant: {
      name: 'ТОО "DFB CONSTRUCTION AND TOURISM" (ДФБ КОНСТРАКШН ЭНД ТУРИЗМ)',
      identifiers: [
        {
          value: '051240004724',
          countryCode: 'KZ',
          scheme: 'BIN'
        }
      ]
    },
    items: [
      {
        name: 'Отменой операции',
        quantity: '1',
        unitPrice: '948010',
        totalAmount: '948010'
      }
    ],
    operation: 'refund',
    payments: [
      {
        method: 'card',
        amount: '948010'
      }
    ]
  })
})

test('converts source case 03', () => {
  expect(convertReceipt(fixture3, 'http://consumer.kofd.kz/?i=728573907472&f=010101116181&s=4300.00&t=20221007T214634')).toEqual({
    completeness: 'full',
    issuedAt: {
      date: '2022-10-07',
      time: '21:46:34'
    },
    currency: 'KZT',
    totalAmount: '4300',
    merchant: {
      name: 'ТОО "QSR"',
      identifiers: [
        {
          value: '110640022629',
          countryCode: 'KZ',
          scheme: 'BIN'
        }
      ]
    },
    items: [
      {
        name: 'Обед Лонг Чикен',
        quantity: '2',
        unitPrice: '0',
        totalAmount: '0'
      },
      {
        name: 'Лонг Чикен',
        quantity: '2',
        unitPrice: '1450',
        totalAmount: '2900'
      },
      {
        name: 'Кинг-фри станд',
        quantity: '2',
        unitPrice: '450',
        totalAmount: '900'
      },
      {
        name: 'Кола станд.',
        quantity: '2',
        unitPrice: '250',
        totalAmount: '500'
      },
      {
        name: 'Без льда',
        quantity: '2',
        unitPrice: '0',
        totalAmount: '0'
      },
      {
        name: 'Соус Сырный',
        quantity: '1',
        unitPrice: '0',
        totalAmount: '0'
      },
      {
        name: 'Кетчуп',
        quantity: '1',
        unitPrice: '0',
        totalAmount: '0'
      }
    ],
    operation: 'sale',
    payments: [
      {
        method: 'card',
        amount: '4300'
      }
    ]
  })
})

test('malformed source remains a conversion failure', () => {
  expect(() => convertReceipt(null, 'https://cabinet.kofd.kz/consumer/?i=727064057371&f=010101779476&s=1484.00&t=20220920T101117')).toThrow()
})

// mail_inbound 237962, kofd-kz build 8, complete data.ticket from response 0.
test('reads grouped tenge amounts and the name wrapped between product identifiers and price', () => {
  expect(convertReceipt(basketMarket, 'http://consumer.kofd.kz?i=1449909157691&f=600904579778&s=1740.00&t=20261126T153617')).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    totalAmount: '1740',
    issuedAt: { date: '2026-11-26', time: '15:36:17' },
    merchant: { name: 'ИП Basket Market', identifiers: [{ value: '920622300251', countryCode: 'KZ', scheme: 'BIN' }] },
    items: [
      { name: 'бездрожжевой', quantity: '1', unitPrice: '560', totalAmount: '560' },
      { name: 'хлеб бородинский рузи нан 400 гр п.п хлеб', quantity: '1', unitPrice: '240', totalAmount: '240' },
      { name: 'ХЛЕБЦЫ ЗДОРОВО ВАФЕЛЬНЫЕ КУКУРУЗНЫЕ 70ГР ПЛЕНКА ХлебцыВафельныеКукурузны 2183 3476', quantity: '2', unitPrice: '470', totalAmount: '940' }
    ],
    payments: [{ method: 'card', amount: '1740' }]
  })
})

// mail_inbound 283799, KOFD build 10, complete data.ticket of response 0.
// The two bread rows have identical product codes and are distinct purchases.
test('keeps every item when the quantity has no parenthesized unit', () => {
  expect(convertReceipt(astykzhan, 'https://consumer.kofd.kz?i=1471294767610&f=620204262015&s=2028.00&t=20261220T190144')).toEqual({
    completeness: 'full',
    currency: 'KZT',
    operation: 'sale',
    issuedAt: { date: '2026-12-20', time: '19:01:44' },
    totalAmount: '2028',
    merchant: {
      name: 'ТОО "ЦЕНТР ТОРГОВЛИ "АСТЫКЖАН"',
      identifiers: [{ value: '930740000117', countryCode: 'KZ', scheme: 'BIN' }]
    },
    items: [
      { name: 'MACCOFFE DI TORINO LIMONCELL0 КОФЕ 25,5Г (КОД:340739)', quantity: '2', unitPrice: '119', totalAmount: '238' },
      { name: 'ОМЕГА 50ГР ЛИМОН ҚЫШҚЫЛЫ (КОД:215500)', quantity: '1', unitPrice: '290', totalAmount: '290' },
      { name: 'ДИВНЫЙ САД АПЕЛЬСИН МАНГО БАЛШЫРЫНЫ 0,95Л (КОД:337160)', quantity: '1', unitPrice: '575', totalAmount: '575' },
      { name: 'ДИВНЫЙ САД АНАНАС БАЛШЫРЫНЫ 0,95Л (КОД:337159)', quantity: '1', unitPrice: '525', totalAmount: '525' },
      { name: 'Хлеб КРЕСТЬЯНСКИЙ бидай ұнынан пісірілген 450г (КОД:160692)', quantity: '1', unitPrice: '200', totalAmount: '200' },
      { name: 'Хлеб КРЕСТЬЯНСКИЙ бидай ұнынан пісірілген 450г (КОД:160692)', quantity: '1', unitPrice: '200', totalAmount: '200' }
    ],
    payments: [{ method: 'card', amount: '2028' }]
  })
})
