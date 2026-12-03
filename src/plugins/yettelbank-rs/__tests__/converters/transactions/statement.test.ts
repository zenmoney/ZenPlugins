import { convertTransactions } from '../../../converters'
import { ParsedStatement, ParsedStatementTransaction } from '../../../models'

function statement (transactions: ParsedStatementTransaction[], instrument = 'RSD'): ParsedStatement {
  return {
    account: {
      accountNumber: '115000000000000000',
      instrument,
      balance: 11072.98,
      available: 11072.98,
      balanceDate: '2026-10-31',
      productName: 'Multivalutni račun - rezidenti'
    },
    transactions
  }
}

describe('convertTransactions', () => {
  it('converts every operation kind of a statement', () => {
    const parsed = statement([
      { id: '35000000000001', date: '2026-10-07', amount: 500, originalAmount: null, originalInstrument: null, description: 'AdvantageYSCashBack' },
      { id: '94000000000001', date: '2026-10-23', amount: -1200, originalAmount: null, originalInstrument: null, description: 'GooglePay PRODAVNICA 1, BEOGRAD' },
      { id: '94000000000002', date: '2026-10-25', amount: -1221.02, originalAmount: -10, originalInstrument: 'EUR', description: 'SHOP ONLINE, Amsterdam' }
    ])

    expect(convertTransactions([parsed])).toEqual([
      {
        hold: false,
        date: new Date('2026-10-07T00:00:00'),
        movements: [{ id: '35000000000001', account: { id: '115000000000000000-RSD' }, invoice: null, sum: 500, fee: 0 }],
        merchant: { fullTitle: 'AdvantageYSCashBack', mcc: null, location: null },
        comment: null
      },
      {
        hold: false,
        date: new Date('2026-10-23T00:00:00'),
        movements: [{ id: '94000000000001', account: { id: '115000000000000000-RSD' }, invoice: null, sum: -1200, fee: 0 }],
        merchant: { fullTitle: 'GooglePay PRODAVNICA 1, BEOGRAD', mcc: null, location: null },
        comment: null
      },
      {
        hold: false,
        date: new Date('2026-10-25T00:00:00'),
        movements: [{ id: '94000000000002', account: { id: '115000000000000000-RSD' }, invoice: { sum: -10, instrument: 'EUR' }, sum: -1221.02, fee: 0 }],
        merchant: { fullTitle: 'SHOP ONLINE, Amsterdam', mcc: null, location: null },
        comment: null
      }
    ])
  })

  it('keeps one transaction per bank reference when overlapping statements repeat it', () => {
    const tx: ParsedStatementTransaction = { id: '94000000000001', date: '2026-10-23', amount: -1200, originalAmount: null, originalInstrument: null, description: 'GooglePay PRODAVNICA 1, BEOGRAD' }

    const result = convertTransactions([statement([tx]), statement([tx])])

    expect(result).toHaveLength(1)
    expect(result[0].movements[0].id).toBe('94000000000001')
  })

  it('keeps both legs when statements of different currencies share a bank reference', () => {
    const rsdLeg: ParsedStatementTransaction = { id: '70000000000001', date: '2026-10-10', amount: -11720, originalAmount: null, originalInstrument: null, description: 'Konverzija' }
    const eurLeg: ParsedStatementTransaction = { id: '70000000000001', date: '2026-10-10', amount: 100, originalAmount: null, originalInstrument: null, description: 'Konverzija' }

    const result = convertTransactions([statement([rsdLeg]), statement([eurLeg], 'EUR')])

    expect(result.map(t => t.movements[0].account)).toEqual([
      { id: '115000000000000000-RSD' },
      { id: '115000000000000000-EUR' }
    ])
  })

  it('omits the invoice when the original currency equals the account currency', () => {
    const tx: ParsedStatementTransaction = { id: '94000000000003', date: '2026-10-25', amount: -10, originalAmount: -10, originalInstrument: 'EUR', description: 'SHOP ONLINE, Amsterdam' }

    expect(convertTransactions([statement([tx], 'EUR')])[0].movements[0].invoice).toBeNull()
  })
})
