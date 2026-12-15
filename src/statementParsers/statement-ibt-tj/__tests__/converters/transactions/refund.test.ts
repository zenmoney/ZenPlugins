import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'
import { ParsedStatement } from '../../../models'

// Source rows: IBT24 USD payment account statement 03.11.2026–04.12.2026
// (__tests__/fixtures/statement-usd-2026-11.txt), as parsed by parser-pdf; anonymized.
describe('convertTransactions refunds', () => {
  it('converts a same-currency refund identified by its TransactionId', () => {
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
          operationDate: '18.11.2026',
          operationTime: '00:00:00',
          processingDate: '20.11.2026',
          authCode: '035905',
          description: 'Возврат Refund 495 465 8090, 18.11.26 00:00:00 035905 TransactionId :39121600074',
          amounts: [{ sum: 3239.32, instrument: 'USD' }, { sum: 3239.32, instrument: 'USD' }],
          place: 'AIRBNB * HMAAAAAAAA, 495 465 8090,'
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
        date: new Date(2026, 10, 18, 0, 0, 0),
        movements: [
          {
            id: '39121600074',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: 3239.32,
            fee: 0
          }
        ],
        merchant: {
          title: 'AIRBNB * HMAAAAAAAA',
          city: null,
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })

  it('keeps a foreign-currency purchase and its refund that share the authorization code as two operations', () => {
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
          operationDate: '02.11.2026',
          operationTime: '13:28:40',
          processingDate: '04.11.2026',
          authCode: '637448',
          description: 'Оплата Purchase (POS - o) guilinshi, 02.11.26 13:28:40 637448 Код авторизации:637448',
          amounts: [{ sum: -1236, instrument: 'CNY' }, { sum: -188.52, instrument: 'USD' }],
          place: 'ALP*guilinlijiangq, guilinshi,'
        },
        {
          operationDate: '02.11.2026',
          operationTime: '00:00:00',
          processingDate: '04.11.2026',
          authCode: '637448',
          description: 'Возврат Refund guilinshi, 02.11.26 00:00:00 637448 TransactionId :38676755029',
          amounts: [{ sum: 1236, instrument: 'CNY' }, { sum: 182.86, instrument: 'USD' }],
          place: 'ALP*guilinlijiangq, guilinshi,'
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

    // Sorted by date: the refund row is dated 00:00:00 of the same day
    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 10, 2, 0, 0, 0),
        movements: [
          {
            id: '38676755029',
            account: { id: '20228840000000000001' },
            invoice: { sum: 1236, instrument: 'CNY' },
            sum: 182.86,
            fee: 0
          }
        ],
        merchant: {
          title: 'ALP*guilinlijiangq',
          city: 'guilinshi',
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      },
      {
        hold: false,
        date: new Date(2026, 10, 2, 13, 28, 40),
        movements: [
          {
            id: '637448 02.11.2026 13:28:40',
            account: { id: '20228840000000000001' },
            invoice: { sum: -1236, instrument: 'CNY' },
            sum: -188.52,
            fee: 0
          }
        ],
        merchant: {
          title: 'ALP*guilinlijiangq',
          city: 'guilinshi',
          country: null,
          mcc: null,
          location: null
        },
        comment: null
      }
    ])
  })
})
