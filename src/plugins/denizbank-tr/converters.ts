import { adjustTransactions, mergeTransfersHandler } from '../../common/transactionGroupHandler'
import { Account, AccountOrCard, AccountType, ExtendedTransaction, Merchant, Movement, NonParsedMerchant, Transaction } from '../../types/zenmoney'
import { AccountInfo, CardInfo, AccountTransaction, CardTransaction } from './api'

// Card purchase in the country:
// "Harcama - <name><city> <country>  (<POS or INTERNET> - ****<last digits of the card>)".
const PURCHASE_DESCRIPTION = /^Harcama - (.+) ([A-Z]{2}) {2}\((?:POS|INTERNET) - \*{4}\d{4}\)$/
// The bank writes the name into a field of this width and cuts a longer name; the city then follows without a space.
// The card record holds the name cut one character shorter.
const PURCHASE_NAME_WIDTH = 25
// Card purchase in a foreign currency: "YD SANAL POS SATIŞ Kur:<rate> <masked card number> <amount> <currency>-<name>
// <city> <country>".
const FOREIGN_PURCHASE_DESCRIPTION = /^YD SANAL POS SATIŞ Kur:\d+\.\d+ \d{6}\*{6}\d{4} \d+\.\d{2} [A-Z]{3}-(.+)$/
// Card refund: "<masked card number>-<reference>-<name>-<city>-<country>".
const REFUND_DESCRIPTION = /^\d{6}\*{6}\d{4}-\d+-(.+)-([^-]+)-([A-Z]{2})$/
const BANK_TRANSFER_DESCRIPTION = /^(.+?)\s*Banka: \d{4} SN: \d+$/
// A payment service sending money: "SENDER <service> KOR<number> <recipient> Q-C-<number>", before "Banka:".
const TRANSFER_SENDER_DESCRIPTION = /^SENDER (.+?) KOR\d+ .+ Q-C-\d+$/
// An incoming payment: "<service> <number>, Asıl Gönderici:<sender> Gönderen: <service>".
const ACTUAL_SENDER_DESCRIPTION = /^(.+), Asıl Gönderici:(.+?)(?:\s*Gönderen:.*)?$/
// An outgoing havale: "Havale <text>". An incoming havale: "<text> havale bedeli".
const OUTGOING_HAVALE_DESCRIPTION = /^Havale\s+(.+)$/
const INCOMING_HAVALE_DESCRIPTION = /^(.+?)\s+havale bedeli$/
const ATM_WITHDRAWAL_DESCRIPTION = /^ATM (?:Para Çekme|PARA ÇEKME) - /
// A withdrawal at an ATM whose name the bank sends: "ATM Para Çekme - <ATM and city> <country> <code>".
const ATM_WITHDRAWAL_PLACE_DESCRIPTION = /^ATM Para Çekme - (.+) ([A-Z]{2}) \d+$/
// A withdrawal that the bank records with a terminal, numbers and, in some answers, the masked card number:
// "ATM PARA ÇEKME - <number> - [<number>-<masked card number>] - <number> - <number> - <number>".
const ATM_WITHDRAWAL_NUMBERS_DESCRIPTION = /^ATM PARA ÇEKME(?: - \d[\d*-]*| - )*$/
const FAST_TRANSFER_FEE_DESCRIPTION = 'Fast Para Transferi Masrafı'
const ATM_FEE_DESCRIPTION = 'ATM ORTAK NOKTA'
const DEPOSIT_REFERENCE = String.raw`\d{4}-\d{8}-\d{3}`
const WITHHOLDING_DESCRIPTION = new RegExp(`^(${DEPOSIT_REFERENCE}) Matrah : (\\d+\\.\\d{2}) Gelir Vergisi Stopajı Aktarım$`)
const INTEREST_DESCRIPTION = new RegExp(`^(${DEPOSIT_REFERENCE}) Anapara \\d+\\.\\d{2} Faiz Tahakkuku Aktarım$`)
// Opening a time deposit from an account: "<number of the deposit> Vadeli Hesap Açılışı".
const DEPOSIT_OPENING_DESCRIPTION = new RegExp(`^(${DEPOSIT_REFERENCE}) Vadeli Hesap Açılışı$`)

// Fields of an account activity and of the card record matched to it that the conversion reads.
export type Activity = Pick<AccountTransaction, 'id' | 'date' | 'amount' | 'currency' | 'description'>
export type CardRecord = Pick<CardTransaction, 'amount' | 'currency' | 'description'>

// The fields of a card record that link the card to an account.
export type LinkedCard = Pick<CardInfo, 'account' | 'maskedCardNumber'>

function compareText (left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

// The web client links a card to the account whose `number` equals the `account` of the card.
export function convertAccounts (apiAccounts: AccountInfo[], cards: LinkedCard[]): AccountOrCard[] {
  const cardNumbers = new Map<string, string[]>()
  for (const card of cards) {
    // A card without an account number does not belong to an account.
    if (typeof card.account !== 'string' || card.account === '') continue
    const numbers = cardNumbers.get(card.account) ?? []
    if (!numbers.includes(card.maskedCardNumber)) numbers.push(card.maskedCardNumber)
    cardNumbers.set(card.account, numbers)
  }

  return apiAccounts.map(apiAccount => {
    // The order of the card numbers does not depend on the order of the answer.
    const linkedCards = [...cardNumbers.get(apiAccount.number) ?? []].sort(compareText)
    const account: AccountOrCard = {
      id: apiAccount.id,
      type: linkedCards.length > 0 ? AccountType.ccard : AccountType.checking,
      title: apiAccount.name.trim(),
      instrument: apiAccount.currency,
      balance: apiAccount.balance,
      available: apiAccount.available,
      creditLimit: 0,
      syncIds: [
        apiAccount.iban,
        ...linkedCards
      ]
    }
    return account
  })
}

function normalizeSpace (value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

// Returns nothing for a blank name; a blank city is unknown.
function merchant (title: string, city: string | null, country: string | null): Merchant | undefined {
  const name = normalizeSpace(title)
  if (name === '') return undefined
  const place = city == null ? '' : normalizeSpace(city)
  return { title: name, city: place === '' ? null : place, country, mcc: null, location: null }
}

// The city that follows the name of a card record, or nothing when the description does not show where the city
// starts. A complete name is followed by a space. The description holds one character more of a name that the card
// record cuts, and the city follows that character directly.
function cityAfterName (place: string, name: string): string | undefined {
  if (!place.startsWith(name)) return undefined
  const rest = place.slice(name.length)
  if (rest.startsWith(' ')) return rest.slice(1)
  return rest !== '' && name.length === PURCHASE_NAME_WIDTH - 1 ? rest.slice(1) : undefined
}

function purchaseMerchant (place: string, country: string, knownName?: string, knownNames: readonly string[] = []): Merchant | undefined {
  const name = knownName == null ? '' : normalizeSpace(knownName)
  // The name of the matched card record ends where the city begins, whatever the length of the text: the last space
  // of a short text may lie inside a city of several words or inside a name that has no city.
  if (name !== '' && (place === name || place.startsWith(`${name} `))) {
    return merchant(name, cityAfterName(place, name) ?? null, country)
  }
  const separator = place.lastIndexOf(' ')
  // Without a card record the last space of a short text ends the name; every city seen in this layout is one word.
  if (separator === PURCHASE_NAME_WIDTH - 1 || place.length <= PURCHASE_NAME_WIDTH) {
    return separator === -1
      ? merchant(place, null, country)
      : merchant(place.slice(0, separator), place.slice(separator + 1), country)
  }
  // A name without spaces that fills the whole field is followed by the city directly.
  if (separator === -1) {
    return merchant(place.slice(0, PURCHASE_NAME_WIDTH), place.slice(PURCHASE_NAME_WIDTH), country)
  }
  // The last space of a longer text may lie inside a cut name, so the place needs the name of the card record.
  if (name !== '') {
    // The card record names the merchant even when the description does not show where the city starts.
    return merchant(name, cityAfterName(place, name) ?? null, country)
  }
  return sharedNameMerchant(place, country, knownNames)
}

// The names of the other records of the same card. The activities of the day before the requested period have no
// card records, and such a purchase may share its merchant with a purchase of the period. The longest name that the
// text begins with is the merchant.
function sharedNameMerchant (place: string, country: string, knownNames: readonly string[]): Merchant | undefined {
  let found: { name: string, city: string } | undefined
  for (const knownName of knownNames) {
    const name = normalizeSpace(knownName)
    if (name === '' || name.length > PURCHASE_NAME_WIDTH - 1) continue
    const city = cityAfterName(place, name)
    if (city != null && (found == null || name.length > found.name.length)) found = { name, city }
  }
  return found == null ? undefined : merchant(found.name, found.city, country)
}

function foreignPurchaseMerchant (place: string, knownName?: string): Merchant | undefined {
  // The name is followed by a space but is cut at a length the description does not mark.
  const name = knownName == null ? '' : normalizeSpace(knownName)
  if (name === '' || !place.startsWith(name)) return undefined
  if (!place.startsWith(`${name} `)) return merchant(name, null, null)
  const tail = place.slice(name.length + 1)
  // A city that fills its own field is followed by the country without a space.
  const separated = /^(.+) ([A-Z]{2})$/.exec(tail)
  if (separated != null) return merchant(name, separated[1], separated[2])
  if (tail.length > 2 && /[A-Z]{2}$/.test(tail)) return merchant(name, tail.slice(0, -2), tail.slice(-2))
  return merchant(name, null, null)
}

// Reads the merchant of a card operation from the activity description. `knownName` is the `description` of the card
// record matched to the activity: the merchant name as the bank displays it. `knownNames` are the descriptions of the
// other records of the same card; they are read when no record is matched. Text whose name and place cannot be
// separated is returned unparsed.
export function convertMerchant (description: string, knownName?: string, knownNames: readonly string[] = []): Merchant | NonParsedMerchant | null {
  const purchase = PURCHASE_DESCRIPTION.exec(description)
  if (purchase != null) {
    return purchaseMerchant(purchase[1], purchase[2], knownName, knownNames) ??
      { fullTitle: normalizeSpace(`${purchase[1]} ${purchase[2]}`), mcc: null, location: null }
  }
  const foreignPurchase = FOREIGN_PURCHASE_DESCRIPTION.exec(description)
  if (foreignPurchase != null) {
    return foreignPurchaseMerchant(foreignPurchase[1], knownName) ??
      { fullTitle: normalizeSpace(foreignPurchase[1]), mcc: null, location: null }
  }
  const refund = REFUND_DESCRIPTION.exec(description)
  if (refund != null) return merchant(refund[1], refund[2], refund[3]) ?? null
  return knownName == null ? null : merchant(knownName, null, null) ?? null
}

function convertComment (description: string): string | null {
  // The recognized card layouts hold only merchant/place fields and bank operation details.
  const cardOperation = PURCHASE_DESCRIPTION.test(description) ||
    FOREIGN_PURCHASE_DESCRIPTION.test(description) ||
    REFUND_DESCRIPTION.test(description)
  return cardOperation ? null : description
}

// The counterparty and the purpose that the description of a bank transfer shows.
interface Transfer {
  // What remains for the customer; the layouts that hold a counterparty and bank details only leave nothing.
  comment: string | null
  merchant: Merchant | null
}

function optionalText (value: string): string | null {
  const text = normalizeSpace(value)
  return text === '' ? null : text
}

function convertTransfer (description: string): Transfer | null {
  const bankTransfer = BANK_TRANSFER_DESCRIPTION.exec(description)
  if (bankTransfer != null) {
    const text = optionalText(bankTransfer[1])
    const sender = text == null ? undefined : TRANSFER_SENDER_DESCRIPTION.exec(text)
    const senderMerchant = sender == null ? null : merchant(sender[1], null, null) ?? null
    if (senderMerchant != null) return { comment: null, merchant: senderMerchant }
    // The text before "Banka:" is what the customer or the sender wrote: mostly a name, sometimes also a purpose.
    // The description does not show where a name ends, so the text stays together.
    return { comment: text, merchant: null }
  }
  const actualSender = ACTUAL_SENDER_DESCRIPTION.exec(description)
  if (actualSender != null) {
    const senderMerchant = merchant(actualSender[2], null, null) ?? null
    if (senderMerchant != null) return { comment: null, merchant: senderMerchant }
  }
  const outgoingHavale = OUTGOING_HAVALE_DESCRIPTION.exec(description)
  if (outgoingHavale != null) return { comment: optionalText(outgoingHavale[1]), merchant: null }
  const incomingHavale = INCOMING_HAVALE_DESCRIPTION.exec(description)
  if (incomingHavale != null) return { comment: optionalText(incomingHavale[1]), merchant: null }
  return null
}

// The merchant and the comment of a cash withdrawal at an ATM, or nothing for another activity.
function convertCashWithdrawal (description: string): { merchant: NonParsedMerchant | null, comment: string | null } | null {
  // Numbers only: the description holds nothing for the customer.
  if (ATM_WITHDRAWAL_NUMBERS_DESCRIPTION.test(description)) return { merchant: null, comment: null }
  const place = ATM_WITHDRAWAL_PLACE_DESCRIPTION.exec(description)
  if (place != null) {
    const text = optionalText(place[1])
    // The text holds the ATM and its city; the description does not show where the city starts.
    return { merchant: text == null ? null : { fullTitle: `${text} ${place[2]}`, mcc: null, location: null }, comment: null }
  }
  return ATM_WITHDRAWAL_DESCRIPTION.test(description) ? { merchant: null, comment: description } : null
}

// The two records of one transfer are found by the number of the time deposit they open, which both descriptions
// carry, or by the time, the currency and the amount, which both records share when the bank books them in the
// same second. An outgoing and an incoming transfer of the same amount in the same second share the second key as
// well, whether they are related or not (README, "Transfers between the accounts of the synchronization").
function transferGroupKeys (activity: Activity): Array<string | null> | undefined {
  const opening = DEPOSIT_OPENING_DESCRIPTION.exec(activity.description)
  if (opening == null && convertTransfer(activity.description) == null) return undefined
  const amount = Math.abs(activity.amount).toFixed(2)
  return [
    opening == null ? null : `denizbank-tr:deposit:${opening[1]}:${amount}`,
    `denizbank-tr:transfer:${activity.date.toISOString()}:${activity.currency}:${amount}`
  ]
}

// Joins the two records of a transfer on two accounts of the result into one transfer between them.
export function groupTransfers (transactions: ExtendedTransaction[]): Transaction[] {
  return adjustTransactions({
    transactions,
    groupHandlers: [items => mergeTransfersHandler(items, { mergeComments: mergeTransferComments })]
  })
}

// The comment of a transfer that was assembled from its two records.
export function mergeTransferComments (outcome: { transaction: Pick<Transaction, 'comment'> }, income: { transaction: Pick<Transaction, 'comment'> }): string | null {
  // The bank labels both records of a time deposit opening with the number of the deposit and the same text;
  // the matched transfer needs no comment.
  if (outcome.transaction.comment != null && DEPOSIT_OPENING_DESCRIPTION.test(outcome.transaction.comment) &&
    income.transaction.comment != null && DEPOSIT_OPENING_DESCRIPTION.test(income.transaction.comment)) {
    return null
  }
  const outcomeComment = outcome.transaction.comment
  // The purpose of the customer is kept from the outgoing record, or else from the incoming one.
  return outcomeComment !== null && outcomeComment !== '' ? outcomeComment : income.transaction.comment
}

export function convertTransaction (
  accountTransaction: Activity,
  account: Pick<Account, 'id'>,
  cardTransaction?: CardRecord,
  knownNames: readonly string[] = []
): ExtendedTransaction {
  let invoice = null
  if ((cardTransaction != null) && cardTransaction.currency !== accountTransaction.currency) {
    invoice = {
      sum: cardTransaction.amount,
      instrument: cardTransaction.currency
    }
  }

  const transfer = convertTransfer(accountTransaction.description)
  const cashWithdrawal = convertCashWithdrawal(accountTransaction.description)
  // A withdrawal moves the amount between the account and cash. A bank transfer keeps its one movement until the
  // record of its other account joins it: the description does not show whether that account is the customer's.
  const counterpartyMovement: Movement | null = cashWithdrawal == null
    ? null
    : {
        id: null,
        account: {
          type: AccountType.cash,
          instrument: accountTransaction.currency,
          company: null,
          syncIds: null
        },
        sum: -accountTransaction.amount,
        fee: 0,
        invoice: null
      }
  const accountMovement: Movement = {
    id: accountTransaction.id,
    account: { id: account.id },
    sum: accountTransaction.amount,
    fee: 0,
    invoice
  }

  const groupKeys = transferGroupKeys(accountTransaction)
  let merchant: ExtendedTransaction['merchant']
  let comment: string | null
  if (transfer != null) {
    merchant = transfer.merchant
    comment = transfer.comment
  } else if (cashWithdrawal != null) {
    merchant = cashWithdrawal.merchant
    comment = cashWithdrawal.comment
  } else {
    merchant = convertMerchant(accountTransaction.description, cardTransaction?.description, knownNames)
    comment = convertComment(accountTransaction.description)
  }
  const transaction: ExtendedTransaction = {
    hold: false,
    date: accountTransaction.date,
    movements: counterpartyMovement == null ? [accountMovement] : [accountMovement, counterpartyMovement],
    merchant,
    comment,
    ...(groupKeys == null ? {} : { groupKeys })
  }
  return transaction
}

interface ActivityConversion {
  activity: Activity
  transaction: ExtendedTransaction
}

function isRecognizedDeduction (activity: Activity): boolean {
  return activity.amount < 0 && (
    activity.description === FAST_TRANSFER_FEE_DESCRIPTION ||
    activity.description === ATM_FEE_DESCRIPTION ||
    WITHHOLDING_DESCRIPTION.test(activity.description)
  )
}

function isMatchingPrincipal (deduction: Activity, principal: Activity): boolean {
  if (deduction.date.valueOf() !== principal.date.valueOf() || deduction.currency !== principal.currency) {
    return false
  }
  if (deduction.description === FAST_TRANSFER_FEE_DESCRIPTION) {
    return principal.amount < 0 && BANK_TRANSFER_DESCRIPTION.test(principal.description)
  }
  if (deduction.description === ATM_FEE_DESCRIPTION) {
    return principal.amount < 0 && ATM_WITHDRAWAL_DESCRIPTION.test(principal.description)
  }
  const withholding = WITHHOLDING_DESCRIPTION.exec(deduction.description)
  const interest = INTEREST_DESCRIPTION.exec(principal.description)
  return withholding != null && interest != null && principal.amount > 0 &&
    withholding[1] === interest[1] && Number(withholding[2]) === principal.amount
}

// The card records of the card that an activity names.
export interface ActivityCards {
  // The record matched to the activity by its date.
  matched?: CardRecord
  // The names of all records of the card; they are read when no record is matched.
  names: readonly string[]
}

export function convertTransactions (
  activities: Activity[],
  account: Pick<Account, 'id'>,
  getCards?: (activity: Activity) => ActivityCards | undefined
): ExtendedTransaction[] {
  const conversions: ActivityConversion[] = activities.map(activity => {
    const cards = getCards?.(activity)
    return { activity, transaction: convertTransaction(activity, account, cards?.matched, cards?.names) }
  })
  const deductionIndexes = conversions.flatMap((conversion, index) => isRecognizedDeduction(conversion.activity) ? [index] : [])
  const principalsByDeduction = new Map<number, number[]>()
  const deductionsByPrincipal = new Map<number, number[]>()

  for (const deductionIndex of deductionIndexes) {
    const principalIndexes: number[] = []
    conversions.forEach((conversion, principalIndex) => {
      if (deductionIndex !== principalIndex && isMatchingPrincipal(conversions[deductionIndex].activity, conversion.activity)) {
        principalIndexes.push(principalIndex)
        const matches = deductionsByPrincipal.get(principalIndex) ?? []
        matches.push(deductionIndex)
        deductionsByPrincipal.set(principalIndex, matches)
      }
    })
    principalsByDeduction.set(deductionIndex, principalIndexes)
  }

  const consumedDeductions = new Set<number>()
  for (const [deductionIndex, principalIndexes] of principalsByDeduction) {
    if (principalIndexes.length !== 1) continue
    const principalIndex = principalIndexes[0]
    if (deductionsByPrincipal.get(principalIndex)?.length !== 1) continue
    conversions[principalIndex].transaction.movements[0].fee += conversions[deductionIndex].activity.amount
    consumedDeductions.add(deductionIndex)
  }

  return conversions.filter((conversion, index) => !consumedDeductions.has(index)).map(conversion => conversion.transaction)
}
