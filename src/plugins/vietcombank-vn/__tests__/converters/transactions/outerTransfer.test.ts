import { convertTransaction } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete transaction-history (mid 14) record of an incoming interbank transfer, anonymized; see fixtures/provenance.md.
// `<sender name> Transfer` is the sending app's default note (confirmed by the customer); the sender's account is outside VCB.
describe('incoming external transfer', () => {
  it('converts an incoming interbank transfer with the sender as merchant', () => {
    const account: AccountOrCard = { id: '1012345678', type: AccountType.ccard, title: '1012345678', instrument: 'VND', syncIds: ['1012345678', '452404******1234'], balance: 215408 }
    const raw = {
      Amount: '1,000,000',
      CD: '+',
      Description: 'NGUYEN VAN AN Transfer#SP#020097048811171535182026a00b000001.5388.10309.153518',
      DorCCode: 'C',
      EffDate: '2026-11-17',
      PCTime: '153518',
      PostingDate: '2026-11-17',
      PostingTime: '153518',
      Reference: '5388 - 10309',
      Remark: 'NGUYEN VAN AN Transfer#SP#020097048811171535182026a00b000001.5388.10309.153518',
      SeqNo: '10309',
      Teller: '5388',
      TnxCode: '34',
      TransactionDate: '17/11/2026',
      curCode: 'VND',
      tranDate: '17/11/2026'
    }

    expect(convertTransaction(raw, account)).toEqual({
      hold: false,
      date: new Date(2026, 10, 17, 15, 35, 18),
      movements: [
        { id: null, account: { id: '1012345678' }, invoice: null, sum: 1000000, fee: 0 },
        { id: null, account: { type: null, instrument: 'VND', company: null, syncIds: null }, invoice: null, sum: -1000000, fee: 0 }
      ],
      merchant: { title: 'NGUYEN VAN AN', city: null, country: null, mcc: null, location: null },
      comment: null
    })
  })
})
