import { convertTransaction } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete transaction-history (mid 14) record, anonymized; see fixtures/provenance.md.
describe('interest', () => {
  it('converts a monthly interest payment', () => {
    const account: AccountOrCard = { id: '1012345678', type: AccountType.ccard, title: '1012345678', instrument: 'VND', syncIds: ['1012345678', '452404******1234'], balance: 215408 }
    const raw = {
      Amount: '47',
      CD: '+',
      Description: 'INTEREST PAYMENT',
      DorCCode: 'C',
      EffDate: '2026-11-25',
      PCTime: '234732',
      PostingDate: '2026-11-25',
      PostingTime: '234732',
      Reference: '9701 - 1012345678',
      Remark: 'INTEREST PAYMENT',
      SeqNo: '1012345678',
      Teller: '9701',
      TnxCode: '97',
      TransactionDate: '25/11/2026',
      curCode: 'VND',
      tranDate: '25/11/2026'
    }

    expect(convertTransaction(raw, account)).toEqual({
      hold: false,
      date: new Date(2026, 10, 25, 23, 47, 32),
      movements: [{ id: null, account: { id: '1012345678' }, invoice: null, sum: 47, fee: 0 }],
      merchant: null,
      comment: 'INTEREST PAYMENT'
    })
  })
})
