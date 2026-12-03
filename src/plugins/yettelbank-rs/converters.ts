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
    if (current === undefined || statement.account.balanceDate > current.account.balanceDate) {
      latestById.set(id, statement)
    }
  }

  const accounts: Account[] = []
  for (const [id, { account }] of latestById) {
    accounts.push({
      id,
      type: AccountType.checking,
      title: account.productName ?? 'Yettel račun',
      instrument: account.instrument,
      balance: account.balance,
      ...account.available !== account.balance ? { available: account.available } : {},
      syncIds: [account.accountNumber]
    })
  }
  return accounts
}

function convertTransaction (raw: ParsedStatementTransaction, accountNumber: string, instrument: string): Transaction {
  const invoice: Amount | null = raw.originalAmount !== null && raw.originalInstrument !== null && raw.originalInstrument !== instrument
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
  const byKey = new Map<string, Transaction>()
  for (const { account, transactions } of statements) {
    const id = accountId(account.accountNumber, account.instrument)
    for (const raw of transactions) {
      const key = `${id}/${raw.id}`
      if (!byKey.has(key)) {
        byKey.set(key, convertTransaction(raw, account.accountNumber, account.instrument))
      }
    }
  }
  return [...byKey.values()]
}
