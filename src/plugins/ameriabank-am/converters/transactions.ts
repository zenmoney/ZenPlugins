import get from '../../../types/get'
import { Account, Movement, Transaction } from '../../../types/zenmoney'
import { text, number } from '../parse'
import { ExchangeDetails, FlowDirection, OnlineSource } from '../models'

/** Convert settled history with stable movement IDs and verified transfer amounts. */
export function convertTransactions (
  records: readonly unknown[],
  accounts: readonly Account[],
  details: ExchangeDetails,
  fromDate: Date,
  toDate?: Date,
  depositMovements: Readonly<Record<string, string>> = {},
  online: readonly OnlineSource[] = []
): Transaction[] {
  const byId = new Map(accounts.map(account => [account.id, account]))
  const seen = new Map<string, string>()
  const result: Transaction[] = []
  for (const record of records) {
    const id = text(record, 'transactionId')
    const date = new Date(number(record, 'transactionDate'))
    console.assert(Number.isFinite(date.getTime()), 'Invalid MyAmeria transaction date')
    if (date < fromDate || (toDate != null && date > toDate)) continue
    const transaction = convertTransaction(record, id, date, byId, details, online, depositMovements[id])
    const signature = JSON.stringify(transaction)
    const previous = seen.get(id)
    console.assert(previous === undefined || previous === signature, 'Conflicting MyAmeria history identifier')
    if (previous === undefined) {
      seen.set(id, signature)
      result.push(transaction)
    }
  }
  return result
}

/** Card descriptors identify merchants more accurately than processor beneficiary names. */
function transactionMerchant (record: unknown, internal: boolean, type: string, direction: FlowDirection, descriptor: string): Transaction['merchant'] {
  if (internal) return null
  if (type === 'card' && direction === 'EXPENSE') {
    return { fullTitle: descriptor.replace(/^Ք: /, ''), mcc: null, location: null }
  }
  const beneficiary = get(record, 'beneficiaryName')
  if (typeof beneficiary !== 'string' || beneficiary.trim() === '') return null
  return { title: beneficiary.trim(), city: null, country: null, mcc: null, location: null }
}

/** Validated bank fields and account relationships used to build one transaction. */
interface TransactionContext {
  readonly id: string
  readonly record: unknown
  readonly direction: FlowDirection
  readonly debit: Account | undefined
  readonly credit: Account | undefined
  readonly own: Account
  readonly value: number
  readonly sign: number
  readonly invoiceCurrency: string
  readonly invoiceValue: number
  readonly movement: Movement
  readonly type: string
  readonly internal: boolean
  readonly descriptor: string
}

/** Validate settled amounts and resolve the transaction accounts before classification. */
function transactionContext (record: unknown, id: string, byId: ReadonlyMap<string, Account>, depositAccountId?: string): TransactionContext {
  console.assert(text(record, 'status') === 'APPROVED', 'Unsupported MyAmeria transaction status')
  const debit = byId.get(text(record, 'debitAccountNumber'))
  const originalCredit = byId.get(text(record, 'creditAccountNumber'))
  console.assert(depositAccountId === undefined || originalCredit === undefined || originalCredit.id === depositAccountId, 'MyAmeria deposit transfer contradicts a known credit account')
  const credit = depositAccountId === undefined ? originalCredit : byId.get(depositAccountId)
  const direction = effectiveFlowDirection(flowDirection(record), debit, credit)
  const own = direction === 'EXPENSE' ? debit : credit
  console.assert(own !== undefined, 'MyAmeria movement account is missing')
  console.assert(depositAccountId === undefined || credit?.type === 'deposit', 'MyAmeria deposit movement account is missing')
  if (own === undefined) throw new Error('MyAmeria movement account is missing')
  const value = number(record, 'settledAmount.value')
  const currency = text(record, 'settledAmount.currency')
  console.assert(value >= 0 && currency === own.instrument, 'MyAmeria settled amount does not match account currency')
  const sign = direction === 'EXPENSE' ? -1 : 1
  const invoiceCurrency = text(record, 'transactionAmount.currency')
  const invoiceValue = number(record, 'transactionAmount.value')
  console.assert(invoiceValue >= 0, 'Negative MyAmeria original amount')
  const movement = ownMovement(id, own, sign, value, invoiceCurrency, invoiceValue)
  const type = text(record, 'transactionType')
  const internal = debit !== undefined && credit !== undefined && debit.id !== credit.id
  const descriptor = text(record, 'details').trim()
  return {
    id,
    record,
    direction,
    debit,
    credit,
    own,
    value,
    sign,
    invoiceCurrency,
    invoiceValue,
    movement,
    type,
    internal,
    descriptor
  }
}

/** Build one transaction with its movements, merchant and supported purpose. */
function convertTransaction (
  record: unknown,
  id: string,
  date: Date,
  byId: ReadonlyMap<string, Account>,
  details: ExchangeDetails,
  online: readonly OnlineSource[],
  depositAccountId?: string
): Transaction {
  const context = transactionContext(record, id, byId, depositAccountId)
  const { internal, type, direction, descriptor } = context
  const preserveComment = internal || type !== 'card' || direction === 'INCOME'
  return {
    date,
    hold: false,
    movements: transactionMovements(context, details, online),
    merchant: transactionMerchant(record, internal, type, direction, descriptor),
    comment: preserveComment ? descriptor : null
  }
}

/** Select ordinary, internal transfer or external card transfer movements. */
function transactionMovements (context: TransactionContext, details: ExchangeDetails, online: readonly OnlineSource[]): Transaction['movements'] {
  if (context.internal) return internalTransferMovements(context, details, online)
  const { record, type, movement } = context
  const cardTransfer = type === 'card' && text(record, 'details').startsWith('Ք: Քարտից քարտ փոխանցում')
  if (type === 'transfer:to-card' || cardTransfer) return externalTransferMovements(context)
  return [movement]
}

/** Build both own-account movements using verified exchange amounts when currencies differ. */
function internalTransferMovements (context: TransactionContext, details: ExchangeDetails, online: readonly OnlineSource[]): [Movement, Movement] {
  const { id, type, debit, credit, direction, value, sign, movement } = context
  const depositTransfer = credit?.type === 'deposit' && (type === 'deposit:replenishment' || type === 'deposit:capitalization')
  console.assert(type === 'exchange' || type === 'transfer:between-own-accounts' || depositTransfer, 'Unverified MyAmeria internal transfer type')
  if (debit === undefined || credit === undefined) throw new Error('MyAmeria internal transfer account is missing')
  const other = direction === 'EXPENSE' ? credit : debit
  const amount = debit.instrument === credit.instrument
    ? { sum: -sign * value, invoice: null }
    : exchangeCounterpartAmount(details[id], context, other, online)
  const counterpart: Movement = {
    id: `${id}:${other.id}`,
    account: { id: other.id },
    ...amount,
    fee: 0
  }
  return (movement.sum ?? 0) <= (counterpart.sum ?? 0)
    ? [movement, counterpart]
    : [counterpart, movement]
}

/** Pair an own-account movement with the identified external card or account. */
function externalTransferMovements (context: TransactionContext): [Movement, Movement] {
  const { record, direction, credit, debit, movement, invoiceCurrency, invoiceValue, sign } = context
  const counterpart = direction === 'EXPENSE' ? credit : debit
  console.assert(counterpart === undefined, 'MyAmeria transfer counterpart requires confirmed internal movements')
  const maskedCard = get(record, 'cardMaskedNumber')
  const counterpartNumber = text(record, direction === 'EXPENSE' ? 'creditAccountNumber' : 'debitAccountNumber')
  return [movement, {
    id: null,
    account: {
      type: null,
      instrument: invoiceCurrency,
      company: null,
      syncIds: [typeof maskedCard === 'string' ? maskedCard : counterpartNumber]
    },
    sum: -sign * invoiceValue,
    fee: 0,
    invoice: null
  }]
}

/** Build a stable own-account movement and retain an original-currency invoice when needed. */
function ownMovement (
  id: string,
  own: Account,
  sign: number,
  value: number,
  invoiceCurrency: string,
  invoiceValue: number
): Movement {
  return {
    id: `${id}:${own.id}`,
    account: { id: own.id },
    sum: sign * value,
    fee: 0,
    invoice: invoiceCurrency === own.instrument ? null : { sum: sign * invoiceValue, instrument: invoiceCurrency }
  }
}

/** Read the counterpart amount after verifying exchange identity, accounts and currencies. */
function exchangeCounterpartAmount (
  detail: unknown,
  context: TransactionContext,
  other: Account,
  online: readonly OnlineSource[]
): Pick<Movement, 'sum' | 'invoice'> {
  const { id, record, debit, credit, own, direction, value, sign } = context
  if (debit === undefined || credit === undefined) throw new Error('MyAmeria exchange account is missing')
  console.assert(text(detail, 'id') === id && text(detail, 'state') === 'APPROVED', 'Invalid MyAmeria exchange detail')
  const debitId = text(detail, 'debitAccountNumber')
  const creditId = text(detail, 'creditAccountNumber')
  console.assert(debitId === debit.id && creditId === credit.id, 'MyAmeria exchange accounts mismatch')
  const detailValue = number(detail, 'amount.amount')
  const detailCurrency = text(detail, 'amount.currency')
  console.assert(detailValue === value && detailCurrency === own.instrument, 'MyAmeria exchange amount mismatch')
  const document = get(detail, 'document')
  if (Array.isArray(document) && document.length === 0) {
    const posted = settledCardCounterpart(record, direction, other, online)
    // Without the exchange document or a unique card posting, keep the transfer with the debited amount as invoice.
    return posted === undefined ? { sum: null, invoice: { sum: -sign * value, instrument: own.instrument } } : { sum: -sign * posted, invoice: null }
  }
  const path = direction === 'EXPENSE' ? 'document.data.creditAmount' : 'document.data.debitAmount'
  console.assert(text(detail, `${path}.currency`) === other.instrument, 'MyAmeria exchange currency mismatch')
  const counterpartValue = number(detail, `${path}.value`)
  console.assert(counterpartValue >= 0, 'MyAmeria exchange amount mismatch')
  return { sum: -sign * counterpartValue, invoice: null }
}

/** Find the unique settled card posting on the counterpart account at the exchange's exact bank timestamp. */
function settledCardCounterpart (record: unknown, direction: FlowDirection, other: Account, online: readonly OnlineSource[]): number | undefined {
  const accountingType = direction === 'EXPENSE' ? 'CREDIT' : 'DEBIT'
  const time = number(record, 'transactionDate')
  const postings = new Map<string, number>()
  for (const entry of online.filter(source => source.accountId === other.id).flatMap(source => source.entries)) {
    if (text(entry, 'accountingType') !== accountingType || text(entry, 'state') !== 'SETTLED') continue
    if (text(entry, 'amount.currency') !== other.instrument || new Date(text(entry, 'operationDate')).getTime() !== time) continue
    const amount = number(entry, 'amount.amount')
    const key = `${text(entry, 'id')}:${text(entry, 'operationDate')}`
    console.assert(amount >= 0 && (postings.get(key) ?? amount) === amount, 'Invalid MyAmeria exchange card posting')
    postings.set(key, amount)
  }
  return postings.size === 1 ? [...postings.values()][0] : undefined
}

/** Select the effective flow direction when one side is closed and omitted from the account graph. */
function effectiveFlowDirection (
  flowDirection: FlowDirection,
  debit: Account | undefined,
  credit: Account | undefined
): FlowDirection {
  if (debit !== undefined && credit !== undefined) return flowDirection
  if (debit !== undefined) return 'EXPENSE'
  if (credit !== undefined) return 'INCOME'
  return flowDirection
}

/** Narrow the observed flow direction before choosing signs and account sides. */
function flowDirection (record: unknown): FlowDirection {
  const direction = text(record, 'flowDirection')
  console.assert(direction === 'EXPENSE' || direction === 'INCOME', 'Unknown MyAmeria flow direction')
  if (direction !== 'EXPENSE' && direction !== 'INCOME') throw new Error('Unknown MyAmeria flow direction')
  return direction
}
