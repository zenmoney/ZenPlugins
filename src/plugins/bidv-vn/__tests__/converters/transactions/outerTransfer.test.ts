import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete account history (mid 12) record, anonymized; see fixtures/provenance.md.
// The recipient holder name is the account holder's name in the other word order; transfers from the same
// account arrive as "Sent by <name> from my Timo", so it is the customer's own account at another bank.
describe('outgoing transfer to an own account at another bank', () => {
  it('imports the transfer with the recipient account and holder', () => {
    const account: AccountOrCard = { id: '1234567890', type: AccountType.checking, title: '1234567890', instrument: 'VND', syncIds: ['1234567890'], balance: 22000000 }
    const rows = [{
      amount: '1650000',
      balance: '23650000',
      ccy: 'VND',
      postingDate: '071226',
      postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjYwNDcwMA==',
      refNo: '08321wUM-8EAHiVcM7',
      runbal: '22000000',
      txnDate: '07/12/2026',
      txnRemark: 'MB-TKThe 9021000000001_BINH TRAN, tai BVBank Timo. ND TRAN BINH Transfer -CTLNHIDO000017727706163',
      txnTime: '08:41:23',
      txnType: '-'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 11, 7, 8, 41, 23),
      movements: [
        { id: '08321wUM-8EAHiVcM7', account: { id: '1234567890' }, invoice: null, sum: -1650000, fee: 0 },
        { id: null, account: { type: null, instrument: 'VND', company: null, syncIds: ['9021000000001'] }, invoice: null, sum: 1650000, fee: 0 }
      ],
      merchant: { title: 'BINH TRAN', city: null, country: null, mcc: null, location: null },
      comment: null
    }])
  })
})
