import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete account history (mid 12) records, anonymized; see fixtures/provenance.md.
describe('income', () => {
  const account: AccountOrCard = { id: '1234567890', type: AccountType.checking, title: '1234567890', instrument: 'VND', syncIds: ['1234567890'], balance: 22000000 }

  // The incoming remark names the sender account and bank but not the sender, so the transfer stays an income.
  // The note is padded with spaces to 190 characters before the reference.
  it('keeps the note of an incoming interbank transfer', () => {
    const rows = [{
      amount: '5969710',
      balance: '72650000',
      ccy: 'VND',
      postingDate: '011226',
      postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjYwNDcwMA==',
      refNo: '0831xokG-8E10hZiH0',
      runbal: '78619710',
      txnDate: '01/12/2026',
      txnRemark: 'TKThe :101234567, tai Vietcombank. VCBR .PAYSENDA29042604001.TRAN BINH chuyen tien toi TRAN BINH.' + ' '.repeat(93) + '-CTLNHIDI000017647999411-1/1-CRE-002',
      txnTime: '06:21:33',
      txnType: '+'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 11, 1, 6, 21, 33),
      movements: [{ id: '0831xokG-8E10hZiH0', account: { id: '1234567890' }, invoice: null, sum: 5969710, fee: 0 }],
      merchant: null,
      comment: 'VCBR .PAYSENDA29042604001.TRAN BINH chuyen tien toi TRAN BINH.'
    }])
  })

  // Incoming rows inside BIDV start with the receiving (own) account; the sender name and note follow without a boundary.
  it('keeps the sender text of a transfer inside BIDV', () => {
    const rows = [{
      amount: '300000',
      balance: '31087762',
      ccy: 'VND',
      postingDate: '031226',
      postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjYwNDcwMA==',
      refNo: '03918fsE-8E4YexNCW',
      runbal: '31387762',
      txnDate: '03/12/2026',
      txnRemark: '1234567890 LE THI HOA Chuyen tien',
      txnTime: '14:20:03',
      txnType: '+'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 11, 3, 14, 20, 3),
      movements: [{ id: '03918fsE-8E4YexNCW', account: { id: '1234567890' }, invoice: null, sum: 300000, fee: 0 }],
      merchant: null,
      comment: 'LE THI HOA Chuyen tien'
    }])
  })

  it('keeps the remark of an interest payment', () => {
    const rows = [{
      amount: '2150',
      balance: '26450000',
      ccy: 'VND',
      postingDate: '271126',
      postingOrder: 'IFX|22|MDAyMzk4NzI3NDY3OTEzNjYwNjUwMA==',
      refNo: '00014Y6s-8DubxIM7U',
      runbal: '26452150',
      txnDate: '27/11/2026',
      txnRemark: 'Thanh toan lai thang 11/2026',
      txnTime: '01:23:40',
      txnType: '+'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 10, 27, 1, 23, 40),
      movements: [{ id: '00014Y6s-8DubxIM7U', account: { id: '1234567890' }, invoice: null, sum: 2150, fee: 0 }],
      merchant: null,
      comment: 'Thanh toan lai thang 11/2026'
    }])
  })
})
