import { convertTransaction } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete transaction-history (mid 14) records of a Visa Debit card linked to the account, anonymized; see fixtures/provenance.md.
// The first remark date is the purchase day: the customer confirmed 22/11/2026 for the OPENCODE purchase posted on 24/11/2026.
describe('card purchase', () => {
  it('converts a purchase in the account currency', () => {
    const account: AccountOrCard = { id: '1012345678', type: AccountType.ccard, title: '1012345678', instrument: 'VND', syncIds: ['1012345678', '452404******1234'], balance: 215408 }
    const raw = {
      Amount: '278,236',
      CD: '-',
      Description: 'UHHT..467413..20261122.      .452404...1234.20261123.DG:OPENCODE                 OPENC.278,236.00VND',
      DorCCode: 'D',
      EffDate: '2026-11-24',
      PCTime: '25540',
      PostingDate: '2026-11-24',
      PostingTime: '25540',
      Reference: '5254 - 39019',
      Remark: 'UHHT..467413..20261122.      .452404...1234.20261123.DG:OPENCODE                 OPENC.278,236.00VND',
      SeqNo: '39019',
      Teller: '5254',
      TnxCode: '74',
      TransactionDate: '24/11/2026',
      curCode: 'VND',
      tranDate: '24/11/2026'
    }

    expect(convertTransaction(raw, account)).toEqual({
      hold: false,
      date: new Date(2026, 10, 22),
      movements: [{ id: null, account: { id: '1012345678' }, invoice: null, sum: -278236, fee: 0 }],
      merchant: { title: 'OPENCODE', city: null, country: null, mcc: null, location: null },
      comment: null
    })
  })

  it('keeps the original amount of a foreign-currency purchase', () => {
    const account: AccountOrCard = { id: '1012345678', type: AccountType.ccard, title: '1012345678', instrument: 'VND', syncIds: ['1012345678', '452404******1234'], balance: 215408 }
    const raw = {
      Amount: '2,807,943',
      CD: '-',
      Description: 'UHHT..174277..20261117.      .452404...1234.20261118.DG:ANTHROPIC* CLAUDE SUB    ANTHR.106.16USD',
      DorCCode: 'D',
      EffDate: '2026-11-19',
      PCTime: '30306',
      PostingDate: '2026-11-19',
      PostingTime: '30306',
      Reference: '5254 - 24461',
      Remark: 'UHHT..174277..20261117.      .452404...1234.20261118.DG:ANTHROPIC* CLAUDE SUB    ANTHR.106.16USD',
      SeqNo: '24461',
      Teller: '5254',
      TnxCode: '74',
      TransactionDate: '19/11/2026',
      curCode: 'VND',
      tranDate: '19/11/2026'
    }

    expect(convertTransaction(raw, account)).toEqual({
      hold: false,
      date: new Date(2026, 10, 17),
      movements: [{ id: null, account: { id: '1012345678' }, invoice: { sum: -106.16, instrument: 'USD' }, sum: -2807943, fee: 0 }],
      merchant: { title: 'ANTHROPIC* CLAUDE SUB', city: null, country: null, mcc: null, location: null },
      comment: null
    })
  })

  it('keeps a merchant name containing dots within its fixed-width field', () => {
    const account: AccountOrCard = { id: '1012345678', type: AccountType.ccard, title: '1012345678', instrument: 'VND', syncIds: ['1012345678', '452404******1234'], balance: 215408 }
    const raw = {
      Amount: '476,379',
      CD: '-',
      Description: 'UHHT..046016..20261121.      .452404...1234.20261122.DG:STRIPE-Z.AI              SINGA.18.00USD',
      DorCCode: 'D',
      EffDate: '2026-11-23',
      PCTime: '25352',
      PostingDate: '2026-11-23',
      PostingTime: '25352',
      Reference: '5254 - 61995',
      Remark: 'UHHT..046016..20261121.      .452404...1234.20261122.DG:STRIPE-Z.AI              SINGA.18.00USD',
      SeqNo: '61995',
      Teller: '5254',
      TnxCode: '74',
      TransactionDate: '23/11/2026',
      curCode: 'VND',
      tranDate: '23/11/2026'
    }

    expect(convertTransaction(raw, account)).toEqual({
      hold: false,
      date: new Date(2026, 10, 21),
      movements: [{ id: null, account: { id: '1012345678' }, invoice: { sum: -18, instrument: 'USD' }, sum: -476379, fee: 0 }],
      merchant: { title: 'STRIPE-Z.AI', city: null, country: null, mcc: null, location: null },
      comment: null
    })
  })
})
