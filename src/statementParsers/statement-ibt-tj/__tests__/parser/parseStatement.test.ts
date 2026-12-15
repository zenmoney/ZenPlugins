import * as fs from 'fs'
import * as path from 'path'
import { parseStatement } from '../../parser-pdf'
import { matcher } from '../../recognition'

// Source: IBT24 "Выписка по платежному счёту" PDF (USD account), period 03.11.2026–04.12.2026,
// generated 03.12.2026; text extracted with common/pdfUtils.parsePdf (same pagerender) and kept whole.
// Anonymized for the public branch: owner name, account number, card number, transfer sender,
// signatory, Google Ads customer ID and Airbnb reservation code.
const STATEMENT_TEXT = fs.readFileSync(path.join(__dirname, '../fixtures/statement-usd-2026-11.txt'), 'utf8')

describe('IBT matcher', () => {
  it('recognizes an IBT24 statement', () => {
    expect(matcher.test(STATEMENT_TEXT)).toBe(true)
  })
})

describe('parseStatement', () => {
  const statements = parseStatement(STATEMENT_TEXT)

  it('parses the statement header and every table row', () => {
    expect(statements).toHaveLength(1)
    const { rows, ...header } = statements[0]
    expect(header).toEqual({
      accountNumber: '20228840000000000001',
      periodStart: '03.11.2026',
      periodEnd: '04.12.2026',
      // Text order of "Всего списаний", "Остаток на 03.11.2026", "Всего зачислений", "Остаток на 04.12.2026"
      summaryAmounts: [
        { sum: 24427.18, instrument: 'USD' },
        { sum: 17465.46, instrument: 'USD' },
        { sum: 24532.16, instrument: 'USD' },
        { sum: 17570.44, instrument: 'USD' }
      ]
    })
    // 80 purchases, 2 refunds, 9 incoming transfers and 1 card fee printed in the PDF
    expect(rows).toHaveLength(92)
  })

  it.each([
    [
      'first row, phone number as the place city',
      0,
      {
        operationDate: '01.12.2026',
        operationTime: '20:55:14',
        processingDate: '03.12.2026',
        authCode: '010662',
        description: 'Оплата Purchase (POS - o) 18002752273, 01.12.26 20:55:14 010662 Код авторизации:010662',
        amounts: [{ sum: -44.96, instrument: 'USD' }, { sum: -44.96, instrument: 'USD' }],
        place: 'APPLEADS APPLE226, 18002752273,'
      }
    ],
    [
      'transfer with an identifier wrapped after hyphens and no sender text',
      3,
      {
        operationDate: '30.11.2026',
        operationTime: '17:27:20',
        processingDate: '30.11.2026',
        authCode: null,
        description: 'Перевод через XFERIN. ID операции: 441cd2ba-b9d0-439f-bf3e-2b4fd02a804eae7afca9-dd80-46c5-be07-64a5c3332376. Отправитель:',
        amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1178.22, instrument: 'USD' }],
        place: null
      }
    ],
    [
      'transfer with a clipped sender cell',
      13,
      {
        operationDate: '29.11.2026',
        operationTime: '07:15:53',
        processingDate: '30.11.2026',
        authCode: null,
        description: 'Перевод через Sberbank. ID операции: a7dc17b5-726d-48cf-81f0-29a2687efc95. Отправитель: Иван И.. Получатель:',
        amounts: [{ sum: 187150, instrument: 'RUB' }, { sum: 2227.09, instrument: 'USD' }],
        place: null
      }
    ],
    [
      'merchant name containing a comma',
      18,
      {
        operationDate: '28.11.2026',
        operationTime: '06:25:25',
        processingDate: '30.11.2026',
        authCode: '622815',
        description: 'Оплата Purchase (POS - o) TYPESAFE AI, 28.11.26 06:25:25 622815 Код авторизации:622815',
        amounts: [{ sum: -5, instrument: 'USD' }, { sum: -5, instrument: 'USD' }],
        place: 'TYPESAFE AI, INC., TYPESAFE AI,'
      }
    ],
    [
      'foreign-currency purchase with a place cell wrapped inside the merchant name',
      33,
      {
        operationDate: '24.11.2026',
        operationTime: '16:23:37',
        processingDate: '27.11.2026',
        authCode: '200890',
        description: 'Оплата Purchase (POS - o) PHUKET, 24.11.26 16:23:37 200890 Код авторизации:200890',
        amounts: [{ sum: -2090, instrument: 'THB' }, { sum: -62.55, instrument: 'USD' }],
        place: 'NTT*BRUT AND MORE PHUKET, PHUKET,'
      }
    ],
    [
      'numbered transfer, number sign spelled "No" in the text layer',
      35,
      {
        operationDate: '23.11.2026',
        operationTime: '07:59:59',
        processingDate: '23.11.2026',
        authCode: null,
        description: 'Перевод XFERIN. Nofef4432b-9e68-4056-baa3-44cdca371ddcc23223c4-2550-4a05-8c97-c9b553357728 oson_id=9779555',
        amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1178.22, instrument: 'USD' }],
        place: null
      }
    ],
    [
      'card fee followed by a page break',
      42,
      {
        operationDate: '21.11.2026',
        operationTime: '06:35:57',
        processingDate: '23.11.2026',
        authCode: null,
        description: 'Комиссия за ежемесячное обслуживание карты 4126***0000. Период с 23.10.26 по 22.11.26',
        amounts: [{ sum: -5, instrument: 'USD' }, { sum: -46.06, instrument: 'TJS' }],
        place: null
      }
    ],
    [
      'refund with repeated spaces and a wrapped phone number place',
      53,
      {
        operationDate: '18.11.2026',
        operationTime: '00:00:00',
        processingDate: '20.11.2026',
        authCode: '035905',
        description: 'Возврат Refund 495 465 8090, 18.11.26 00:00:00 035905 TransactionId :39121600074',
        amounts: [{ sum: 3239.32, instrument: 'USD' }, { sum: 3239.32, instrument: 'USD' }],
        place: 'AIRBNB * HMAAAAAAAA, 495 465 8090,'
      }
    ],
    [
      'two transfers at the same second',
      75,
      {
        operationDate: '08.11.2026',
        operationTime: '06:36:48',
        processingDate: '09.11.2026',
        authCode: null,
        description: 'Перевод XFERIN. No0e9c2e81-81ff-4563-8b94-90a9078f36cf55fa397a-7d67-4e75-81b6-6401edb1b184 oson_id=9565599',
        amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1168.32, instrument: 'USD' }],
        place: null
      }
    ],
    [
      'foreign-currency refund sharing the purchase authorization code',
      90,
      {
        operationDate: '02.11.2026',
        operationTime: '00:00:00',
        processingDate: '04.11.2026',
        authCode: '637448',
        description: 'Возврат Refund guilinshi, 02.11.26 00:00:00 637448 TransactionId :38676755029',
        amounts: [{ sum: 1236, instrument: 'CNY' }, { sum: 182.86, instrument: 'USD' }],
        place: 'ALP*guilinlijiangq, guilinshi,'
      }
    ],
    [
      'last row before the signatory footer',
      91,
      {
        operationDate: '01.11.2026',
        operationTime: '04:05:28',
        processingDate: '03.11.2026',
        authCode: '288271',
        description: 'Оплата Purchase (POS - o) 800 275 2273, 01.11.26 04:05:28 288271 Код авторизации:288271',
        amounts: [{ sum: -509.62, instrument: 'USD' }, { sum: -509.62, instrument: 'USD' }],
        place: 'APPLEADS-USD, 800 275 2273,'
      }
    ]
  ])('parses the %s', (_name, index, expected) => {
    expect(statements[0].rows[index]).toEqual(expected)
  })
})

// Source: IBT24 statement of the same account, period 01.08.2026–01.09.2026, generated 04.12.2026;
// extracted and anonymized the same way.
describe('parseStatement of an earlier month', () => {
  const statements = parseStatement(fs.readFileSync(path.join(__dirname, '../fixtures/statement-usd-2026-08.txt'), 'utf8'))

  it('parses the statement header and every table row', () => {
    expect(statements).toHaveLength(1)
    const { rows, ...header } = statements[0]
    expect(header).toEqual({
      accountNumber: '20228840000000000001',
      periodStart: '01.08.2026',
      periodEnd: '01.09.2026',
      summaryAmounts: [
        { sum: 16542.49, instrument: 'USD' },
        { sum: 1742.45, instrument: 'USD' },
        { sum: 18961.79, instrument: 'USD' },
        { sum: 4161.75, instrument: 'USD' }
      ]
    })
    // 44 purchases, 9 incoming transfers and 1 card fee printed in the PDF
    expect(rows).toHaveLength(54)
  })

  it.each([
    [
      'phone number with spaces wrapped inside both the description and the place',
      1,
      {
        operationDate: '28.08.2026',
        operationTime: '21:35:23',
        processingDate: '31.08.2026',
        authCode: '405053',
        description: 'Оплата Purchase (POS - o) 800 275 2273, 28.08.26 21:35:23 405053 Код авторизации:405053',
        amounts: [{ sum: -504.38, instrument: 'USD' }, { sum: -504.38, instrument: 'USD' }],
        place: 'APPLEADS-USD, 800 275 2273,'
      }
    ],
    [
      'last row before the signature',
      53,
      {
        operationDate: '31.07.2026',
        operationTime: '01:36:07',
        processingDate: '03.08.2026',
        authCode: '564553',
        description: 'Оплата Purchase (POS - o) 800 275 2273, 31.07.26 01:36:07 564553 Код авторизации:564553',
        amounts: [{ sum: -505.55, instrument: 'USD' }, { sum: -505.55, instrument: 'USD' }],
        place: 'APPLEADS-USD, 800 275 2273,'
      }
    ]
  ])('parses the %s', (_name, index, expected) => {
    expect(statements[0].rows[index]).toEqual(expected)
  })
})

// Source: IBT24 statement of the same account, period 04.11.2026–05.12.2026, generated 04.12.2026;
// it overlaps statement-usd-2026-11.txt. Extracted and anonymized the same way.
describe('parseStatement of an overlapping period', () => {
  const statements = parseStatement(fs.readFileSync(path.join(__dirname, '../fixtures/statement-usd-2026-11-12.txt'), 'utf8'))

  it('parses the statement header and every table row', () => {
    expect(statements).toHaveLength(1)
    const { rows, ...header } = statements[0]
    expect(header).toEqual({
      accountNumber: '20228840000000000001',
      periodStart: '04.11.2026',
      periodEnd: '05.12.2026',
      summaryAmounts: [
        { sum: 23917.56, instrument: 'USD' },
        { sum: 20265.44, instrument: 'USD' },
        { sum: 21222.56, instrument: 'USD' },
        { sum: 17570.44, instrument: 'USD' }
      ]
    })
    // 79 purchases, 2 refunds, 8 incoming transfers and 1 card fee printed in the PDF
    expect(rows).toHaveLength(90)
    // The last row is the refund whose purchase was processed before this period
    expect(rows[89]).toEqual({
      operationDate: '02.11.2026',
      operationTime: '00:00:00',
      processingDate: '04.11.2026',
      authCode: '637448',
      description: 'Возврат Refund guilinshi, 02.11.26 00:00:00 637448 TransactionId :38676755029',
      amounts: [{ sum: 1236, instrument: 'CNY' }, { sum: 182.86, instrument: 'USD' }],
      place: 'ALP*guilinlijiangq, guilinshi,'
    })
  })
})

// Source: IBT24 statement of the same account, period 01.07.2026–01.08.2026, generated 04.12.2026;
// extracted and anonymized the same way, also the top-up recipient phone and operation ID.
describe('parseStatement of a statement with a bank app top-up', () => {
  const statements = parseStatement(fs.readFileSync(path.join(__dirname, '../fixtures/statement-usd-2026-07.txt'), 'utf8'))

  it('parses the statement header and every table row', () => {
    expect(statements).toHaveLength(1)
    const { rows, ...header } = statements[0]
    expect(header).toEqual({
      accountNumber: '20228840000000000001',
      periodStart: '01.07.2026',
      periodEnd: '01.08.2026',
      summaryAmounts: [
        { sum: 23021.59, instrument: 'USD' },
        { sum: 2661.71, instrument: 'USD' },
        { sum: 22102.33, instrument: 'USD' },
        { sum: 1742.45, instrument: 'USD' }
      ]
    })
    // 56 purchases, 11 incoming transfers, 1 top-up and 1 card fee printed in the PDF
    expect(rows).toHaveLength(69)
  })

  it('decodes the HTML entities of the text layer and keeps the clipped description', () => {
    expect(statements[0].rows[63]).toEqual({
      operationDate: '01.07.2026',
      operationTime: '01:11:19',
      processingDate: '01.07.2026',
      authCode: null,
      description: 'Пополнение счета через приложение банка "Т-Банк". Получатель: 79000000000. ID 1a2b3c4d-0000-4000-8000-',
      amounts: [{ sum: 178217.82, instrument: 'RUB' }, { sum: 2192.08, instrument: 'USD' }],
      place: null
    })
  })
})

// Source: IBT24 statement of the same account, period 01.06.2026–01.07.2026, generated 04.12.2026;
// extracted and anonymized the same way, also the own current account and card numbers.
describe('parseStatement of a statement with a transfer from the own current account', () => {
  const statements = parseStatement(fs.readFileSync(path.join(__dirname, '../fixtures/statement-usd-2026-06.txt'), 'utf8'))

  it('parses the statement header and every table row', () => {
    expect(statements).toHaveLength(1)
    const { rows, ...header } = statements[0]
    expect(header).toEqual({
      accountNumber: '20228840000000000001',
      periodStart: '01.06.2026',
      periodEnd: '01.07.2026',
      summaryAmounts: [
        { sum: 38893.81, instrument: 'USD' },
        { sum: 10489.17, instrument: 'USD' },
        { sum: 31066.35, instrument: 'USD' },
        { sum: 2661.71, instrument: 'USD' }
      ]
    })
    // 53 purchases, 7 incoming transfers, 5 top-ups, 1 own-account transfer and 1 card fee printed in the PDF
    expect(rows).toHaveLength(67)
  })

  it('reads the bank app place cell of the own-account transfer up to its end', () => {
    expect(statements[0].rows[40]).toEqual({
      operationDate: '12.06.2026',
      operationTime: '00:17:46',
      processingDate: '15.06.2026',
      authCode: '964577',
      description: 'Со счета на свою карту. Текущий счет *000002 -- Visa *0000. Операция No2016674402 Код авторизации:964577',
      amounts: [{ sum: 10000, instrument: 'USD' }, { sum: 10000, instrument: 'USD' }],
      place: '24.ibt.tj, DUSHANBE, IBTBANK'
    })
    // The next row starts right after the place cell
    expect(statements[0].rows[41].operationDate).toBe('09.06.2026')
  })
})

// Source: IBT24 statement of the same account, period 01.07.2025–01.04.2026 (38 pages), generated 04.12.2026;
// extracted and anonymized the same way, also the other users' card numbers, payee phone, Airbnb and Vrbo codes
// and top-up operation IDs.
describe('parseStatement of a nine-month statement', () => {
  const statements = parseStatement(fs.readFileSync(path.join(__dirname, '../fixtures/statement-usd-2025-07-2026-03.txt'), 'utf8'))

  it('parses the statement header and every table row', () => {
    expect(statements).toHaveLength(1)
    const { rows, ...header } = statements[0]
    expect(header).toEqual({
      accountNumber: '20228840000000000001',
      periodStart: '01.07.2025',
      periodEnd: '01.04.2026',
      summaryAmounts: [
        { sum: 112878.39, instrument: 'USD' },
        { sum: 5349.74, instrument: 'USD' },
        { sum: 122458.4, instrument: 'USD' },
        { sum: 14929.75, instrument: 'USD' }
      ]
    })
    expect(rows).toHaveLength(652)
  })

  it.each([
    [
      'bank app place cell of an outgoing own-account transfer, with a spaced separator wrapped at the line end',
      21,
      {
        operationDate: '20.03.2026',
        operationTime: '10:45:17',
        processingDate: '27.03.2026',
        authCode: '664962',
        description: 'С карты на свой счет. Visa *0000 -- Текущий счет *000002. Операция No2014833149 TransactionId :32588356076',
        amounts: [{ sum: -10000, instrument: 'USD' }, { sum: -10000, instrument: 'USD' }],
        place: '24.ibt.tj, DUSHANBE, IBTBANK'
      }
    ],
    [
      'exchange record with the place cell of the operation it copies',
      622,
      {
        operationDate: '23.07.2025',
        operationTime: '14:01:07',
        processingDate: '25.07.2025',
        authCode: '526704',
        description: 'Реализованная курсовая разница на сумму 105.2600USD. Исходный документ Мем.ор. N 384956, валюта USD, курс сделки 9.5003 1, текущий',
        amounts: [{ sum: -1000, instrument: 'TJS' }, { sum: -105.26, instrument: 'USD' }],
        place: 'h. Rudaki, Dushanbe,'
      }
    ],
    [
      'last row before the signature, without a place cell',
      651,
      {
        operationDate: '01.07.2025',
        operationTime: '08:00:14',
        processingDate: '01.07.2025',
        authCode: null,
        description: 'Пополнение счета через приложение Сбербанк - онлайн. Получатель: 79000000000. 01.07.25 07:57:51',
        amounts: [{ sum: 85000, instrument: 'RUB' }, { sum: 1049.24, instrument: 'USD' }],
        place: null
      }
    ]
  ])('parses the %s', (_name, index, expected) => {
    expect(statements[0].rows[index]).toEqual(expected)
  })
})
