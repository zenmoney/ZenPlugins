import get, { getArray, getNumber, getOptString, getString } from '../../types/get'
import { AccountOrCard, AccountType, ExtendedTransaction, Merchant, NonParsedMerchant } from '../../types/zenmoney'
import { AccountPlan } from './models'

function assertCurrency (value: string, context: string): string {
  console.assert(/^[A-Z]{3}$/.test(value), 'Unexpected UP Online currency', { context, value })
  return value
}

function assertAmount (value: number, context: string): number {
  console.assert(Number.isFinite(value), 'Unexpected UP Online amount', { context, value })
  return value
}

/**
 * Convert current accounts (`/account/accounts`, each with its linked cards) and deposits (`/deposit/deposit`).
 * A card spends the balance of its account and its operations are in the account history, so a card adds only its
 * masked number to the account. A multicurrency card (`isMulti`) is listed under the account it is linked to now.
 * Deposits are imported as savings accounts: only demand deposits (`до востребования`) have been observed, and the
 * history of a deposit has the same source as a current account.
 */
export function convertAccounts (apiAccounts: unknown[], apiDeposits: unknown[]): AccountPlan[] {
  const plans: AccountPlan[] = []
  for (const raw of apiAccounts) {
    const iban = getString(raw, 'iban')
    const cardNumbers = [...new Set(getArray(raw, 'cards').map(card => getString(card, 'cardNumber')))].sort()
    plans.push({
      account: {
        id: iban,
        type: cardNumbers.length > 0 ? AccountType.ccard : AccountType.checking,
        title: getString(raw, 'accountName'),
        instrument: assertCurrency(getString(raw, 'accountCurrency'), 'account'),
        syncIds: [iban, ...cardNumbers],
        balance: assertAmount(getNumber(raw, 'accountAmount'), 'accountAmount')
      },
      fetchParams: { iban }
    })
  }
  for (const raw of apiDeposits) {
    const iban = getString(raw, 'iban')
    plans.push({
      account: {
        id: iban,
        type: AccountType.checking,
        title: getString(raw, 'depositName'),
        instrument: assertCurrency(getString(raw, 'currency'), 'deposit'),
        syncIds: [iban],
        savings: true,
        balance: assertAmount(getNumber(raw, 'currentSum'), 'currentSum')
      },
      fetchParams: { iban }
    })
  }
  const ids = plans.map(plan => plan.account.id)
  console.assert(new Set(ids).size === ids.length, 'UP Online returned one IBAN for several products')
  return plans
}

/** Old ISO 4217 code that card processing still prints for Belarusian rubles: such a debit of a BYN account has the same amount. */
const processingCurrencies: Record<string, string> = { BYB: 'BYN' }

/**
 * Account posting of a card operation, as the history lists card operations once their separate card records are
 * no longer returned: `<kind> <location> <merchant> ОПР N<operation> <amount> <currency> дата опер.<dd>\<mm>\<yyyy>, карта <d>..<last4>`.
 */
const cardPosting = /^(Покупка товара \/ получение услуг|Перевод\/зачисление средств) (.+) ОПР N\d+ (\d+\.\d{2}) ([A-Z]{3}) дата опер\.(\d{2})\\(\d{2})\\(\d{4}), карта \d\.\.\d{4}$/
/** Location that card processing prints for operations made in the bank's internet banking (`transCity` of card operations). */
const internetBankingLocation = 'IB SBS'
/** Both sides of a currency exchange between the customer's accounts carry this text and the same moment. */
const conversionPosting = 'Перевод между счетами клиента с конверсией, покупкой, продажей иностранной валюты'
/** Deposit side of a transfer into a deposit: `зачис.в деп.<account> сог.дог от <date> <deposit name> <holder name>`. */
const depositCreditPosting = /^зачис\.в деп\./
/** Posting between bank accounts: `СО СЧ. <debit account> НА СЧ. <credit account><purpose>`, the purpose glued to the account. */
const accountToAccountPosting = /^СО СЧ\. [0-9A-Z]{6}-\d{3} НА СЧ\. [0-9A-Z]{6}-\d{3}(.*)$/
/** `ibankGroupId` of a deposit opening made in UP Online. */
const DEPOSIT_OPENING = '2410'
/**
 * `ibankGroupId` of the observed UP Online service events, which move no money: a card linked to another account
 * (2450, zero amount) and push notifications turned on (2510, no amount).
 */
const SERVICE_EVENTS = ['2450', '2510']

function cleanText (value: string | undefined): string | null {
  const text = value?.replace(/\s+/g, ' ').trim() ?? ''
  return text === '' ? null : text
}

function escapeRegExp (text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Remove the customer's own name (as in the profile) from posting text: postings of the customer's payments repeat
 * it (`... БЕЗ НДС <SURNAME NAME PATRONYMIC>`), it adds nothing to the operation and must not reach the logged result.
 */
function removeCustomerNames (text: string, customerNames: string[]): string {
  return customerNames.reduce((result, name) => {
    const words = name.trim().split(/\s+/).filter(word => word !== '')
    return words.length > 1 ? result.replace(new RegExp(words.map(escapeRegExp).join('\\s+'), 'gi'), ' ') : result
  }, text)
}

/** Optional number field: absent or null is unknown, any other non-number is a changed response. */
function getOptionalNumber (raw: unknown, key: string): number | undefined {
  const value = get(raw, key)
  if (value === undefined || value === null) return undefined
  console.assert(typeof value === 'number' && Number.isFinite(value), 'Unexpected UP Online number', { key, value })
  return value as number
}

/** Operation day printed without a time or zone: local midnight. */
function localDay (year: string, month: string, day: string): Date {
  return new Date(Number(year), Number(month) - 1, Number(day))
}

function parseDateTime (value: string): Date {
  console.assert(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?[+-]\d{2}:\d{2}$/.test(value), 'Unexpected UP Online date', { value })
  return new Date(value)
}

/** Calendar day of a moment in Minsk (UTC+3 since 2011); used only in transfer matching keys. */
function minskDay (date: Date): string {
  return new Date(date.getTime() + 3 * 3600000).toISOString().slice(0, 10)
}

/** Both sides of a transfer between own cards share the operation day, the processing merchant and the operation amount. */
function cardTransferKey (day: string, merchant: string, amount: number, currency: string): string {
  return `card-transfer|${day}|${merchant}|${amount.toFixed(2)}|${currency}`
}

/** The account side and the deposit side of a transfer into a deposit have the same moment (to the second) and amount. */
function depositTransferKey (transDate: string, amount: number, currency: string): string {
  return `deposit|${transDate.slice(0, 19)}|${amount.toFixed(2)}|${currency}`
}

function cardMerchant (raw: unknown): Merchant | null {
  const title = cleanText(getOptString(raw, 'serviceProvider'))
  if (title === null) return null
  const sicCode = getOptString(raw, 'sicCode')
  return {
    title,
    city: cleanText(getOptString(raw, 'transCity')),
    country: cleanText(getOptString(raw, 'transCountry')),
    mcc: sicCode !== undefined && /^\d{4}$/.test(sicCode) ? Number(sicCode) : null,
    location: null
  }
}

/** The location before the merchant has no delimiter; only the internet banking location is recognized. */
function postingMerchant (text: string): Merchant | NonParsedMerchant {
  if (text.startsWith(internetBankingLocation + ' ')) {
    return { title: text.slice(internetBankingLocation.length + 1).trim(), city: internetBankingLocation, country: null, mcc: null, location: null }
  }
  return { fullTitle: text, mcc: null, location: null }
}

/**
 * Convert the `operations-history` records of one current account or deposit (requested with its IBAN).
 * `customerNames` are the names of the customer's profile. Observed service events without an amount or with a zero
 * amount are skipped; every other record needs a numeric amount.
 */
export function convertTransactions (records: unknown[], account: AccountOrCard, customerNames: string[]): ExtendedTransaction[] {
  const transactions: ExtendedTransaction[] = []
  for (const raw of records) {
    const amount = getOptionalNumber(raw, 'transAmount')
    if ((amount === undefined || amount === 0) && SERVICE_EVENTS.includes(getOptString(raw, 'ibankGroupId') ?? '')) {
      console.debug('Skipped UP Online service event', { ibankGroupId: get(raw, 'ibankGroupId'), descriptionOperation: get(raw, 'descriptionOperation') })
      continue
    }
    transactions.push(convertRecord(raw, getNumber(raw, 'transAmount'), account, customerNames))
  }
  return transactions
}

function convertRecord (raw: unknown, transAmount: number, account: AccountOrCard, customerNames: string[]): ExtendedTransaction {
  const transCurr = assertCurrency(getString(raw, 'transCurr'), 'transCurr')
  const transDate = getString(raw, 'transDate')
  const accAmount = getOptionalNumber(raw, 'accAmount')
  const operType = getString(raw, 'operType')
  const idCheck = getOptionalNumber(raw, 'idCheck')
  const feeAmount = getOptionalNumber(raw, 'feeAmount')
  if (feeAmount !== undefined && feeAmount !== 0) {
    console.warn('UP Online history record has a fee with unconfirmed semantics; it is not imported separately', { feeAmount, feeCurr: get(raw, 'feeCurr') })
  }

  // `accAmount`/`accCurr` are present when the operation currency differs from the account currency.
  let sum = transAmount
  if (accAmount !== undefined) {
    console.assert(getString(raw, 'accCurr') === account.instrument, 'UP Online account amount is not in the account currency', { accCurr: get(raw, 'accCurr'), instrument: account.instrument })
    console.assert(Math.sign(accAmount) === Math.sign(transAmount), 'UP Online account and operation amounts have different signs', { accAmount, transAmount })
    sum = assertAmount(accAmount, 'accAmount')
  } else {
    console.assert(transCurr === account.instrument, 'UP Online operation without an account amount is in another currency', { transCurr, instrument: account.instrument })
  }

  const transaction: ExtendedTransaction = {
    hold: null,
    date: parseDateTime(transDate),
    movements: [{
      id: idCheck !== undefined ? String(idCheck) : null,
      account: { id: account.id },
      invoice: transCurr !== account.instrument ? { sum: transAmount, instrument: transCurr } : null,
      sum,
      fee: 0
    }],
    merchant: null,
    comment: null
  }
  const description = getOptString(raw, 'descriptionOperation') ?? ''

  if (operType === 'C') {
    // Card operation: `transDate` is the operation moment, `accountDate` the day it was posted to the account.
    transaction.hold = getOptString(raw, 'accountDate') !== undefined ? false : null
    transaction.merchant = cardMerchant(raw)
    if (description.startsWith('Перевод')) {
      transaction.groupKeys = [cardTransferKey(minskDay(transaction.date), getOptString(raw, 'serviceProvider') ?? '', Math.abs(transAmount), transCurr)]
    }
    return transaction
  }
  console.assert(operType === 'A', 'Unexpected UP Online operType', { operType })

  if (idCheck !== undefined) {
    // Operation made in UP Online (payment, deposit opening), identified by its receipt (`idCheck`).
    const serviceProvider = cleanText(getOptString(raw, 'serviceProvider'))
    if (serviceProvider !== null && serviceProvider !== cleanText(description)) {
      transaction.merchant = { title: serviceProvider, city: null, country: null, mcc: null, location: null }
    }
    // The payment name; `detailsOperation1` repeats it with the ERIP personal account, often a phone number.
    transaction.comment = cleanText(getOptString(raw, 'addInfo') ?? description)
    if (getOptString(raw, 'ibankGroupId') === DEPOSIT_OPENING) {
      transaction.groupKeys = [depositTransferKey(transDate, Math.abs(transAmount), transCurr)]
    }
    return transaction
  }

  // Account posting.
  transaction.hold = false
  const details = getOptString(raw, 'detailsOperation') ?? ''
  const posting = cardPosting.exec(details)
  if (posting !== null) {
    const [, kind, merchantText, amount, currency, day, month, year] = posting
    const instrument = processingCurrencies[currency] ?? currency
    transaction.date = localDay(year, month, day)
    transaction.movements[0].invoice = instrument !== account.instrument ? { sum: Math.sign(sum) * Number(amount), instrument } : null
    const merchant = postingMerchant(merchantText)
    transaction.merchant = merchant
    if (kind === 'Перевод/зачисление средств') {
      transaction.groupKeys = [cardTransferKey(`${year}-${month}-${day}`, 'title' in merchant ? merchant.title : merchant.fullTitle, Number(amount), instrument)]
    }
    return transaction
  }
  if (depositCreditPosting.test(details)) {
    // Technical text with the deposit account, contract date and holder name.
    transaction.groupKeys = [depositTransferKey(transDate, Math.abs(sum), transCurr)]
    return transaction
  }
  transaction.comment = cleanText(removeCustomerNames(accountToAccountPosting.exec(details)?.[1] ?? details, customerNames))
  if (details === conversionPosting) {
    transaction.groupKeys = [`conversion|${transDate}`]
  }
  return transaction
}
