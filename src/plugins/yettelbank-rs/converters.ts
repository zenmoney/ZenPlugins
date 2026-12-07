import { Account, AccountType, Amount, ExtendedTransaction, Movement, Transaction } from '../../types/zenmoney'
import { adjustTransactions } from '../../common/transactionGroupHandler'
import { ParsedStatement, ParsedStatementAccount, ParsedStatementTransaction } from './models'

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

  return [...latestById].map(([id, statement]) => convertAccount(id, statement))
}

function convertAccount (id: string, { account, transactions }: ParsedStatement): Account {
  const base = {
    id,
    title: account.productName ?? 'Yettel račun',
    instrument: account.instrument,
    balance: account.balance,
    syncIds: [account.accountNumber]
  }
  switch (account.kind) {
    case 'current':
      return {
        ...base,
        type: AccountType.checking,
        ...account.available !== account.balance ? { available: account.available } : {}
      }
    case 'savings':
      return { ...base, type: AccountType.checking, savings: true }
    case 'termDeposit': {
      const terms = account.termDeposit
      if (terms === null) {
        throw new Error(`term deposit ${id} without terms`)
      }
      const opening = transactions.find(tx => OPENING_DEPOSIT.test(tx.description))
      return {
        ...base,
        type: AccountType.deposit,
        // The product label is cut at the page edge (`... 6M re`), so keep it up to the term.
        title: /^(.*?\d+M)\b/.exec(base.title)?.[1] ?? base.title,
        startDate: new Date(`${terms.openDate}T00:00:00`),
        // Only the statement of the opening month shows the deposited amount.
        startBalance: opening?.amount ?? account.balance,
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

const OPENING_DEPOSIT = /^Otvaranje oro[cč]ene/i
const BANK_OPERATION = /^(?:Kamata|Porez|Mesečna naknada|Naknada)\b/i
const OWN_TRANSFER = /^(?:Interni transfer|Prenos na racun|Otvaranje oro[cč]ene)/i

function cleanDescription (text: string): string {
  return text.replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

function nameTokens (name: string): string[] {
  return name.toUpperCase().split(/\s+/).filter(token => token !== '')
}

export function isOwnNameCounterparty (description: string, holderName: string | null): boolean {
  if (holderName === null) {
    return false
  }
  const holder = nameTokens(holderName)
  if (holder.length < 2) {
    return false
  }
  const counterparty = nameTokens(description.split(',')[0])
  if (counterparty.length < 2 || !counterparty.every(token => holder.includes(token))) {
    return false
  }
  const first = holder[0]
  const last = holder[holder.length - 1]
  return counterparty.includes(first) && counterparty.includes(last)
}

function convertTransaction (raw: ParsedStatementTransaction, account: ParsedStatementAccount): ExtendedTransaction {
  const { accountNumber, instrument } = account
  const invoice: Amount | null = raw.originalAmount !== null && raw.originalInstrument !== null && raw.originalInstrument !== instrument
    ? { sum: raw.originalAmount, instrument: raw.originalInstrument }
    : null
  const main: Movement = {
    id: raw.id,
    account: { id: accountId(accountNumber, instrument) },
    invoice,
    sum: raw.amount,
    fee: 0
  }
  const transaction: ExtendedTransaction = {
    hold: false,
    date: new Date(`${raw.date}T00:00:00`),
    movements: [main],
    merchant: null,
    comment: null
  }

  if (OWN_TRANSFER.test(raw.description)) {
    // Both legs of a transfer between the client's Yettel accounts share the first 11 digits of the reference.
    return { ...transaction, groupKeys: [raw.id.slice(0, 11)] }
  }
  if ((raw.amount > 0 && /^Uplata gotovine\b/i.test(raw.description)) || (raw.amount < 0 && /^Isplata gotovine\b/i.test(raw.description))) {
    return {
      ...transaction,
      movements: [main, {
        id: null,
        account: { type: AccountType.cash, instrument, company: null, syncIds: null },
        invoice: null,
        sum: -raw.amount,
        fee: 0
      }],
      comment: raw.description
    }
  }
  const description = cleanDescription(raw.description)
  const googlePay = /^GooglePay (.+), ([^,]+)$/.exec(description)
  if (googlePay !== null) {
    return { ...transaction, merchant: { country: null, city: googlePay[2], title: googlePay[1], mcc: null, location: null } }
  }
  const qr = /^QR placanja - (.+)$/.exec(description)
  if (qr !== null) {
    return { ...transaction, merchant: { fullTitle: qr[1], mcc: null, location: null } }
  }
  // Incoming payments print either the payer or the payment purpose, and bank charges name the operation,
  // so only outgoing payments carry a reliable payee.
  if (description === '' || raw.amount > 0 || BANK_OPERATION.test(description) || isOwnNameCounterparty(description, account.holderName)) {
    return { ...transaction, comment: description !== '' ? description : null }
  }
  return { ...transaction, merchant: { fullTitle: description, mcc: null, location: null } }
}

export function convertTransactions (statements: ParsedStatement[]): Transaction[] {
  const byKey = new Map<string, ExtendedTransaction>()
  for (const { account, transactions } of statements) {
    const id = accountId(account.accountNumber, account.instrument)
    for (const raw of transactions) {
      const key = `${id}/${raw.id}`
      if (!byKey.has(key)) {
        byKey.set(key, convertTransaction(raw, account))
      }
    }
  }
  return adjustTransactions({ transactions: [...byKey.values()] })
}
