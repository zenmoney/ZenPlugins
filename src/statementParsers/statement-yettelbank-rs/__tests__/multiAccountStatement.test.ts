import * as fs from 'fs'
import * as path from 'path'
import { AccountType, Transaction } from '../../../types/zenmoney'
import { convertAccounts, convertTransactions } from '../converters'
import { parseStatement } from '../parser'

// Source: real Yettel Bank RS izvod for 01.11.2026 - 30.11.2026 listing every account of the client
// (multi-currency account in RSD and EUR, two savings accounts and a term deposit), extracted with parsePdf.
// Names, account numbers and references are replaced; amounts, balances and line structure are kept.
const statements = parseStatement(fs.readFileSync(path.join(__dirname, 'parser', 'multiAccountStatement.txt'), 'utf-8'))

function byDateAndId (a: Transaction, b: Transaction): number {
  const byDate = a.date.getTime() - b.date.getTime()
  return byDate !== 0 ? byDate : String(a.movements[0].id).localeCompare(String(b.movements[0].id))
}

describe('multi-account statement', () => {
  it('parses every account section with its own row numbering', () => {
    expect(statements.map(({ account, transactions }) => ({
      id: `${account.accountNumber}-${account.instrument}`,
      kind: account.kind,
      balance: account.balance,
      rows: transactions.length
    }))).toEqual([
      { id: '115000000000000001-RSD', kind: 'current', balance: 7318.71, rows: 51 },
      { id: '115000000000000001-EUR', kind: 'current', balance: 0, rows: 2 },
      { id: '9110000000001-RSD', kind: 'savings', balance: 25076.95, rows: 7 },
      { id: '9211000000002-RSD', kind: 'termDeposit', balance: 500000, rows: 1 },
      { id: '9130000000003-EUR', kind: 'savings', balance: 2483.43, rows: 3 }
    ])
  })

  it('converts savings accounts and the term deposit', () => {
    expect(convertAccounts(statements)).toEqual([
      {
        id: '115000000000000001-RSD',
        type: AccountType.checking,
        title: 'Multivalutni račun - rezidenti',
        instrument: 'RSD',
        balance: 7318.71,
        syncIds: ['115000000000000001']
      },
      {
        id: '115000000000000001-EUR',
        type: AccountType.checking,
        title: 'Multivalutni račun - rezidenti',
        instrument: 'EUR',
        balance: 0,
        syncIds: ['115000000000000001']
      },
      {
        id: '9110000000001-RSD',
        type: AccountType.checking,
        title: 'Dinarska štednja po viđenju',
        instrument: 'RSD',
        balance: 25076.95,
        syncIds: ['9110000000001'],
        savings: true
      },
      {
        id: '9211000000002-RSD',
        type: AccountType.deposit,
        title: 'Dinarska oročena štednja 6M',
        instrument: 'RSD',
        balance: 500000,
        syncIds: ['9211000000002'],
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
        type: AccountType.checking,
        title: 'Devizna štednja po viđenju',
        instrument: 'EUR',
        balance: 2483.43,
        syncIds: ['9130000000003'],
        savings: true
      }
    ])
  })

  const transactions = convertTransactions(statements)

  it('merges both legs of every transfer between the client\'s accounts', () => {
    const transfers = transactions
      .filter(transaction => transaction.movements.length === 2 && transaction.movements.every(movement => 'id' in movement.account))
      .sort(byDateAndId)
    expect(transfers.map(({ date, movements, merchant, comment }) => ({ date, movements, merchant, comment }))).toEqual([
      ['2026-11-03', ['87121343310001', '115000000000000001-RSD', -20000], ['87121343310008', '9110000000001-RSD', 20000]],
      ['2026-11-05', ['87121437349002', '9110000000001-RSD', -10000], ['87121437349007', '115000000000000001-RSD', 10000]],
      ['2026-11-05', ['87121437400001', '115000000000000001-EUR', -2483], ['87121437400009', '9130000000003-EUR', 2483]],
      ['2026-11-07', ['87121519441001', '115000000000000001-RSD', -290000], ['87121519441008', '9110000000001-RSD', 290000]],
      ['2026-11-09', ['87121586719001', '115000000000000001-RSD', -250000], ['87121586719008', '9110000000001-RSD', 250000]],
      ['2026-11-09', ['87121586828002', '9110000000001-RSD', -500000], ['87121586828007', '115000000000000001-RSD', 500000]],
      ['2026-11-09', ['87121586863011', '115000000000000001-RSD', -500000], ['87121586863008', '9211000000002-RSD', 500000]],
      ['2026-11-18', ['87121925808002', '9110000000001-RSD', -25000], ['87121925808007', '115000000000000001-RSD', 25000]]
    ].map(([date, ...legs]) => ({
      date: new Date(`${date as string}T00:00:00`),
      movements: expect.arrayContaining((legs as Array<[string, string, number]>).map(([id, account, sum]) => (
        { id, account: { id: account }, invoice: null, sum, fee: 0 }
      ))),
      merchant: null,
      comment: null
    })))
  })

  it('moves ATM cash deposits from the cash account', () => {
    expect(transactions.filter(transaction => transaction.movements.some(movement => 'type' in movement.account))).toEqual([
      expect.objectContaining({
        movements: [
          expect.objectContaining({ account: { id: '115000000000000001-RSD' }, sum: 329500 }),
          { id: null, account: { type: AccountType.cash, instrument: 'RSD', company: null, syncIds: null }, invoice: null, sum: -329500, fee: 0 }
        ],
        merchant: null
      }),
      expect.objectContaining({
        movements: [
          expect.objectContaining({ account: { id: '115000000000000001-RSD' } }),
          expect.objectContaining({ account: { type: AccountType.cash, instrument: 'RSD', company: null, syncIds: null } })
        ],
        merchant: null
      })
    ])
  })

  it('reproduces every closing balance and leaves no technical group keys', () => {
    // 64 statement rows, 8 of them pairs merged into transfers
    expect(transactions).toHaveLength(56)
    const balances = new Map<string, number>()
    for (const transaction of transactions) {
      expect(transaction).not.toHaveProperty('groupKeys')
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

  it('does not duplicate operations when the same statement is selected twice', () => {
    expect(convertTransactions([...statements, ...statements])).toEqual(transactions)
  })
})
