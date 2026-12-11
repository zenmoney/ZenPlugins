import { convertTransactions } from '../../../converters'
import { AccountOrCard, AccountType } from '../../../../../types/zenmoney'

// Complete account history (mid 12) records, anonymized; see fixtures/provenance.md.
// The card history (mid 312) showed each purchase once with `amountVnd` equal to the sum of the two rows
// (791190 = 776667 + 14523), and the customer chose to import the conversion fee together with the purchase.
describe('card purchase', () => {
  it('imports a purchase and its conversion fee as one expense at the purchase moment', () => {
    const account: AccountOrCard = { id: '1234567890', type: AccountType.checking, title: '1234567890', instrument: 'VND', syncIds: ['1234567890'], balance: 22000000 }
    const rows = [
      {
        amount: '14523',
        balance: '10014523',
        ccy: 'VND',
        postingDate: '111126',
        postingOrder: 'IFX|22|MDAyMzU5MzQ1MDY3OTEzNjY3MTYwMA==',
        refNo: '0601PzwA-8DX6FcVq8',
        runbal: '10000000',
        txnDate: '11/11/2026',
        txnRemark: 'Retail-517453******1234-631307137668-964833-2026-11-10 08:39:28-Google Telegram',
        txnTime: '14:26:09',
        txnType: '-'
      },
      {
        amount: '776667',
        balance: '10791190',
        ccy: 'VND',
        postingDate: '111126',
        postingOrder: 'IFX|22|MDAyMzU5MzQ1MDY3OTEzNjY3MTYwMA==',
        refNo: '0601PzwA-8DX6FcVq8',
        runbal: '10014523',
        txnDate: '11/11/2026',
        txnRemark: 'Retail-517453******1234-631307137668-964833-2026-11-10 08:39:28-Google Telegram',
        txnTime: '14:26:09',
        txnType: '-'
      },
      {
        amount: '9900',
        balance: '10801090',
        ccy: 'VND',
        postingDate: '111126',
        postingOrder: 'IFX|22|MDAyMzU5MzQ1MDY3OTEzNjY3MTYwMA==',
        refNo: '0601PzwA-8DX6DP705',
        runbal: '10791190',
        txnDate: '11/11/2026',
        txnRemark: 'Retail-517453******1234-631214093110-964832-2026-11-09 15:06:49-Google YouTube',
        txnTime: '14:25:37',
        txnType: '-'
      },
      {
        amount: '87778',
        balance: '10888868',
        ccy: 'VND',
        postingDate: '111126',
        postingOrder: 'IFX|22|MDAyMzU5MzQ1MDY3OTEzNjY3MTYwMA==',
        refNo: '0601PzwA-8DX6DP705',
        runbal: '10801090',
        txnDate: '11/11/2026',
        txnRemark: 'Retail-517453******1234-631214093110-964832-2026-11-09 15:06:49-Google YouTube',
        txnTime: '14:25:37',
        txnType: '-'
      }
    ]

    expect(convertTransactions(rows, account, 'TRAN BINH')).toEqual([
      {
        hold: false,
        date: new Date(2026, 10, 10, 8, 39, 28),
        movements: [{ id: '0601PzwA-8DX6FcVq8', account: { id: '1234567890' }, invoice: null, sum: -791190, fee: 0 }],
        merchant: { title: 'Google Telegram', city: null, country: null, mcc: null, location: null },
        comment: null
      },
      {
        hold: false,
        date: new Date(2026, 10, 9, 15, 6, 49),
        movements: [{ id: '0601PzwA-8DX6DP705', account: { id: '1234567890' }, invoice: null, sum: -97678, fee: 0 }],
        merchant: { title: 'Google YouTube', city: null, country: null, mcc: null, location: null },
        comment: null
      }
    ])
  })
})
