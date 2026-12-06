import * as fs from 'fs'
import * as path from 'path'
import { convertAccounts, convertTransactions } from '../../statementConverters'
import { parseStatement } from '../../statementParser'

// Source: sanitized Yettel Bank PDF statement for 01.11.2026 - 30.11.2026, see parser.test.ts.
const statements = parseStatement(fs.readFileSync(path.join(__dirname, 'yettel-statement.txt'), 'utf-8'))

describe('convertAccounts', () => {
  it('converts the multi-currency account, both savings accounts and the term deposit', () => {
    expect(convertAccounts(statements)).toEqual([
      {
        id: '115000000000000001-RSD',
        type: 'ccard',
        title: 'Multivalutni račun RSD',
        instrument: 'RSD',
        syncIds: ['115000000000000001-RSD'],
        balance: 7318.71
      },
      {
        id: '115000000000000001-EUR',
        type: 'ccard',
        title: 'Multivalutni račun EUR',
        instrument: 'EUR',
        syncIds: ['115000000000000001-EUR'],
        balance: 0
      },
      {
        id: '9110000000001-RSD',
        type: 'checking',
        title: 'Dinarska štednja po viđenju',
        instrument: 'RSD',
        syncIds: ['9110000000001-RSD'],
        savings: true,
        balance: 25076.95
      },
      {
        id: '9211000000002-RSD',
        type: 'deposit',
        title: 'Dinarska oročena štednja 6M',
        instrument: 'RSD',
        syncIds: ['9211000000002-RSD'],
        balance: 500000,
        startDate: new Date('2026-11-09T00:00:00'),
        startBalance: 500000,
        capitalization: false,
        percent: 4.5,
        endDateOffsetInterval: 'month',
        endDateOffset: 6,
        payoffInterval: null,
        payoffStep: 0
      },
      {
        id: '9130000000003-EUR',
        type: 'checking',
        title: 'Devizna štednja po viđenju',
        instrument: 'EUR',
        syncIds: ['9130000000003-EUR'],
        savings: true,
        balance: 2483.43
      }
    ])
  })
})

describe('convertTransactions', () => {
  const transactions = convertTransactions(statements)

  it('merges the sides of every own-account transfer found in the statement', () => {
    const transfers = transactions.filter(transaction => transaction.movements.length === 2 && transaction.movements.every(movement => 'id' in movement.account))
    expect(transfers.map(transfer => ({ date: transfer.date, movements: transfer.movements })).sort((a, b) => a.date.getTime() - b.date.getTime() + (a.date.getTime() === b.date.getTime() ? String(a.movements[0].id).localeCompare(String(b.movements[0].id)) : 0))).toEqual([
      {
        date: new Date('2026-11-03T00:00:00'),
        movements: [
          { id: '87121343310001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -20000, fee: 0 },
          { id: '87121343310008', account: { id: '9110000000001-RSD' }, invoice: null, sum: 20000, fee: 0 }
        ]
      },
      {
        date: new Date('2026-11-05T00:00:00'),
        movements: [
          { id: '87121437349002', account: { id: '9110000000001-RSD' }, invoice: null, sum: -10000, fee: 0 },
          { id: '87121437349007', account: { id: '115000000000000001-RSD' }, invoice: null, sum: 10000, fee: 0 }
        ]
      },
      {
        date: new Date('2026-11-05T00:00:00'),
        movements: [
          { id: '87121437400001', account: { id: '115000000000000001-EUR' }, invoice: null, sum: -2483, fee: 0 },
          { id: '87121437400009', account: { id: '9130000000003-EUR' }, invoice: null, sum: 2483, fee: 0 }
        ]
      },
      {
        date: new Date('2026-11-07T00:00:00'),
        movements: [
          { id: '87121519441001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -290000, fee: 0 },
          { id: '87121519441008', account: { id: '9110000000001-RSD' }, invoice: null, sum: 290000, fee: 0 }
        ]
      },
      {
        date: new Date('2026-11-09T00:00:00'),
        movements: [
          { id: '87121586719001', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -250000, fee: 0 },
          { id: '87121586719008', account: { id: '9110000000001-RSD' }, invoice: null, sum: 250000, fee: 0 }
        ]
      },
      {
        date: new Date('2026-11-09T00:00:00'),
        movements: [
          { id: '87121586828002', account: { id: '9110000000001-RSD' }, invoice: null, sum: -500000, fee: 0 },
          { id: '87121586828007', account: { id: '115000000000000001-RSD' }, invoice: null, sum: 500000, fee: 0 }
        ]
      },
      {
        date: new Date('2026-11-09T00:00:00'),
        movements: [
          { id: '87121586863011', account: { id: '115000000000000001-RSD' }, invoice: null, sum: -500000, fee: 0 },
          { id: '87121586863008', account: { id: '9211000000002-RSD' }, invoice: null, sum: 500000, fee: 0 }
        ]
      },
      {
        date: new Date('2026-11-18T00:00:00'),
        movements: [
          { id: '87121925808002', account: { id: '9110000000001-RSD' }, invoice: null, sum: -25000, fee: 0 },
          { id: '87121925808007', account: { id: '115000000000000001-RSD' }, invoice: null, sum: 25000, fee: 0 }
        ]
      }
    ])
  })

  it('reproduces every closing balance of the statement and leaves no technical group keys', () => {
    // 64 statement rows, 8 of them pairs merged into transfers
    expect(transactions).toHaveLength(56)
    const balances = new Map<string, number>()
    for (const transaction of transactions) {
      expect(transaction).not.toHaveProperty('groupKeys')
      expect(transaction.hold).toBe(false)
      for (const movement of transaction.movements) {
        if ('id' in movement.account) {
          const id = movement.account.id
          balances.set(id, Math.round(((balances.get(id) ?? 0) + (movement.sum ?? NaN)) * 100) / 100)
        }
      }
    }
    expect(Object.fromEntries(balances)).toEqual({
      '115000000000000001-RSD': 7318.71,
      '115000000000000001-EUR': 0,
      '9110000000001-RSD': 25076.95,
      '9211000000002-RSD': 500000,
      '9130000000003-EUR': 2483.43
    })
  })

  it('does not duplicate operations when the same statement is imported twice, in any order', () => {
    const reversed = [...statements].reverse()
    expect(convertTransactions([...statements, ...statements])).toEqual(transactions)
    expect(convertTransactions(reversed)).toEqual(transactions)
  })
})
