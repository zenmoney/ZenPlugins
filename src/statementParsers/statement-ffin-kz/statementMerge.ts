import { groupBy, isEqual, partition, toPairs } from 'lodash'
import { Account } from '../../types/zenmoney'
import type { StatementData } from '..'
import { ParsedStatement, StatementEntry } from './models'
import { convertPdfStatementTransaction } from './converters/transactions'
import { getOwnAccountTransferRate, mergeOwnAccountTransfers, mergeCounterparts, mergeSinglesIntoSelfTransfers, dropPlaceholderTransfers } from './transferCleanup'

export function convertStatements (statements: ParsedStatement[]): StatementData {
  const accounts = mergeStatementAccounts(statements)
  const entries = mergeStatementTransactions(statements.map(({ account, transactions }) => transactions.flatMap(source => {
    const converted = convertPdfStatementTransaction(source, account, accounts)
    return converted === null
      ? []
      : [{
          rowFingerprint: source.originString,
          ownTransferRate: getOwnAccountTransferRate(source.description),
          transaction: converted.transaction
        }]
  })))
  const [ownTransfers, otherEntries] = partition(entries, entry => entry.ownTransferRate !== undefined)
  const otherTransactions = otherEntries.map(({ transaction }) => transaction)
  const groupedTransactions = toPairs(groupBy(otherTransactions, 'date'))
    .sort((a, b) => a[0] > b[0] ? -1 : 1)
  const sortedTransactions = []
  for (const pair of groupedTransactions) {
    sortedTransactions.push(...pair[1].reverse())
  }

  const mergedTransfers = mergeCounterparts(sortedTransactions)
  const mergedWithSingles = mergeSinglesIntoSelfTransfers(mergedTransfers)
  const withoutPlaceholders = dropPlaceholderTransfers(mergedWithSingles)
  const transactions = [...withoutPlaceholders, ...mergeOwnAccountTransfers(ownTransfers, accounts)]
    .sort((left, right) => right.date.getTime() - left.date.getTime())

  return { accounts, transactions }
}

export function mergeStatementAccounts (statements: readonly ParsedStatement[]): Account[] {
  const byId = new Map<string, ParsedStatement>()
  for (const statement of statements) {
    const previous = byId.get(statement.account.id)
    const currentDate = statement.balanceDate ?? ''
    const previousDate = previous?.balanceDate ?? ''
    if (previous === undefined || currentDate > previousDate) {
      byId.set(statement.account.id, statement)
    } else if (currentDate === previousDate) {
      assert(isEqual(statement.account, previous.account), 'Conflicting account snapshots for the same statement date')
    }
  }
  return [...byId.values()].map(({ account }) => account)
}

export function mergeStatementTransactions (statements: ReadonlyArray<readonly StatementEntry[]>): StatementEntry[] {
  const merged: StatementEntry[] = []
  const maximumOccurrences = new Map<string, number>()
  for (const statement of statements) {
    const occurrences = new Map<string, number>()
    for (const entry of statement) {
      const sourceAccount = entry.transaction.movements[0].account
      const key = JSON.stringify([sourceAccount, entry.rowFingerprint, entry.transaction.hold])
      const count = (occurrences.get(key) ?? 0) + 1
      occurrences.set(key, count)
      if (count > (maximumOccurrences.get(key) ?? 0)) {
        maximumOccurrences.set(key, count)
        merged.push(entry)
      }
    }
  }

  const byMovement = new Map<string, { id: string, positions: number[] }>()
  for (const [index, entry] of merged.entries()) {
    const { id, account } = entry.transaction.movements[0]
    if (id === null) continue
    const key = JSON.stringify([id, account, entry.transaction.hold])
    const group = byMovement.get(key) ?? { id, positions: [] }
    group.positions.push(index)
    byMovement.set(key, group)
  }

  for (const { id, positions } of byMovement.values()) {
    if (positions.length < 2) continue
    // Keep the original ID for one occurrence and distinguish repeated bank rows independently of file order.
    positions.sort((left, right) => {
      const leftSource = merged[left].rowFingerprint
      const rightSource = merged[right].rowFingerprint
      if (leftSource === rightSource) return 0
      return leftSource < rightSource ? -1 : 1
    })
    for (const [index, position] of positions.slice(1).entries()) {
      const entry = merged[position]
      const [movement, counterpart] = entry.transaction.movements
      const first = { ...movement, id: `${id}:${index + 2}` }
      merged[position] = { ...entry, transaction: { ...entry.transaction, movements: counterpart === undefined ? [first] : [first, counterpart] } }
    }
  }
  return merged
}
