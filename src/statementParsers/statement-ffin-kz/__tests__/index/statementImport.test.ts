import { AccountType } from '../../../../types/zenmoney'
import { convertStatements } from '../../statementMerge'

it('retains the booked purchase and refund from overlapping statements exactly once', () => {
  // Freedom Bank card statement, 29 Nov 2026, Super Card. Only the two observed rows are needed at the post-parsing boundary.
  const account = {
    balance: 0,
    id: 'KZ00000B000000002KZT',
    instrument: 'KZT',
    title: 'Super Card',
    type: AccountType.ccard as const,
    savings: false,
    syncIds: ['5678']
  }
  const statement = {
    account,
    transactions: [
      {
        hold: false,
        date: '2026-11-17T00:00:00.000',
        originalAmount: '+2170.36 KZT',
        amount: '+2170.36',
        description: 'Возврат. Отмена покупки',
        statementUid: 'statement-uid',
        originString: '17.11.2026 +2,170.36 ₸ KZT Покупка Возврат. Отмена покупки'
      },
      {
        hold: false,
        date: '2026-11-17T00:00:00.000',
        originalAmount: '-2170.36 KZT',
        amount: '-2170.36',
        description: 'TTP ANYTIME.KZ ALMATY KZ',
        statementUid: 'statement-uid',
        originString: '17.11.2026 -2,170.36 ₸ KZT Покупка TTP ANYTIME.KZ ALMATY KZ'
      }
    ]
  }
  const expected = {
    accounts: [account],
    transactions: [
      {
        hold: false,
        date: new Date('2026-11-17T00:00:00.000'),
        comment: null,
        merchant: { title: 'TTP ANYTIME', city: 'Almaty', country: 'Kazakhstan', mcc: null, location: null, category: null },
        movements: [{ id: 'a82ceba936d0', account: { id: 'KZ00000B000000002KZT' }, invoice: null, sum: -2170.36, fee: 0 }]
      },
      {
        hold: false,
        date: new Date('2026-11-17T00:00:00.000'),
        comment: null,
        merchant: { title: 'Возврат', city: null, country: null, mcc: null, location: null, category: null },
        movements: [{ id: '911eb044f18b', account: { id: 'KZ00000B000000002KZT' }, invoice: null, sum: 2170.36, fee: 0 }]
      }
    ]
  }

  expect(convertStatements([statement])).toEqual(expected)
  expect(convertStatements([statement, statement])).toEqual(expected)
})
