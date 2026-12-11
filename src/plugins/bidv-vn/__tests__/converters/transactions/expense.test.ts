import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete account history (mid 12) records, anonymized; see fixtures/provenance.md.
describe('expense', () => {
  const account: AccountOrCard = { id: '1234567890', type: AccountType.checking, title: '1234567890', instrument: 'VND', syncIds: ['1234567890'], balance: 22000000 }

  // `ND <holder name> Transfer` is the default note of the BIDV app; the recipient holder is a merchant.
  it('names the recipient of an interbank payment', () => {
    const rows = [{
      amount: '22000',
      balance: '53119710',
      ccy: 'VND',
      postingDate: '011226',
      postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjYwNDcwMA==',
      refNo: '083X0BI-8E12DvKHc',
      runbal: '53097710',
      txnDate: '01/12/2026',
      txnRemark: 'MB-TKThe PMC2602400000000001_MIN COFFEE_PHAM QUOC VIET, tai MoMo. ND TRAN BINH Transfer -CTLNHIDO000017648164837',
      txnTime: '06:44:47',
      txnType: '-'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 11, 1, 6, 44, 47),
      movements: [{ id: '083X0BI-8E12DvKHc', account: { id: '1234567890' }, invoice: null, sum: -22000, fee: 0 }],
      merchant: { title: 'MIN COFFEE_PHAM QUOC VIET', city: null, country: null, mcc: null, location: null },
      comment: null
    }])
  })

  it('names the QR merchant id and keeps the note of a Napas QR payment', () => {
    const rows = [{
      amount: '1260000',
      balance: '31000000',
      ccy: 'VND',
      postingDate: '051226',
      postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjYwNDcwMA==',
      refNo: '8681nvDo-8E7OhDoGE',
      runbal: '29740000',
      txnDate: '05/12/2026',
      txnRemark: 'SMB-TkThe :MBFTEC0000000000001, tai MSCBVNVX. Thanh toan DAAAJ1992-020097048812051107562026pyuw824528',
      txnTime: '11:07:56',
      txnType: '-'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 11, 5, 11, 7, 56),
      movements: [{ id: '8681nvDo-8E7OhDoGE', account: { id: '1234567890' }, invoice: null, sum: -1260000, fee: 0 }],
      merchant: { title: 'MBFTEC0000000000001', city: null, country: null, mcc: null, location: null },
      comment: 'Thanh toan DAAAJ1992'
    }])
  })

  // A Napas transfer with only the default note names nothing but the recipient account and bank code.
  it('names the recipient account of a Napas transfer with the default note', () => {
    const rows = [{
      amount: '1000000',
      balance: '35000000',
      ccy: 'VND',
      postingDate: '171126',
      postingOrder: 'IFX|22|MDAxNzU2NDMyODY3OTEzNjk1MDAwMA==',
      refNo: '8681QXtI-8DgIdUKG7',
      runbal: '34000000',
      txnDate: '17/11/2026',
      txnRemark: 'SMB-TkThe :1073000001, tai BFTVVNVX. TRAN BINH Transfer-020097048811171535182026d65k010711',
      txnTime: '15:35:18',
      txnType: '-'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 10, 17, 15, 35, 18),
      movements: [{ id: '8681QXtI-8DgIdUKG7', account: { id: '1234567890' }, invoice: null, sum: -1000000, fee: 0 }],
      merchant: { title: '1073000001', city: null, country: null, mcc: null, location: null },
      comment: null
    }])
  })

  // The recipient is another customer's BIDV account (the customer's spouse); the customer counts these transfers
  // as expenses. The customer's own text `wife` follows the default note `<holder name> Transfer`.
  it('names the recipient account of a transfer inside BIDV and keeps the customer note', () => {
    const rows = [{
      amount: '7500000',
      balance: '70128047',
      ccy: 'VND',
      postingDate: '161126',
      postingOrder: 'IFX|22|MDAyMzk4NzI3NDY3OTEzNjYwNjUwMA==',
      refNo: '0391lAV0-8DeoQVxoQ',
      runbal: '62628047',
      txnDate: '16/11/2026',
      txnRemark: '6201000001 TRAN BINH Transfer wife',
      txnTime: '16:07:22',
      txnType: '-'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 10, 16, 16, 7, 22),
      movements: [{ id: '0391lAV0-8DeoQVxoQ', account: { id: '1234567890' }, invoice: null, sum: -7500000, fee: 0 }],
      merchant: { title: '6201000001', city: null, country: null, mcc: null, location: null },
      comment: 'wife'
    }])
  })

  it('keeps a note that is not the default one of a transfer inside BIDV', () => {
    const rows = [{
      amount: '1700000',
      balance: '10040000',
      ccy: 'VND',
      postingDate: '131126',
      postingOrder: 'IFX|22|MDAyMzU5MzQ1MDY3OTEzNjY3MTYwMA==',
      refNo: '0391sarI-8DZmy1QjP',
      runbal: '8340000',
      txnDate: '13/11/2026',
      txnRemark: '8819000002 Binh transfers money quickly via Zalo',
      txnTime: '08:51:44',
      txnType: '-'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 10, 13, 8, 51, 44),
      movements: [{ id: '0391sarI-8DZmy1QjP', account: { id: '1234567890' }, invoice: null, sum: -1700000, fee: 0 }],
      merchant: { title: '8819000002', city: null, country: null, mcc: null, location: null },
      comment: 'Binh transfers money quickly via Zalo'
    }])
  })

  // The layout of bill payment remarks has no observed field boundaries for the payee, so the remark is kept whole.
  it('keeps the remark of a bill payment', () => {
    const rows = [{
      amount: '147000',
      balance: '751000',
      ccy: 'VND',
      postingDate: '161126',
      postingOrder: 'IFX|22|MDAyMzk4NzI3NDY3OTEzNjYwNjUwMA==',
      refNo: '0551CFKg-8DeWKtnQu',
      runbal: '604000',
      txnDate: '16/11/2026',
      txnRemark: 'REM Tfr Ac:1234567890 O@L_003030_212501_0_0_2992879937___.27240000001.VIETTEL TELECOM.TRAN BINH',
      txnTime: '11:31:09',
      txnType: '-'
    }]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([{
      hold: false,
      date: new Date(2026, 10, 16, 11, 31, 9),
      movements: [{ id: '0551CFKg-8DeWKtnQu', account: { id: '1234567890' }, invoice: null, sum: -147000, fee: 0 }],
      merchant: null,
      comment: 'REM Tfr Ac:1234567890 O@L_003030_212501_0_0_2992879937___.27240000001.VIETTEL TELECOM.TRAN BINH'
    }])
  })
})
