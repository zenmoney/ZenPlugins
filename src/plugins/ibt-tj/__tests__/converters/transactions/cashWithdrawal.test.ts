import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'
import { ParsedStatement } from '../../../models'

// Source rows: IBT24 USD payment account statement 01.07.2025–01.04.2026
// (__tests__/fixtures/statement-usd-2025-07-2026-03.txt), as parsed by parser-pdf; anonymized.
describe('convertTransactions cash withdrawals', () => {
  it('converts a TJS withdrawal from another bank ATM, its separate fee, and skips the exchange record copying it', () => {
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
          operationDate: '23.07.2025',
          operationTime: '14:01:07',
          processingDate: '25.07.2025',
          authCode: '526704',
          description: 'Комиссия за снятие наличных в чужом АТМ Cash withdrawal on ATM not on us fee Dushanbe, 23.07.25 14:01:07 526704',
          amounts: [{ sum: -1000, instrument: 'TJS' }, { sum: -1.5, instrument: 'USD' }],
          place: 'h. Rudaki, Dushanbe,'
        },
        {
          operationDate: '23.07.2025',
          operationTime: '14:01:07',
          processingDate: '25.07.2025',
          authCode: '526704',
          description: 'Реализованная курсовая разница на сумму 105.2600USD. Исходный документ Мем.ор. N 384956, валюта USD, курс сделки 9.5003 1, текущий',
          amounts: [{ sum: -1000, instrument: 'TJS' }, { sum: -105.26, instrument: 'USD' }],
          place: 'h. Rudaki, Dushanbe,'
        },
        {
          operationDate: '23.07.2025',
          operationTime: '14:01:07',
          processingDate: '25.07.2025',
          authCode: '526704',
          description: 'Снятие наличных в чужом устройстве Cash withdrawal Manual cash not on us Dushanbe, 23.07.25 14:01:07 526704',
          amounts: [{ sum: -1000, instrument: 'TJS' }, { sum: -105.26, instrument: 'USD' }],
          place: 'h. Rudaki, Dushanbe,'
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

    // The fee row shows the withdrawn 1000 TJS as its operation amount: the fee itself is 1.50 USD
    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2025, 6, 23, 14, 1, 7),
        movements: [
          {
            id: '526704 23.07.2025 14:01:07',
            account: { id: '20228840000000000001' },
            invoice: { sum: -1000, instrument: 'TJS' },
            sum: -105.26,
            fee: 0
          },
          {
            id: null,
            account: { type: AccountType.cash, instrument: 'TJS', company: null, syncIds: null },
            invoice: null,
            sum: 1000,
            fee: 0
          }
        ],
        merchant: {
          title: 'h. Rudaki',
          city: 'Dushanbe',
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      },
      {
        hold: false,
        date: new Date(2025, 6, 23, 14, 1, 7),
        movements: [
          {
            id: '526704 23.07.2025 14:01:07 fee',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -1.5,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Комиссия за снятие наличных в чужом АТМ'
      }
    ])
  })

  it('converts an NZD withdrawal whose authorization confirmation is clipped', () => {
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
          operationDate: '30.12.2025',
          operationTime: '04:03:17',
          processingDate: '06.01.2026',
          authCode: '884899',
          description: 'Комиссия за снятие наличных в чужом АТМ Cash withdrawal on ATM not on us fee AUCKLAND, 30.12.25 04:03:17 884899 Код авторизации:',
          amounts: [{ sum: -497, instrument: 'NZD' }, { sum: -4.42, instrument: 'USD' }],
          place: 'BP CONNECT LUNN AVE, AUCKLAND,'
        },
        {
          operationDate: '30.12.2025',
          operationTime: '04:03:17',
          processingDate: '07.01.2026',
          authCode: '884899',
          description: 'Снятие наличных в чужом устройстве Cash withdrawal Manual cash not on us AUCKLAND, 30.12.25 04:03:17 884899 Код авторизации:',
          amounts: [{ sum: -497, instrument: 'NZD' }, { sum: -294.35, instrument: 'USD' }],
          place: 'BP CONNECT LUNN AVE, AUCKLAND,'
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
        date: new Date(2025, 11, 30, 4, 3, 17),
        movements: [
          {
            id: '884899 30.12.2025 04:03:17',
            account: { id: '20228840000000000001' },
            invoice: { sum: -497, instrument: 'NZD' },
            sum: -294.35,
            fee: 0
          },
          {
            id: null,
            account: { type: AccountType.cash, instrument: 'NZD', company: null, syncIds: null },
            invoice: null,
            sum: 497,
            fee: 0
          }
        ],
        merchant: {
          title: 'BP CONNECT LUNN AVE',
          city: 'AUCKLAND',
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      },
      {
        hold: false,
        date: new Date(2025, 11, 30, 4, 3, 17),
        movements: [
          {
            id: '884899 30.12.2025 04:03:17 fee',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -4.42,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Комиссия за снятие наличных в чужом АТМ'
      }
    ])
  })

  // [model] An exchange record is skipped only together with the operation it copies:
  // alone it is not explained by the statement and must stay visible
  it('rejects an exchange record without the operation it copies', () => {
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
          operationDate: '23.07.2025',
          operationTime: '14:01:07',
          processingDate: '25.07.2025',
          authCode: '526704',
          description: 'Реализованная курсовая разница на сумму 105.2600USD. Исходный документ Мем.ор. N 384956, валюта USD, курс сделки 9.5003 1, текущий',
          amounts: [{ sum: -1000, instrument: 'TJS' }, { sum: -105.26, instrument: 'USD' }],
          place: 'h. Rudaki, Dushanbe,'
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

    expect(() => convertTransactions([statement], [account])).toThrow('IBT exchange record has no matching operation')
  })
})
