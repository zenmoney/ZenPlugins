import { isEqual } from 'lodash'
import { Account, AccountType, Transaction } from '../../types/zenmoney'
import { ParsedStatement, StatementOperation } from './models'

export function getAccountId ({ walletNumber, currency }: ParsedStatement): string {
  return `${walletNumber}:${currency}`
}

export function convertAccounts (statements: ParsedStatement[]): Account[] {
  const snapshots = new Map<string, ParsedStatement>()
  const newestFirst = [...statements].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))
  for (const statement of newestFirst) {
    const id = getAccountId(statement)
    const snapshot = snapshots.get(id)
    if (snapshot === undefined) {
      snapshots.set(id, statement)
    } else if (snapshot.periodEnd === statement.periodEnd) {
      assert(snapshot.closingBalance === statement.closingBalance, 'Conflicting closing balances for the same wallet and period end')
    }
  }
  return Array.from(snapshots, ([id, { walletNumber, currency, closingBalance }]) => ({
    id,
    type: AccountType.checking,
    title: 'Кошелёк Оплати',
    instrument: currency,
    syncIds: [walletNumber],
    balance: closingBalance / 100
  }))
}

function convertOperation (accountId: string, operation: StatementOperation): Transaction {
  const purchasePrefix = 'Оплата товаров/услуг'
  const merchantTitle = operation.type === purchasePrefix && operation.details.startsWith(purchasePrefix + ' ')
    ? operation.details.slice(purchasePrefix.length + 1)
    : null
  const details = operation.details === '' ? operation.type : operation.details
  return {
    hold: false,
    date: operation.date,
    movements: [{
      id: `${accountId}:${operation.id}`,
      account: { id: accountId },
      invoice: null,
      sum: operation.amount / 100,
      fee: 0
    }],
    merchant: merchantTitle === null
      ? null
      : { title: merchantTitle, city: null, country: null, mcc: null, location: null },
    comment: merchantTitle === null ? details : null
  }
}

export function convertTransactions (statements: ParsedStatement[], accounts: Account[]): Transaction[] {
  const accountIds = new Set(accounts.map(account => account.id))
  const transactions: Transaction[] = []
  const seenOperations = new Map<string, StatementOperation>()
  for (const statement of statements) {
    const accountId = getAccountId(statement)
    if (!accountIds.has(accountId)) {
      continue
    }
    for (const operation of statement.operations) {
      const id = `${accountId}:${operation.id}`
      const previous = seenOperations.get(id)
      if (previous !== undefined) {
        assert(isEqual(previous, operation), 'Conflicting records for the same wallet operation')
        continue
      }
      seenOperations.set(id, operation)
      transactions.push(convertOperation(accountId, operation))
    }
  }
  return transactions.sort((a, b) => b.date.getTime() - a.date.getTime())
}
