import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'
import { ParsedStatement } from '../../../models'

// Source rows: IBT24 USD payment account statement 03.11.2026–04.12.2026
// (__tests__/fixtures/statement-usd-2026-11.txt), as parsed by parser-pdf; anonymized.
// Transfers whose other side is outside this synchronization.
describe('convertTransactions external transfers', () => {
  it('converts a transfer with an operation ID and an empty sender cell', () => {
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
          operationDate: '30.11.2026',
          operationTime: '17:27:20',
          processingDate: '30.11.2026',
          authCode: null,
          description: 'Перевод через XFERIN. ID операции: 441cd2ba-b9d0-439f-bf3e-2b4fd02a804eae7afca9-dd80-46c5-be07-64a5c3332376. Отправитель:',
          amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1178.22, instrument: 'USD' }],
          place: null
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
        date: new Date(2026, 10, 30, 17, 27, 20),
        movements: [
          {
            id: '441cd2ba-b9d0-439f-bf3e-2b4fd02a804eae7afca9-dd80-46c5-be07-64a5c3332376',
            account: { id: '20228840000000000001' },
            invoice: { sum: 99009.9, instrument: 'RUB' },
            sum: 1178.22,
            fee: 0
          },
          {
            id: null,
            account: { type: null, instrument: 'RUB', company: null, syncIds: null },
            invoice: null,
            sum: -99009.9,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Перевод через XFERIN'
      }
    ])
  })

  it('keeps the abbreviated sender of a transfer whose sender cell is clipped', () => {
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
          operationDate: '29.11.2026',
          operationTime: '07:15:53',
          processingDate: '30.11.2026',
          authCode: null,
          description: 'Перевод через Sberbank. ID операции: a7dc17b5-726d-48cf-81f0-29a2687efc95. Отправитель: Иван И.. Получатель:',
          amounts: [{ sum: 187150, instrument: 'RUB' }, { sum: 2227.09, instrument: 'USD' }],
          place: null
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
        date: new Date(2026, 10, 29, 7, 15, 53),
        movements: [
          {
            id: 'a7dc17b5-726d-48cf-81f0-29a2687efc95',
            account: { id: '20228840000000000001' },
            invoice: { sum: 187150, instrument: 'RUB' },
            sum: 2227.09,
            fee: 0
          },
          {
            id: null,
            account: { type: null, instrument: 'RUB', company: null, syncIds: null },
            invoice: null,
            sum: -187150,
            fee: 0
          }
        ],
        merchant: {
          title: 'Иван И.',
          city: null,
          country: null,
          mcc: null,
          location: null
        },
        comment: 'Перевод через Sberbank'
      }
    ])
  })

  it('keeps two numbered transfers made at the same second as separate operations', () => {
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
          operationDate: '08.11.2026',
          operationTime: '06:36:48',
          processingDate: '09.11.2026',
          authCode: null,
          description: 'Перевод Sberbank. Nob02f6c20-f822-4be7-835c-96d9d87c151e oson_id=9565585',
          amounts: [{ sum: 246250, instrument: 'RUB' }, { sum: 2905.75, instrument: 'USD' }],
          place: null
        },
        {
          operationDate: '08.11.2026',
          operationTime: '06:36:48',
          processingDate: '09.11.2026',
          authCode: null,
          description: 'Перевод XFERIN. No0e9c2e81-81ff-4563-8b94-90a9078f36cf55fa397a-7d67-4e75-81b6-6401edb1b184 oson_id=9565599',
          amounts: [{ sum: 99009.9, instrument: 'RUB' }, { sum: 1168.32, instrument: 'USD' }],
          place: null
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

    // Same date: ordered by operation ID
    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 10, 8, 6, 36, 48),
        movements: [
          {
            id: '0e9c2e81-81ff-4563-8b94-90a9078f36cf55fa397a-7d67-4e75-81b6-6401edb1b184',
            account: { id: '20228840000000000001' },
            invoice: { sum: 99009.9, instrument: 'RUB' },
            sum: 1168.32,
            fee: 0
          },
          {
            id: null,
            account: { type: null, instrument: 'RUB', company: null, syncIds: null },
            invoice: null,
            sum: -99009.9,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Перевод XFERIN'
      },
      {
        hold: false,
        date: new Date(2026, 10, 8, 6, 36, 48),
        movements: [
          {
            id: 'b02f6c20-f822-4be7-835c-96d9d87c151e',
            account: { id: '20228840000000000001' },
            invoice: { sum: 246250, instrument: 'RUB' },
            sum: 2905.75,
            fee: 0
          },
          {
            id: null,
            account: { type: null, instrument: 'RUB', company: null, syncIds: null },
            invoice: null,
            sum: -246250,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Перевод Sberbank'
      }
    ])
  })

  // Source row: statement 01.07.2026–01.08.2026 (__tests__/fixtures/statement-usd-2026-07.txt)
  it('converts a top-up from a Russian bank app whose operation ID is clipped', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '01.07.2026',
      periodEnd: '01.08.2026',
      summaryAmounts: [
        { sum: 23021.59, instrument: 'USD' },
        { sum: 2661.71, instrument: 'USD' },
        { sum: 22102.33, instrument: 'USD' },
        { sum: 1742.45, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '01.07.2026',
          operationTime: '01:11:19',
          processingDate: '01.07.2026',
          authCode: null,
          description: 'Пополнение счета через приложение банка "Т-Банк". Получатель: 79000000000. ID 1a2b3c4d-0000-4000-8000-',
          amounts: [{ sum: 178217.82, instrument: 'RUB' }, { sum: 2192.08, instrument: 'USD' }],
          place: null
        }
      ]
    }
    const account: AccountOrCard = {
      id: '20228840000000000001',
      type: AccountType.ccard,
      title: 'IBT USD',
      instrument: 'USD',
      syncIds: ['20228840000000000001', '4126***0000'],
      balance: 1742.45
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 6, 1, 1, 11, 19),
        movements: [
          {
            id: '01.07.2026 01:11:19',
            account: { id: '20228840000000000001' },
            invoice: { sum: 178217.82, instrument: 'RUB' },
            sum: 2192.08,
            fee: 0
          },
          {
            id: null,
            account: { type: null, instrument: 'RUB', company: null, syncIds: null },
            invoice: null,
            sum: -178217.82,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Пополнение счета через приложение банка "Т-Банк"'
      }
    ])
  })

  // Source row: statement 01.06.2026–01.07.2026 (__tests__/fixtures/statement-usd-2026-06.txt)
  it('converts a transfer from the own current account that is outside this synchronization', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '01.06.2026',
      periodEnd: '01.07.2026',
      summaryAmounts: [
        { sum: 38893.81, instrument: 'USD' },
        { sum: 10489.17, instrument: 'USD' },
        { sum: 31066.35, instrument: 'USD' },
        { sum: 2661.71, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '12.06.2026',
          operationTime: '00:17:46',
          processingDate: '15.06.2026',
          authCode: '964577',
          description: 'Со счета на свою карту. Текущий счет *000002 -- Visa *0000. Операция No2016674402 Код авторизации:964577',
          amounts: [{ sum: 10000, instrument: 'USD' }, { sum: 10000, instrument: 'USD' }],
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
      balance: 2661.71
    }

    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 5, 12, 0, 17, 46),
        movements: [
          {
            id: '2016674402',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: 10000,
            fee: 0
          },
          {
            id: null,
            account: { type: AccountType.checking, instrument: 'USD', company: null, syncIds: ['000002'] },
            invoice: null,
            sum: -10000,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Со счета на свою карту'
      }
    ])
  })

  // [model] When the current account is imported too, the transfer is internal (TRANSFER-001):
  // it must not be disguised as external, and matching both statements is not supported yet
  it('refuses to represent a transfer from an imported current account as external', () => {
    const statement: ParsedStatement = {
      accountNumber: '20228840000000000001',
      periodStart: '01.06.2026',
      periodEnd: '01.07.2026',
      summaryAmounts: [
        { sum: 38893.81, instrument: 'USD' },
        { sum: 10489.17, instrument: 'USD' },
        { sum: 31066.35, instrument: 'USD' },
        { sum: 2661.71, instrument: 'USD' }
      ],
      rows: [
        {
          operationDate: '12.06.2026',
          operationTime: '00:17:46',
          processingDate: '15.06.2026',
          authCode: '964577',
          description: 'Со счета на свою карту. Текущий счет *000002 -- Visa *0000. Операция No2016674402 Код авторизации:964577',
          amounts: [{ sum: 10000, instrument: 'USD' }, { sum: 10000, instrument: 'USD' }],
          place: '24.ibt.tj, DUSHANBE, IBTBANK'
        }
      ]
    }
    const accounts: AccountOrCard[] = [
      {
        id: '20228840000000000001',
        type: AccountType.ccard,
        title: 'IBT USD',
        instrument: 'USD',
        syncIds: ['20228840000000000001', '4126***0000'],
        balance: 10000
      },
      {
        id: '20228840000000000002',
        type: AccountType.ccard,
        title: 'IBT USD',
        instrument: 'USD',
        syncIds: ['20228840000000000002'],
        balance: 0
      }
    ]

    expect(() => convertTransactions([statement], accounts)).toThrow('IBT transfer between two imported accounts is not supported')
  })

  // Source rows: IBT24 USD payment account statement 01.07.2025–01.04.2026
  // (__tests__/fixtures/statement-usd-2025-07-2026-03.txt), as parsed by parser-pdf; anonymized.
  it('converts a transfer from the card to the own current account outside this synchronization', () => {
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
          operationDate: '20.03.2026',
          operationTime: '10:45:17',
          processingDate: '27.03.2026',
          authCode: '664962',
          description: 'С карты на свой счет. Visa *0000 -- Текущий счет *000002. Операция No2014833149 TransactionId :32588356076',
          amounts: [{ sum: -10000, instrument: 'USD' }, { sum: -10000, instrument: 'USD' }],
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
        date: new Date(2026, 2, 20, 10, 45, 17),
        movements: [
          {
            id: '2014833149',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -10000,
            fee: 0
          },
          {
            id: null,
            account: { type: AccountType.checking, instrument: 'USD', company: null, syncIds: ['000002'] },
            invoice: null,
            sum: 10000,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'С карты на свой счет'
      }
    ])
  })

  it('converts a transfer between own accounts by its direction in the description', () => {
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
          operationDate: '05.11.2025',
          operationTime: '05:15:41',
          processingDate: '10.11.2025',
          authCode: '538900',
          description: 'Перевод между своими счетами. Visa *0000 -- Текущий счет *000002. Операция No2012196109 TransactionId :29396888958',
          amounts: [{ sum: -5000, instrument: 'USD' }, { sum: -5000, instrument: 'USD' }],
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
        date: new Date(2025, 10, 5, 5, 15, 41),
        movements: [
          {
            id: '2012196109',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -5000,
            fee: 0
          },
          {
            id: null,
            account: { type: AccountType.checking, instrument: 'USD', company: null, syncIds: ['000002'] },
            invoice: null,
            sum: 5000,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Перевод между своими счетами'
      }
    ])
  })

  it('converts a transfer to another bank user card whose operation number is clipped', () => {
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
          operationDate: '30.10.2025',
          operationTime: '22:48:34',
          processingDate: '31.10.2025',
          authCode: '490173',
          description: 'Перевод между пользователями. Отправитель Иван И., +790***000, Visa *0000. Получатель MasterCard *1111. Операция',
          amounts: [{ sum: -101.5, instrument: 'USD' }, { sum: -101.5, instrument: 'USD' }],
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

    // The sender name and phone of the description are not kept
    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2025, 9, 30, 22, 48, 34),
        movements: [
          {
            id: '490173 30.10.2025 22:48:34',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -101.5,
            fee: 0
          },
          {
            id: null,
            account: { type: AccountType.ccard, instrument: 'USD', company: null, syncIds: ['1111'] },
            invoice: null,
            sum: 101.5,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Перевод между пользователями'
      }
    ])
  })

  it('converts an incoming TJS card transfer made at another bank device', () => {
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
          operationDate: '27.07.2025',
          operationTime: '12:01:30',
          processingDate: '28.07.2025',
          authCode: '329721',
          description: 'Перевод средств через чужое устройство Money transfer not on us DUSHANBE, 27.07.25 12:01:30 329721 TransactionId: 26700532594',
          amounts: [{ sum: 3211, instrument: 'TJS' }, { sum: 331.17, instrument: 'USD' }],
          place: 'ALIF BANK VD OCT, DUSHANBE,'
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
        date: new Date(2025, 6, 27, 12, 1, 30),
        movements: [
          {
            id: '26700532594',
            account: { id: '20228840000000000001' },
            invoice: { sum: 3211, instrument: 'TJS' },
            sum: 331.17,
            fee: 0
          },
          {
            id: null,
            account: { type: null, instrument: 'TJS', company: null, syncIds: null },
            invoice: null,
            sum: -3211,
            fee: 0
          }
        ],
        merchant: {
          title: 'ALIF BANK VD OCT',
          city: 'DUSHANBE',
          country: null,
          mcc: null,
          location: null
        },
        comment: 'Перевод средств через чужое устройство'
      }
    ])
  })

  it('converts a top-up from the Sberbank app identified by the operation time', () => {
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
          operationDate: '18.03.2026',
          operationTime: '12:52:19',
          processingDate: '18.03.2026',
          authCode: null,
          description: 'Пополнение счета через приложение Сбербанк - онлайн. Получатель: 79000000000. 18.03.26 12:51:08',
          amounts: [{ sum: 177300, instrument: 'RUB' }, { sum: 2097.46, instrument: 'USD' }],
          place: null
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
        date: new Date(2026, 2, 18, 12, 52, 19),
        movements: [
          {
            id: '18.03.2026 12:52:19',
            account: { id: '20228840000000000001' },
            invoice: { sum: 177300, instrument: 'RUB' },
            sum: 2097.46,
            fee: 0
          },
          {
            id: null,
            account: { type: null, instrument: 'RUB', company: null, syncIds: null },
            invoice: null,
            sum: -177300,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Пополнение счета через приложение Сбербанк - онлайн'
      }
    ])
  })
})
