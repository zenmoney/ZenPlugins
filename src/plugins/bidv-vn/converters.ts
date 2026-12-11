import { getArray, getString } from '../../types/get'
import { AccountOrCard, AccountReferenceByData, AccountType, Transaction } from '../../types/zenmoney'
import { AccountPlan } from './models'

/** Parse an unsigned BIDV amount such as `22000000`. */
function parseAmount (value: string): number {
  console.assert(/^\d+(\.\d+)?$/.test(value), 'Unexpected BIDV amount format', { value })
  return Number(value)
}

/**
 * Convert current accounts (`accType` D) and add the debit cards linked to them. Other account types have not
 * been observed, so they are skipped with a warning instead of guessing their shape.
 */
export function convertAccounts (response: unknown, cardDetails: unknown[]): AccountPlan[] {
  const plans: AccountPlan[] = []
  for (const raw of getArray(response, 'accList')) {
    const accType = getString(raw, 'accType')
    if (accType !== 'D') {
      console.warn('BIDV account type is not supported and skipped', { accType })
      continue
    }
    const accNo = getString(raw, 'accNo')
    plans.push({
      account: {
        id: accNo,
        type: AccountType.checking,
        title: accNo,
        instrument: getString(raw, 'ccy'),
        syncIds: [accNo],
        balance: parseAmount(getString(raw, 'balanceAval'))
      },
      fetchParams: { accNo, accType },
      holderName: getString(raw, 'accName')
    })
  }
  linkCards(plans, cardDetails)
  return plans
}

/**
 * Add each card number, as the bank masks it, to the account the card details name as its primary account:
 * card purchases are posted to that account. The order does not depend on the order of the card list.
 */
function linkCards (plans: AccountPlan[], cardDetails: unknown[]): void {
  const cardsByAccount = new Map<string, string[]>()
  for (const detail of cardDetails) {
    const cardNumber = getString(detail, 'cardNoDisplay')
    const primary = getArray(detail, 'listAcc').filter(link => getString(link, 'isPrimary') === 'Y')
    console.assert(primary.length === 1, 'BIDV card has no single primary account', { cardNumber, primary: primary.length })
    const accNo = getString(primary[0], 'acctNumber')
    if (!plans.some(plan => plan.fetchParams.accNo === accNo)) {
      console.warn('BIDV card is linked to an account that is not imported', { cardNumber })
      continue
    }
    cardsByAccount.set(accNo, [...cardsByAccount.get(accNo) ?? [], cardNumber])
  }
  for (const plan of plans) {
    const cards = [...new Set(cardsByAccount.get(plan.fetchParams.accNo) ?? [])].sort()
    plan.account.syncIds = [plan.fetchParams.accNo, ...cards]
  }
}

/** Moment in the bank's local wall-clock time; the API gives no zone. */
function localDate (year: string, month: string, day: string, hours: string, minutes: string, seconds: string): Date {
  return new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes), Number(seconds))
}

function postingDate (raw: unknown): Date {
  const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(getString(raw, 'txnDate'))
  const time = /^(\d{2}):(\d{2}):(\d{2})$/.exec(getString(raw, 'txnTime'))
  if (date === null || time === null) throw new Error(`Unexpected BIDV transaction date ${getString(raw, 'txnDate')} ${getString(raw, 'txnTime')}`)
  return localDate(date[3], date[2], date[1], time[1], time[2], time[3])
}

function nameWords (name: string): string {
  return name.toUpperCase().split(/[^A-Z]+/).filter(word => word !== '').sort().join(' ')
}

/**
 * Remove the default transfer note `<holder name> Transfer` that the BIDV app puts before a customer's own text
 * (`TRAN BINH Transfer wife` was sent with the note `wife`); return null when nothing else remains.
 */
function noteText (text: string, holderName: string): string | null {
  const defaultNote = `${holderName} Transfer`
  const note = text === defaultNote ? '' : text.startsWith(defaultNote + ' ') ? text.slice(defaultNote.length + 1) : text
  const trimmed = note.replace(/\s+/g, ' ').trim()
  return trimmed === '' ? null : trimmed
}

/** Card operation: `<kind>-<masked PAN>-<transaction no>-<auth code>-<YYYY-MM-DD HH:mm:ss>-<merchant>`; the moment is the purchase time. */
const cardOperation = /^Retail-\d{6}\*{6}\d{4}-\d+-\d+-(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})-(.+)$/
/** Outgoing interbank transfer from the app: `MB-TKThe <account>_<NAME>, tai <bank>. ND <note> -CTLNHIDO<reference>`. */
const outgoingInterbank = /^MB-TKThe ([^_]+)_(.+?), tai (.+?)\. ND (.*?) -CTLNHIDO\d+$/
/** Incoming interbank transfer: `TKThe :<sender account>, tai <bank>. <note> -CTLNHIDI<reference>-1/1-CRE-002` or with a Napas reference. */
const incomingInterbank = /^TKThe :(\S+), tai (.+?)\. (.*?)\s*-(?:CTLNHIDI\d+-\d+\/\d+-CRE-\d+|0200\d{20}[0-9A-Za-z]+)$/
/** Outgoing Napas/QR transfer: `SMB-TkThe :<account>, tai <bank code>. <note>-0200<route><MMDDHHmmss><YYYY><reference>`. */
const outgoingNapas = /^SMB-TkThe :(\S+), tai (\S+)\. (.*?)-0200\d{20}[0-9A-Za-z]+$/
/** Transfer inside BIDV: `<account> <text>`; outgoing rows name the recipient account, incoming rows the customer's own. */
const internalTransfer = /^(\d{9,14}) (.+)$/

/**
 * Convert the history rows of one account. Rows that share `refNo` are one operation: a card purchase
 * is posted as the purchase amount and a separate conversion fee with the same reference and remark,
 * and is imported as a single expense of their sum.
 */
export function convertTransactions (rows: unknown[], account: AccountOrCard, holderName: string): Transaction[] {
  const groups = new Map<string, unknown[]>()
  for (const raw of rows) {
    const refNo = getString(raw, 'refNo')
    groups.set(refNo, [...groups.get(refNo) ?? [], raw])
  }
  return [...groups.entries()].map(([refNo, group]) => convertOperation(refNo, group, account, holderName))
}

function convertOperation (refNo: string, rows: unknown[], account: AccountOrCard, holderName: string): Transaction {
  const raw = rows[0]
  const sign = getString(raw, 'txnType')
  const remark = getString(raw, 'txnRemark')
  console.assert(sign === '+' || sign === '-', 'Unexpected BIDV transaction direction', { sign })
  for (const row of rows) {
    console.assert(getString(row, 'txnType') === sign && getString(row, 'txnRemark') === remark && getString(row, 'txnDate') === getString(raw, 'txnDate'),
      'BIDV rows with one reference differ', { refNo })
    console.assert(getString(row, 'ccy') === account.instrument, 'BIDV transaction currency differs from account currency', { ccy: getString(row, 'ccy') })
  }
  const sum = (sign === '-' ? -1 : 1) * rows.reduce((total: number, row) => total + parseAmount(getString(row, 'amount')), 0)
  const transaction: Transaction = {
    hold: false,
    date: postingDate(raw),
    movements: [{ id: refNo, account: { id: account.id }, invoice: null, sum, fee: 0 }],
    merchant: null,
    comment: null
  }

  const card = cardOperation.exec(remark)
  if (card !== null) {
    const [, year, month, day, hours, minutes, seconds, title] = card
    transaction.date = localDate(year, month, day, hours, minutes, seconds)
    transaction.merchant = { title: title.trim(), city: null, country: null, mcc: null, location: null }
    return transaction
  }

  const outgoing = sign === '-' ? outgoingInterbank.exec(remark) : null
  if (outgoing !== null) {
    const [, counterpartAccount, name, , note] = outgoing
    transaction.comment = noteText(note, holderName)
    transaction.merchant = { title: name.trim(), city: null, country: null, mcc: null, location: null }
    // A recipient holder with the customer's name is the customer's own account at another bank.
    if (nameWords(name) === nameWords(holderName)) {
      const counterpart: AccountReferenceByData = { type: null, instrument: account.instrument, company: null, syncIds: [counterpartAccount] }
      transaction.movements.push({ id: null, account: counterpart, invoice: null, sum: -sum, fee: 0 })
    }
    return transaction
  }

  const incoming = sign === '+' ? incomingInterbank.exec(remark) : null
  if (incoming !== null) {
    transaction.comment = noteText(incoming[3], holderName)
    return transaction
  }

  const napas = sign === '-' ? outgoingNapas.exec(remark) : null
  if (napas !== null) {
    // The remark names only the recipient account (or QR merchant id), as for transfers inside BIDV.
    transaction.merchant = { title: napas[1], city: null, country: null, mcc: null, location: null }
    transaction.comment = noteText(napas[3], holderName)
    return transaction
  }

  const internal = internalTransfer.exec(remark)
  if (internal !== null) {
    const [, number, text] = internal
    if (sign === '-') {
      transaction.merchant = { title: number, city: null, country: null, mcc: null, location: null }
      transaction.comment = noteText(text, holderName)
      return transaction
    }
    if (number === account.id) {
      transaction.comment = noteText(text, holderName)
      return transaction
    }
  }

  transaction.comment = noteText(remark, holderName)
  return transaction
}
