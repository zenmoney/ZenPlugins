import { AccountType } from '../../../../../types/zenmoney'
import { convertTransactions } from '../../../converters'

// Real wallet records with replaced identifiers; see ../../fixtures/provenance.md.
describe('top-up', () => {
  const accountId = 'batteryfly-by:5c1d7e20-3b4a-4f68-9a15-0d2e6b7c8f91'

  it('imports a card top-up as a transfer from an unknown bank card', () => {
    expect(convertTransactions([{
      id: 910005,
      type: 'ACCOUNT_PAYMENT',
      subtype: 'TOPUP',
      amount: 10,
      balanceAmount: 10,
      accountBefore: 40,
      accountAfter: 50,
      created: '2026-07-03T10:10:56.165931Z',
      invoiceTopUpExists: false,
      topUpSource: 'ACCOUNT_PAYMENT'
    }], [], accountId)).toEqual([{
      hold: false,
      date: new Date('2026-07-03T10:10:56.165Z'),
      movements: [{ id: '910005', account: { id: accountId }, invoice: null, sum: 10, fee: 0 }, { id: null, account: { type: AccountType.ccard, instrument: 'BYN', company: null, syncIds: null }, invoice: null, sum: -10, fee: 0 }],
      merchant: null,
      comment: 'Пополнение банковской картой'
    }])
  })
})
