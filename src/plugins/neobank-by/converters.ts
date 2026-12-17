import codeToCurrencyLookup from '../../common/codeToCurrencyLookup'
import { mergeTransfersHandler } from '../../common/transactionGroupHandler'
import get, { getArray, getNumber, getOptArray, getOptString, getString } from '../../types/get'
import { AccountOrCard, AccountType, ExtendedTransaction, Movement, Transaction } from '../../types/zenmoney'
import { AccountPlan, FetchParams, StatementKind } from './models'

/** Overview groups that are imported, with their account type and statement. */
const supportedGroups: Record<string, { kind: StatementKind, type: AccountType.ccard | AccountType.checking }> = {
  cardAccount: { kind: 'card', type: AccountType.ccard },
  currentAccount: { kind: 'current', type: AccountType.checking },
  depositAccount: { kind: 'deposit', type: AccountType.checking }
}

/** Overview fields that are not product groups. */
const serviceFields = ['status']

function collapseSpaces (text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** Instrument of a numeric ISO 4217 code (`933`) or an alphabetic one (`BYN`); both are used by the bank. */
function instrument (code: string): string {
  if (/^[A-Z]{3}$/.test(code)) {
    return code
  }
  const result = /^\d{3}$/.test(code) ? codeToCurrencyLookup[code] : undefined
  console.assert(result !== undefined, 'Unknown Neobank currency', { code })
  return result as string
}

function balanceById (balances: unknown): Map<string, number> {
  const result = new Map<string, number>()
  for (const item of getArray(balances, 'balances')) {
    result.set(getString(item, 'internalAccountId'), getNumber(item, 'amount'))
  }
  return result
}

/**
 * Convert the product overview. Every card account, with or without cards, is one account whose statement includes
 * all of its cards. Card and current account balances are the `amount` of `products/getAccountsBalances`, which the
 * web client shows as the account balance; deposits use the overview balance. Credits, additional and corporate
 * cards have not been observed: they are skipped with a warning instead of guessing their shape.
 */
export function convertAccounts (overview: unknown, balances: unknown): AccountPlan[] {
  const response = get(overview, 'overviewResponse')
  console.assert(response !== null && typeof response === 'object', 'Neobank overview has no products')
  // The web client ignores this status; only 0 has been observed, and any other value may mean an incomplete overview.
  console.assert(getNumber(response, 'status.totalStatus') === 0, 'Unexpected Neobank overview status', { status: get(response, 'status') })
  const balanceOf = balanceById(balances)
  const plans: AccountPlan[] = []
  for (const [group, items] of Object.entries(response as Record<string, unknown>)) {
    if (serviceFields.includes(group)) continue
    console.assert(items === null || Array.isArray(items), 'Unexpected Neobank overview group', { group })
    const list = (items ?? []) as unknown[]
    const supported = supportedGroups[group]
    if (supported === undefined) {
      if (list.length > 0) console.warn('Neobank product group is not supported and skipped', { group, count: list.length })
      continue
    }
    for (const raw of list) {
      plans.push(convertAccount(raw, supported.kind, supported.type, balanceOf))
    }
  }
  return plans
}

function convertAccount (raw: unknown, kind: StatementKind, type: AccountType.ccard | AccountType.checking, balanceOf: Map<string, number>): AccountPlan {
  const id = getString(raw, 'internalAccountId')
  const currencyCode = getString(raw, 'currency')
  // `ibanNum` is the number the web client shows as IBAN; `accountNumber` has the same layout but differs from it.
  const iban = getOptString(raw, 'ibanNum') ?? getString(raw, 'accountNumber')
  const cards = (getOptArray(raw, 'cards') ?? []).map(card => getString(card, 'cardNumberMasked').replace(/\s+/g, '')).sort()
  let balance: number
  if (kind === 'deposit') {
    balance = getNumber(raw, 'balanceAmount')
  } else {
    const value = balanceOf.get(id)
    console.assert(value !== undefined, 'Neobank returned no balance for an account', { id })
    balance = value as number
  }
  const account: AccountOrCard = {
    id,
    type,
    title: collapseSpaces(getOptString(raw, 'personalizedName') ?? getString(raw, 'productName')),
    instrument: instrument(currencyCode),
    syncIds: [...new Set([iban, ...cards])],
    balance
  }
  if (kind === 'deposit') account.savings = true
  if (getOptString(raw, 'accountStatus') === 'CLOSED') account.archived = true
  const fetchParams: FetchParams = { kind, internalAccountId: id, currencyCode, accountType: getString(raw, 'accountType') }
  return { account, fetchParams }
}

/** `operationType` that the web client's statement marks as a blocked (pending) amount. */
const BLOCKED_OPERATION_TYPE = 6

/** Belarus time (UTC+3): date-only card operations are dated at its midnight. Used only to bucket transfer keys. */
const BANK_OFFSET_MS = 3 * 3600000

/** Outgoing side of a transfer to another account of the customer, debited from a current account. */
const OWN_ACCOUNT_DEBIT = 'Выдача части на другой счет'
/** Incoming sides of such transfers on a card account, credited in the same second as the debit. */
const OWN_ACCOUNT_CREDITS = ['Пополнение наличными в ПВН', 'On-line пополнение в устройствах Банка']
/** Card operations of the bank's own services, whose `operationPlace` is a technical terminal name, not a merchant. */
const BANK_SERVICE_OPERATIONS = ['Оплата услуг Нео Банк Азия (физ. лица)', 'Пополнение в ЕРИП карты on-line (физ. лица)']
/** Cash withdrawals at the bank's ATM (`... АТМ`, MCC 6011) and cash desk (`... ПВН`, MCC 6010). */
const CASH_WITHDRAWAL = /^Снятие наличных/
/**
 * Cash deposit at the bank's cash desk, an account operation. Unlike the card top-ups `Пополнение наличными в ПВН`,
 * which were the customer's transfers from the current account, it had no counterpart in the customer's accounts.
 */
const CASH_DEPOSIT = 'Пополнение счета в кассе'

/** Convert the statement operations of one account; operations with zero amounts (empty interest accruals, account opening) are omitted. */
export function convertTransactions (operations: unknown[], account: AccountOrCard): ExtendedTransaction[] {
  const result: ExtendedTransaction[] = []
  for (const raw of operations) {
    const transaction = convertTransaction(raw, account)
    if (transaction !== null) result.push(transaction)
  }
  return result
}

function convertTransaction (raw: unknown, account: AccountOrCard): ExtendedTransaction | null {
  const name = collapseSpaces(getString(raw, 'operationName'))
  const sign = getString(raw, 'operationSign')
  console.assert(sign === '1' || sign === '-1', 'Unexpected Neobank operation sign', { sign })
  const amount = getNumber(raw, 'operationAmount')
  const transactionAmount = getNumber(raw, 'transactionAmount')
  console.assert(amount >= 0 && transactionAmount >= 0, 'Unexpected Neobank operation amount', { amount, transactionAmount })
  if (amount === 0) {
    console.assert(transactionAmount === 0, 'Neobank operation has an amount only in the operation currency', { name, transactionAmount })
    return null
  }
  const currency = instrument(getString(raw, 'operationCurrency'))
  console.assert(currency === account.instrument, 'Neobank operation currency differs from the account currency', { currency, account: account.instrument })
  const transactionCurrency = instrument(getString(raw, 'transactionCurrency'))
  console.assert(transactionCurrency !== currency || transactionAmount === amount, 'Neobank amounts in one currency differ', { amount, transactionAmount })
  const direction = sign === '1' ? 1 : -1
  const movement: Movement = {
    id: null,
    account: { id: account.id },
    invoice: transactionCurrency !== currency ? { sum: direction * transactionAmount, instrument: transactionCurrency } : null,
    sum: direction * amount,
    fee: 0
  }
  const date = new Date(getNumber(raw, 'operationDate'))
  const transaction: ExtendedTransaction = {
    hold: get(raw, 'operationType') === BLOCKED_OPERATION_TYPE,
    date,
    movements: [movement],
    merchant: null,
    comment: name
  }

  if ((direction < 0 && CASH_WITHDRAWAL.test(name)) || (direction > 0 && name === CASH_DEPOSIT)) {
    transaction.movements = [movement, {
      id: null,
      account: { type: AccountType.cash, instrument: transactionCurrency, company: null, syncIds: null },
      invoice: null,
      sum: -direction * transactionAmount,
      fee: 0
    }]
    transaction.comment = null
    return transaction
  }

  if ((direction < 0 && name === OWN_ACCOUNT_DEBIT) || (direction > 0 && OWN_ACCOUNT_CREDITS.includes(name))) {
    // Both sides carry the amount in the currency of the transfer, also when one side is converted.
    const day = new Date(date.getTime() + BANK_OFFSET_MS).toISOString().slice(0, 10)
    transaction.groupKeys = [`${day}|${transactionAmount}|${transactionCurrency}`]
    return transaction
  }

  const place = collapseSpaces(getOptString(raw, 'operationPlace') ?? '')
  if (place !== '' && !BANK_SERVICE_OPERATIONS.includes(name)) {
    const mcc = Number(getOptString(raw, 'mcc'))
    transaction.merchant = { fullTitle: place, mcc: Number.isInteger(mcc) && mcc > 0 ? mcc : null, location: null }
  }
  return transaction
}

/** Merge matched transfer sides. Their operation names are bank labels of the transfer, not a purpose, so the transfer has no comment. */
export function mergeOwnTransfers (transactions: Transaction[]): Transaction[] | null {
  return mergeTransfersHandler(transactions, { mergeComments: () => null })
}
