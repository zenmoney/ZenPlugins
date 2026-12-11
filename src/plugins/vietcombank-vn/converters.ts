import get, { getArray, getOptString, getString } from '../../types/get'
import { AccountOrCard, AccountType, Merchant, Transaction } from '../../types/zenmoney'
import { AccountPlan } from './models'

/** Parse a VCB amount such as `278,236`, `18.00` or `215408.00`. */
export function parseAmount (value: string): number {
  console.assert(/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(value), 'Unexpected VCB amount format', { value })
  return Number(value.replace(/,/g, ''))
}

function cardSyncId (cardNumber: string | undefined): string | null {
  const match = /^(\d{6})\.\.\.(\d{4})$/.exec(cardNumber ?? '')
  return match === null ? null : `${match[1]}******${match[2]}`
}

/**
 * Convert current (DD) accounts with their linked debit cards. Deposits, loans and credit cards
 * have not been observed, so they are skipped with a warning instead of guessing their shape.
 */
export function convertAccounts (response: unknown): AccountPlan[] {
  const unsupported = ['FDAccounts', 'LNAccounts'].filter(key => getArray(response, key).length > 0)
  if (unsupported.length > 0) console.warn('VCB product groups are not supported and skipped', unsupported)
  const accounts = getArray(response, 'DDAccounts')
  const accountNumbers = accounts.map(raw => getString(raw, 'accountNo'))
  const linkedCards: Record<string, string[]> = {}
  for (const card of getArray(response, 'cards')) {
    const cardAccount = getOptString(card, 'cardAccount') ?? undefined
    const syncId = cardSyncId(getOptString(card, 'cardNumber') ?? undefined)
    if (get(card, 'isDebit') !== true || cardAccount === undefined || !accountNumbers.includes(cardAccount) || syncId === null) {
      console.warn('VCB card is not a debit card of a current account and is skipped', { isDebit: get(card, 'isDebit'), cardType: get(card, 'cardType'), linked: cardAccount !== undefined && accountNumbers.includes(cardAccount) })
      continue
    }
    linkedCards[cardAccount] = [...linkedCards[cardAccount] ?? [], syncId]
  }
  const plans: AccountPlan[] = []
  for (const raw of accounts) {
    const accountNo = getString(raw, 'accountNo')
    const cards = linkedCards[accountNo] ?? []
    const account: AccountOrCard = {
      id: accountNo,
      type: cards.length > 0 ? AccountType.ccard : AccountType.checking,
      title: accountNo,
      instrument: getString(raw, 'accountCurr'),
      syncIds: [accountNo, ...cards],
      balance: parseAmount(getString(raw, 'availableBalance'))
    }
    plans.push({ account, fetchParams: { accountNo, accountType: getString(raw, 'accountType') } })
  }
  return plans
}

/** Posting moment in the bank's local wall-clock time; the API gives no zone. */
function parsePostingDate (raw: unknown): Date {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(getString(raw, 'PostingDate'))
  const time = /^(\d{1,2})(\d{2})(\d{2})$/.exec(getString(raw, 'PostingTime').padStart(6, '0'))
  if (date === null || time === null) throw new Error(`Unexpected VCB posting date ${getString(raw, 'PostingDate')} ${getString(raw, 'PostingTime')}`)
  return new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3]), Number(time[1]), Number(time[2]), Number(time[3]))
}

/**
 * Card purchase remark: `UHHT..<auth>..<yyyymmdd purchase>.<spaces>.<masked PAN>.<yyyymmdd>.DG:<merchant 25><code 5>.<amount><CCY>`.
 * The first date is the purchase day (confirmed by the customer for an observed purchase); the remark gives no time.
 */
const cardPurchase = /^UHHT\.\.\d+\.\.(\d{4})(\d{2})(\d{2})\.\s*\.\d{6}\.\.\.\d{4}\.\d{8}\.DG:(.{25})(.{5})\.((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})([A-Z]{3})$/
/**
 * Incoming interbank transfer remark: `<sender name> Transfer#SP#<reference>.<teller>.<seq>.<hhmmss>`.
 * `<sender name> Transfer` is the default note of the sending app (confirmed by the customer).
 */
const incomingTransfer = /^(.+?) Transfer#SP#[0-9a-z]+\.\d+\.\d+\.\d{6}$/i

/** Convert one booked history row of a current account. */
export function convertTransaction (raw: unknown, account: AccountOrCard): Transaction {
  const sign = getString(raw, 'CD')
  console.assert(sign === '+' || sign === '-', 'Unexpected VCB transaction direction', { sign })
  console.assert(getString(raw, 'curCode') === account.instrument, 'VCB transaction currency differs from account currency', { curCode: getString(raw, 'curCode') })
  const sum = (sign === '-' ? -1 : 1) * parseAmount(getString(raw, 'Amount'))
  const description = getString(raw, 'Description').trim()
  const transaction: Transaction = {
    hold: false,
    date: parsePostingDate(raw),
    movements: [{ id: null, account: { id: account.id }, invoice: null, sum, fee: 0 }],
    merchant: null,
    comment: null
  }

  if (description.startsWith('UHHT.')) {
    const match = cardPurchase.exec(description)
    if (match === null) {
      console.warn('VCB card operation remark has an unknown layout and is kept as comment')
      transaction.comment = description
      return transaction
    }
    const [, year, month, day, title, , amount, currency] = match
    const merchant: Merchant = { title: title.trim(), city: null, country: null, mcc: null, location: null }
    console.assert(merchant.title !== '', 'VCB card operation has no merchant')
    transaction.date = new Date(Number(year), Number(month) - 1, Number(day))
    transaction.merchant = merchant
    if (currency !== account.instrument) {
      transaction.movements[0].invoice = { sum: Math.sign(sum) * parseAmount(amount), instrument: currency }
    }
    return transaction
  }

  const transfer = sign === '+' ? incomingTransfer.exec(description) : null
  if (transfer !== null) {
    transaction.merchant = { title: transfer[1].trim(), city: null, country: null, mcc: null, location: null }
    transaction.movements = [
      transaction.movements[0],
      { id: null, account: { type: null, instrument: account.instrument, company: null, syncIds: null }, invoice: null, sum: -sum, fee: 0 }
    ]
    return transaction
  }

  transaction.comment = description !== '' ? description : null
  return transaction
}
