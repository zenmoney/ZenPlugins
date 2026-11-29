import { AccountType } from '../../../../../types/zenmoney'
import { convertPdfStatementTransaction } from '../../../converters/transactions'

it('preserves the printed USD purchase and leaves the unavailable KZT amount unset', () => {
  // Freedom Bank card statement, 29 Nov 2026, page 3. Account identifiers are anonymized.
  const account = {
    balance: 4.3,
    id: 'KZ00000B000000001KZT',
    instrument: 'KZT',
    title: 'Deposit Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['1234']
  }
  const source = {
    hold: false,
    date: '2026-11-27T00:00:00.000',
    originalAmount: '-16.88 USD',
    amount: '-16.88',
    description: 'Ekomedservis Minsk BY',
    statementUid: 'statement-uid',
    originString: '27.11.2026 -16.88 $ USD Покупка Ekomedservis Minsk BY'
  }

  expect(convertPdfStatementTransaction(source, account)).toEqual({
    statementUid: 'statement-uid',
    transaction: {
      hold: false,
      date: new Date('2026-11-27T00:00:00.000'),
      comment: null,
      merchant: { title: 'Ekomedservis', city: 'Minsk', country: 'Belarus', mcc: null, location: null, category: null },
      movements: [{
        id: '643c3e679a5a',
        account: { id: 'KZ00000B000000001KZT' },
        invoice: { sum: -16.88, instrument: 'USD' },
        sum: null,
        fee: 0
      }]
    }
  })
})
