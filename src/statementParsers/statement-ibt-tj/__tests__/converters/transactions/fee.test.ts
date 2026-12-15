import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'
import { ParsedStatement } from '../../../models'

// Source row: IBT24 USD payment account statement 03.11.2026–04.12.2026
// (__tests__/fixtures/statement-usd-2026-11.txt), as parsed by parser-pdf; anonymized.
describe('convertTransactions card fees', () => {
  it('takes the account-currency amount of a monthly card fee printed before its TJS equivalent', () => {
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
          operationDate: '21.11.2026',
          operationTime: '06:35:57',
          processingDate: '23.11.2026',
          authCode: null,
          description: 'Комиссия за ежемесячное обслуживание карты 4126***0000. Период с 23.10.26 по 22.11.26',
          amounts: [{ sum: -5, instrument: 'USD' }, { sum: -46.06, instrument: 'TJS' }],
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

    // The statement totals include -5,00 USD for this row, so the TJS line has no balance effect
    expect(convertTransactions([statement], [account])).toEqual([
      {
        hold: false,
        date: new Date(2026, 10, 21, 6, 35, 57),
        movements: [
          {
            id: '4126***0000 21.11.2026 06:35:57',
            account: { id: '20228840000000000001' },
            invoice: null,
            sum: -5,
            fee: 0
          }
        ],
        merchant: null,
        comment: 'Комиссия за ежемесячное обслуживание карты 4126***0000. Период с 23.10.26 по 22.11.26'
      }
    ])
  })
})
