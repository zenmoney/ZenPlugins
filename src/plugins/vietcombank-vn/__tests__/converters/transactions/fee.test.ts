import { convertTransaction } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete transaction-history (mid 14) record, anonymized; see fixtures/provenance.md.
describe('bank fee', () => {
  it('converts a card issuance fee', () => {
    const account: AccountOrCard = { id: '1012345678', type: AccountType.ccard, title: '1012345678', instrument: 'VND', syncIds: ['1012345678', '452404******1234'], balance: 215408 }
    const raw = {
      Amount: '49,999',
      CD: '-',
      Description: 'VISA DEBIT CARD ISSUANCE FEE',
      DorCCode: 'D',
      EffDate: '2026-11-03',
      PCTime: '174203',
      PostingDate: '2026-11-03',
      PostingTime: '174203',
      Reference: '0004 - 00455',
      Remark: 'VISA DEBIT CARD ISSUANCE FEE',
      SeqNo: '00455',
      Teller: '0004',
      TnxCode: '74',
      TransactionDate: '03/11/2026',
      curCode: 'VND',
      tranDate: '03/11/2026'
    }

    expect(convertTransaction(raw, account)).toEqual({
      hold: false,
      date: new Date(2026, 10, 3, 17, 42, 3),
      movements: [{ id: null, account: { id: '1012345678' }, invoice: null, sum: -49999, fee: 0 }],
      merchant: null,
      comment: 'VISA DEBIT CARD ISSUANCE FEE'
    })
  })
})
