import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions, parseAuthorizationConfirmation } from '../../../converters'
import { ParsedStatement } from '../../../models'

// mail_inbound 279687, ibt-tj 2. Only the complete description suffix was
// recorded, with no row or statement, so check the confirmation field alone.
it('reads the repeated authorization code before a separate transaction ID', () => {
  expect(parseAuthorizationConfirmation(' Код авторизации:825108 TransactionId: 39903275666')).toBe('825108')
})

// Source rows: IBT24 USD payment account statement 03.11.2026–04.12.2026
// (__tests__/fixtures/statement-usd-2026-11.txt), as parsed by parser-pdf; anonymized.
describe('convertTransactions purchases', () => {
  it('converts a same-currency purchase whose city field holds the merchant phone number', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '03.11.2026',
      periodEnd: '04.12.2026',
      summaryAmounts: [
        { sum: 24427.18, instrument: 'USD' },
        { sum: 17465.46, instrument: 'USD' },
        { sum: 24532.16, instrument: 'USD' },
        { sum: 17570.44, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '01.12.2026',
          operationTime: '20:55:14',
          processingDate: '03.12.2026',
          authCode: '010662',
          description: 'Оплата Purchase (POS - o) 18002752273, 01.12.26 20:55:14 010662 Код авторизации:010662',
          amounts: [{ sum: -44.96, instrument: 'USD' }, { sum: -44.96, instrument: 'USD' }],
          place: 'APPLEADS APPLE226, 18002752273,'
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 17570.44
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 11, 1, 20, 55, 14),
        movements: [
          {
            id: '010662 01.12.2026 20:55:14',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -44.96,
            fee: 0
          }
        ],
        merchant: {
          title: 'APPLEADS APPLE226',
          city: null,
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })

  // Source row: statement 01.08.2026–01.09.2026 (__tests__/fixtures/statement-usd-2026-08.txt)
  it('drops a merchant phone number written with spaces from the city', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '01.08.2026',
      periodEnd: '01.09.2026',
      summaryAmounts: [
        { sum: 16542.49, instrument: 'USD' },
        { sum: 1742.45, instrument: 'USD' },
        { sum: 18961.79, instrument: 'USD' },
        { sum: 4161.75, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '29.08.2026',
          operationTime: '14:35:09',
          processingDate: '31.08.2026',
          authCode: '090682',
          description: 'Оплата Purchase (POS - o) 800 275 2273, 29.08.26 14:35:09 090682 Код авторизации:090682',
          amounts: [{ sum: -507.06, instrument: 'USD' }, { sum: -507.06, instrument: 'USD' }],
          place: 'APPLEADS APPLE164, 800 275 2273,'
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 4161.75
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 7, 29, 14, 35, 9),
        movements: [
          {
            id: '090682 29.08.2026 14:35:09',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -507.06,
            fee: 0
          }
        ],
        merchant: {
          title: 'APPLEADS APPLE164',
          city: null,
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })

  it('converts a foreign-currency purchase with the operation amount as invoice', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '03.11.2026',
      periodEnd: '04.12.2026',
      summaryAmounts: [
        { sum: 24427.18, instrument: 'USD' },
        { sum: 17465.46, instrument: 'USD' },
        { sum: 24532.16, instrument: 'USD' },
        { sum: 17570.44, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '24.11.2026',
          operationTime: '16:23:37',
          processingDate: '27.11.2026',
          authCode: '200890',
          description: 'Оплата Purchase (POS - o) PHUKET, 24.11.26 16:23:37 200890 Код авторизации:200890',
          amounts: [{ sum: -2090, instrument: 'THB' }, { sum: -62.55, instrument: 'USD' }],
          place: 'NTT*BRUT AND MORE PHUKET, PHUKET,'
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 17570.44
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 10, 24, 16, 23, 37),
        movements: [
          {
            id: '200890 24.11.2026 16:23:37',
            account: { id: '20228840000000000001' },
            invoice: { sum: -2090, instrument: 'THB' },
            sum: -62.55,
            fee: 0
          }
        ],
        // The city is repeated from the description; everything before ", PHUKET," is the merchant name
        merchant: {
          title: 'NTT*BRUT AND MORE PHUKET',
          city: 'PHUKET',
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })

  it('keeps a comma inside the merchant name', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '03.11.2026',
      periodEnd: '04.12.2026',
      summaryAmounts: [
        { sum: 24427.18, instrument: 'USD' },
        { sum: 17465.46, instrument: 'USD' },
        { sum: 24532.16, instrument: 'USD' },
        { sum: 17570.44, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '28.11.2026',
          operationTime: '06:25:25',
          processingDate: '30.11.2026',
          authCode: '622815',
          description: 'Оплата Purchase (POS - o) TYPESAFE AI, 28.11.26 06:25:25 622815 Код авторизации:622815',
          amounts: [{ sum: -5, instrument: 'USD' }, { sum: -5, instrument: 'USD' }],
          place: 'TYPESAFE AI, INC., TYPESAFE AI,'
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 17570.44
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 10, 28, 6, 25, 25),
        movements: [
          {
            id: '622815 28.11.2026 06:25:25',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -5,
            fee: 0
          }
        ],
        merchant: {
          title: 'TYPESAFE AI, INC.',
          city: 'TYPESAFE AI',
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })

  // Source rows: IBT24 USD payment account statement 01.07.2025–01.04.2026
  // (__tests__/fixtures/statement-usd-2025-07-2026-03.txt), as parsed by parser-pdf; anonymized.
  it('converts a 2025 purchase whose description has no authorization confirmation', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '01.07.2025',
      periodEnd: '01.04.2026',
      summaryAmounts: [
        { sum: 112878.39, instrument: 'USD' },
        { sum: 5349.74, instrument: 'USD' },
        { sum: 122458.4, instrument: 'USD' },
        { sum: 14929.75, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '07.12.2025',
          operationTime: '10:01:24',
          processingDate: '08.12.2025',
          authCode: '638815',
          description: 'Оплата Purchase (POS - o) JOHNSONVILLE, 07.12.25 10:01:24 638815',
          amounts: [{ sum: -111.61, instrument: 'NZD' }, { sum: -65.59, instrument: 'USD' }],
          place: 'WOOLWORTHS NZ MOOREFIELD, JOHNSONVILLE,'
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 14929.75
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2025, 11, 7, 10, 1, 24),
        movements: [
          {
            id: '638815 07.12.2025 10:01:24',
            account: { id: '20228840000000000001' },
            invoice: { sum: -111.61, instrument: 'NZD' },
            sum: -65.59,
            fee: 0
          }
        ],
        merchant: {
          title: 'WOOLWORTHS NZ MOOREFIELD',
          city: 'JOHNSONVILLE',
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })

  it('converts a QR code payment to the named shop', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '01.07.2025',
      periodEnd: '01.04.2026',
      summaryAmounts: [
        { sum: 112878.39, instrument: 'USD' },
        { sum: 5349.74, instrument: 'USD' },
        { sum: 122458.4, instrument: 'USD' },
        { sum: 14929.75, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '20.07.2025',
          operationTime: '07:25:44',
          processingDate: '21.07.2025',
          authCode: '186739',
          description: 'Оплата по QR коду коммерсанта. Плательщик Иван И., +790***000, Visa *0000. Магазин АЗС-1. Операция No2010343184',
          amounts: [{ sum: -64.25, instrument: 'USD' }, { sum: -64.25, instrument: 'USD' }],
          place: '24.ibt.tj, DUSHANBE, IBTBANK'
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 14929.75
    }

    // The payer name and phone of the description are not kept
    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2025, 6, 20, 7, 25, 44),
        movements: [
          {
            id: '186739 20.07.2025 07:25:44',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -64.25,
            fee: 0
          }
        ],
        merchant: {
          title: 'АЗС-1',
          city: null,
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })

  it('converts a service payment without its payee account number', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '01.07.2025',
      periodEnd: '01.04.2026',
      summaryAmounts: [
        { sum: 112878.39, instrument: 'USD' },
        { sum: 5349.74, instrument: 'USD' },
        { sum: 122458.4, instrument: 'USD' },
        { sum: 14929.75, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '19.07.2025',
          operationTime: '12:42:18',
          processingDate: '21.07.2025',
          authCode: '097308',
          description: 'Оплата за alif mobi, (00)000-00-00. Операция No2010334145 TransactionId :26562394342',
          amounts: [{ sum: -470.77, instrument: 'USD' }, { sum: -470.77, instrument: 'USD' }],
          place: '24.ibt.tj, DUSHANBE, IBTBANK'
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 14929.75
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2025, 6, 19, 12, 42, 18),
        movements: [
          {
            id: '2010334145',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -470.77,
            fee: 0
          }
        ],
        merchant: {
          title: 'alif mobi',
          city: null,
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })
})
