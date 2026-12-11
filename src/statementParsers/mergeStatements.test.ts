import { Account, AccountType, Transaction } from '../types/zenmoney'
import { mergeStatements } from './mergeStatements'

it('[model] preserves identical rows within a file and merges only the overlap between files', () => {
  // Two equal payments are real occurrences even when another export contains just one of them.
  const account: Account = {
    id: 'card', type: AccountType.ccard, instrument: 'KZT', title: 'Card', syncIds: ['card'], balance: 100
  }
  const payment: Transaction = {
    date: new Date('2026-05-02T00:00:00Z'),
    movements: [{ id: null, account: { id: 'card' }, sum: -10, invoice: null, fee: 0 }],
    merchant: null,
    comment: 'Payment',
    hold: false
  }
  const other = { ...payment, comment: 'Other payment' }
  const latest = { ...account, balance: 70 }
  const may = { date: new Date('2026-05-31'), accounts: [account], transactions: [payment, payment] }
  const june = { date: new Date('2026-06-30'), accounts: [latest], transactions: [payment, other] }
  expect(mergeStatements([may, june])).toEqual({ accounts: [latest], transactions: [payment, payment, other] })
  expect(mergeStatements([june, may])).toEqual({ accounts: [latest], transactions: [payment, other, payment] })
})
