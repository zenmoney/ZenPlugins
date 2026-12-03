import { Account, AccountType, Amount, Transaction } from '../../types/zenmoney'
import { ParsedStatement, ParsedStatementTransaction } from './models'

function accountId (accountNumber: string, instrument: string): string {
  return `${accountNumber}-${instrument}`
}

export function convertAccounts (statements: ParsedStatement[]): Account[] {
  const latestById = new Map<string, ParsedStatement>()
  for (const statement of statements) {
    const id = accountId(statement.account.accountNumber, statement.account.instrument)
    const current = latestById.get(id)
    // Balance describes the latest supplied statement snapshot
    if (current === undefined || statement.account.balanceDate > current.account.balanceDate) {
      latestById.set(id, statement)
    }
  }

  const accounts: Account[] = []
  for (const [id, statement] of latestById) {
    accounts.push({
      id,
      type: AccountType.checking,
      title: statement.account.productName ?? 'Yettel račun',
      instrument: statement.account.instrument,
      balance: statement.account.balance,
      syncIds: [statement.account.accountNumber]
    })
  }
  return accounts
}

function convertTransaction (raw: ParsedStatementTransaction, accountNumber: string, instrument: string): Transaction {
  const invoice: Amount | null = raw.originalAmount !== null && raw.originalInstrument !== null
    ? { sum: raw.originalAmount, instrument: raw.originalInstrument }
    : null
  return {
    hold: false,
    date: new Date(`${raw.date}T00:00:00`),
    movements: [
      {
        id: raw.id,
        account: { id: accountId(accountNumber, instrument) },
        invoice,
        sum: raw.amount,
        fee: 0
      }
    ],
    merchant: raw.description !== ''
      ? {
          fullTitle: raw.description,
          mcc: null,
          location: null
        }
      : null,
    comment: null
  }
}

export function convertTransactions (statements: ParsedStatement[]): Transaction[] {
  const byId = new Map<string, Transaction>()
  for (const statement of statements) {
    for (const raw of statement.transactions) {
      // Overlapping statements repeat the same bank reference: keep one
      if (!byId.has(raw.id)) {
        byId.set(raw.id, convertTransaction(raw, statement.account.accountNumber, statement.account.instrument))
      }
    }
  }
  return [...byId.values()]
}
