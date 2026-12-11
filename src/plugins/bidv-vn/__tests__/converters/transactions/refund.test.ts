import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete account history (mid 12) record, anonymized; see fixtures/provenance.md.
// A marketplace refund arrives as an incoming Napas transfer from the marketplace's account.
describe('refund', () => {
  it('keeps the note of a marketplace refund', () => {
    const account: AccountOrCard = { id: '1234567890', type: AccountType.checking, title: '1234567890', instrument: 'VND', syncIds: ['1234567890'], balance: 22000000 }
    const rows = [{
      amount: '422799',
      balance: '20000000',
      ccy: 'VND',
      postingDate: '071126',
      postingOrder: 'IFX|22|MDAyMzU5MzQ1MDY3OTEzNjY3MTYwMA==',
      refNo: '8681VlmW-8DRD8onfF',
      runbal: '20422799',
      txnDate: '07/11/2026',
      txnRemark: 'TKThe :113000179095, tai ICBVVNVX. Shopee Marketplace Refund 1030000300225420461 2119014827801948160-020097041511071731202026lD2r222980',
      txnTime: '17:31:20',
      txnType: '+'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 10, 7, 17, 31, 20),
      movements: [{ id: '8681VlmW-8DRD8onfF', account: { id: '1234567890' }, invoice: null, sum: 422799, fee: 0 }],
      merchant: null,
      comment: 'Shopee Marketplace Refund 1030000300225420461 2119014827801948160'
    }])
  })
})
