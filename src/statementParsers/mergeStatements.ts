import type { Account, Transaction } from '../types/zenmoney'

interface Statement {
  date: Date
  accounts: Account[]
  transactions: Transaction[]
}

// For statements without bank movement IDs, preserve the largest number of identical
// operations in any one file. A second copy of a file adds no financial effects.
export function mergeStatements (statements: Statement[]): { accounts: Account[], transactions: Transaction[] } {
  const latest = new Map<string, { date: Date, account: Account }>()
  const transactions: Transaction[] = []
  const maximum = new Map<string, number>()
  for (const { date, accounts, transactions: rows } of statements) {
    for (const account of accounts) {
      const previous = latest.get(account.id)
      if (previous == null || date > previous.date) latest.set(account.id, { date, account })
    }
    const counts = new Map<string, number>()
    for (const row of rows) {
      const key = JSON.stringify(row)
      const count = (counts.get(key) ?? 0) + 1
      counts.set(key, count)
      if (count > (maximum.get(key) ?? 0)) {
        maximum.set(key, count)
        transactions.push(row)
      }
    }
  }
  return { accounts: Array.from(latest.values(), item => item.account), transactions }
}

// These exports list the latest row first, including within a single day.
export function mergeNewestFirstStatements (statements: Statement[]): { accounts: Account[], transactions: Transaction[] } {
  const result = mergeStatements(statements)
  result.transactions.reverse().sort((a, b) => b.date.getTime() - a.date.getTime())
  return result
}
