import { Account, AccountType, ExtendedTransaction, Movement, Transaction } from '../../types/zenmoney'
import { adjustTransactions } from '../../common/transactionGroupHandler'
import { ParsedStatement, StatementRow } from './models'

interface MergedProduct {
  id: string
  statement: ParsedStatement
  rows: StatementRow[]
}

export function getStatementAccountId (statement: ParsedStatement): string {
  // The multi-currency account prints the same number for every currency section.
  return `${statement.accountNumber}-${statement.currency}`
}

function rowKey (row: StatementRow): string {
  return JSON.stringify([row.ref, row.valueDate, row.outcome, row.income])
}

function mergeRows (statements: ParsedStatement[]): StatementRow[] {
  const merged: StatementRow[] = []
  const maxOccurrences = new Map<string, number>()
  for (const statement of statements) {
    const occurrences = new Map<string, number>()
    for (const row of statement.rows) {
      const key = rowKey(row)
      const count = (occurrences.get(key) ?? 0) + 1
      occurrences.set(key, count)
      // Overlapping statements repeat the same rows; identical rows inside one statement stay distinct.
      if (count > (maxOccurrences.get(key) ?? 0)) {
        maxOccurrences.set(key, count)
        merged.push(row)
      }
    }
  }
  return merged
}

function mergeStatements (statements: readonly ParsedStatement[]): MergedProduct[] {
  const byId = new Map<string, ParsedStatement[]>()
  for (const statement of statements) {
    const id = getStatementAccountId(statement)
    byId.set(id, [...(byId.get(id) ?? []), statement])
  }
  return [...byId.entries()].map(([id, group]) => {
    // Account data and balance come from the latest statement, independent of file selection order.
    const latest = group.reduce((a, b) => b.periodEnd > a.periodEnd ? b : a)
    for (const other of group) {
      if (other.periodEnd === latest.periodEnd) {
        assert(other.kind === latest.kind && other.closingBalance === latest.closingBalance, 'Conflicting statement snapshots for the same account and date', id)
      }
    }
    return { id, statement: latest, rows: mergeRows(group) }
  })
}

function convertAccount ({ id, statement, rows }: MergedProduct): Account {
  const base = {
    id,
    instrument: statement.currency,
    syncIds: [id],
    balance: statement.closingBalance
  }
  switch (statement.kind) {
    case 'current':
      return {
        ...base,
        type: AccountType.ccard,
        title: `Multivalutni račun ${statement.currency}`
      }
    case 'savings':
      return {
        ...base,
        type: AccountType.checking,
        title: statement.productTitle,
        savings: true
      }
    case 'termDeposit': {
      const terms = statement.termDeposit
      assert(terms !== null, 'Term deposit statement without terms', id)
      const opening = rows.find(row => /^Otvaranje oro[cč]ene/i.test(row.description))
      return {
        ...base,
        type: AccountType.deposit,
        // The product label is cut at the page edge (`... 6M re`), so keep it up to the term.
        title: /^(.*?\d+M)\b/.exec(statement.productTitle)?.[1] ?? statement.productTitle,
        startDate: new Date(`${terms.openDate}T00:00:00`),
        // Only the statement of the opening month shows the deposited amount.
        startBalance: opening?.income ?? statement.closingBalance,
        capitalization: false,
        percent: terms.interestRate,
        endDateOffsetInterval: 'month',
        endDateOffset: terms.termMonths,
        payoffInterval: null,
        payoffStep: 0
      }
    }
  }
}

export function convertAccounts (statements: readonly ParsedStatement[]): Account[] {
  return mergeStatements(statements).map(convertAccount)
}

function cleanText (text: string): string {
  return text.replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

function toDate (date: string): Date {
  return new Date(`${date}T00:00:00`)
}

function getSum (row: StatementRow): number {
  assert((row.outcome === 0) !== (row.income === 0), 'Row without a single non-zero amount', row.ref)
  return row.income !== 0 ? row.income : -row.outcome
}

export function convertRow (row: StatementRow, accountId: string, currency: string, movementId: string): ExtendedTransaction {
  const sum = getSum(row)
  const main: Movement = { id: movementId, account: { id: accountId }, invoice: null, sum, fee: 0 }
  const transaction: ExtendedTransaction = {
    hold: false,
    // Value date is the purchase day; booking date can be a couple of days later for card payments.
    date: toDate(row.valueDate),
    movements: [main],
    merchant: null,
    comment: null
  }
  const description = cleanText(row.description)

  const googlePay = /^GooglePay (.+), ([^,]+)$/.exec(description)
  if (googlePay !== null) {
    return { ...transaction, merchant: { country: null, city: googlePay[2], title: googlePay[1], mcc: null, location: null } }
  }
  const qr = /^QR placanja - (.+)$/.exec(description)
  if (qr !== null) {
    return { ...transaction, merchant: { fullTitle: qr[1], mcc: null, location: null } }
  }
  if ((sum > 0 && /^Uplata gotovine\b/i.test(description)) || (sum < 0 && /^Isplata gotovine\b/i.test(description))) {
    return {
      ...transaction,
      movements: [main, {
        id: null,
        account: { type: AccountType.cash, instrument: currency, company: null, syncIds: null },
        invoice: null,
        sum: -sum,
        fee: 0
      }]
    }
  }
  if (/^(Interni transfer|Prenos na racun|Otvaranje oro[cč]ene)/i.test(description)) {
    // Both sides of an own-account transfer share the first 11 digits of the bank reference.
    return { ...transaction, groupKeys: [row.ref.slice(0, 11)] }
  }
  return { ...transaction, comment: description.length > 0 ? description : null }
}

// Same-day operations are ordered by movement id, so the result does not depend on the file order.
function compareTransactions (a: Transaction, b: Transaction): number {
  const byDate = b.date.getTime() - a.date.getTime()
  return byDate !== 0 ? byDate : String(a.movements[0].id).localeCompare(String(b.movements[0].id))
}

export function convertTransactions (statements: readonly ParsedStatement[]): Transaction[] {
  const transactions: ExtendedTransaction[] = []
  for (const { id, statement, rows } of mergeStatements(statements)) {
    const seen = new Map<string, number>()
    for (const row of rows) {
      const count = (seen.get(row.ref) ?? 0) + 1
      seen.set(row.ref, count)
      transactions.push(convertRow(row, id, statement.currency, count === 1 ? row.ref : `${row.ref}:${count}`))
    }
  }
  const grouped = adjustTransactions({ transactions })
  return grouped.sort(compareTransactions)
}
