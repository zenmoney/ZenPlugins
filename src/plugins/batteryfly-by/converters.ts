import { formatChargingSessionComment, joinCommentParts } from '../../common/evCharging'
import { getArray, getNumber, getOptNumber, getOptString, getString } from '../../types/get'
import { AccountOrCard, AccountType, Merchant, Movement, Transaction } from '../../types/zenmoney'

const INSTRUMENT = 'BYN'
const MERCHANT_TITLE = 'BatteryFly'
const CARD_TOP_UP_SUBTYPE = 'TOPUP'

// History types and subtypes of the web client (`paymentHistoryPage`, chunk 46).
const WALLET_TYPE = 'ACCOUNT_PAYMENT'
// PowerBank kilowatts are not imported until Zenmoney confirms a kWh instrument: an account in an
// unknown instrument fails the whole synchronization (see the native BNB account in bscscan).
const POWER_BANK_TYPE = 'KW_ACCOUNT_PAYMENT'

const walletOperationTitles: Record<string, string> = {
  MANUAL_TOPUP: 'Ручное пополнение',
  TOPUP: 'Пополнение банковской картой',
  PROMISED: 'Обещанный платёж',
  REFUND_DOWNTIME: 'Возврат за простой',
  WITHDRAW: 'Списание за зарядку',
  WITHDRAW_DOWNTIME: 'Списание за простой',
  MANUAL_WITHDRAW: 'Ручное списание',
  WITHDRAW_PROMISED: 'Погашение обещанного платежа'
}

interface Payment {
  id: string
  created: Date
  /** Signed change of the balance: the web client shows positive values with a plus. */
  balanceAmount: number
  subtype?: string
  transactionId?: string
  description?: string
}

interface ChargingSession {
  id: string
  startTime?: Date
  stopTime?: Date
  finalPrice?: number
  finalAmount?: number
  /** Minutes, as shown by the web client. */
  duration?: number
  stationAddress?: string
  businessStationId?: string
  connectorType?: string
}

/**
 * Timestamps without a zone are UTC: read as local time, charging sessions appeared three hours
 * early on a real account (2026-08-24).
 */
function parseDate (value: string, context: string): Date {
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`)
  console.assert(!Number.isNaN(date.getTime()), `Invalid BatteryFly ${context}`, value)
  return date
}

function getOptText (record: unknown, key: string): string | undefined {
  const value = getOptString(record, key) ?? getOptNumber(record, key)?.toString()
  return value === undefined || value.trim() === '' ? undefined : value.trim()
}

function getOptFiniteNumber (record: unknown, key: string): number | undefined {
  const value = getOptNumber(record, key)
  console.assert(value === undefined || Number.isFinite(value), `BatteryFly ${key} must be finite`, record)
  return value
}

function parsePayment (record: unknown): Payment {
  const id = getOptText(record, 'id')
  const balanceAmount = getNumber(record, 'balanceAmount')
  console.assert(id !== undefined && Number.isFinite(balanceAmount), 'BatteryFly history item has no id or a finite balanceAmount', record)
  return {
    id: id as string,
    created: parseDate(getString(record, 'created'), 'history date'),
    balanceAmount,
    subtype: getOptText(record, 'subtype')?.toUpperCase(),
    transactionId: getOptText(record, 'transactionId'),
    description: getOptText(record, 'description')
  }
}

function parseChargingSession (record: unknown): ChargingSession {
  const id = getOptText(record, 'id')
  console.assert(id !== undefined, 'BatteryFly charging session has no id', record)
  // The record is created before the charging starts.
  const startTime = getOptString(record, 'startTime') ?? getOptString(record, 'created')
  const stopTime = getOptString(record, 'stopTime')
  return {
    id: id as string,
    startTime: startTime === undefined ? undefined : parseDate(startTime, 'session start'),
    stopTime: stopTime === undefined ? undefined : parseDate(stopTime, 'session stop'),
    finalPrice: getOptFiniteNumber(record, 'finalPrice'),
    finalAmount: getOptFiniteNumber(record, 'finalAmount'),
    duration: getOptFiniteNumber(record, 'duration'),
    stationAddress: getOptText(record, 'stationAddress'),
    businessStationId: getOptText(record, 'businessStationId'),
    connectorType: getOptText(record, 'connectorType')
  }
}

export function convertAccount (paymentMethods: unknown): AccountOrCard {
  const personal = getArray(paymentMethods, 'accountList').find(account => getOptString(account, 'type')?.toLowerCase() === 'personal')
  console.assert(personal !== undefined, 'BatteryFly returned no personal account', { types: getArray(paymentMethods, 'accountList').map(account => getOptString(account, 'type')) })
  const walletId = getOptText(personal, 'id')
  const balance = getNumber(personal, 'amount')
  console.assert(walletId !== undefined && Number.isFinite(balance), 'BatteryFly personal account has no id or amount', { hasId: walletId !== undefined, balance })
  return {
    id: `batteryfly-by:${walletId as string}`,
    type: AccountType.checking,
    title: 'BatteryFly Кошелёк',
    instrument: INSTRUMENT,
    balance,
    syncIds: [walletId as string]
  }
}

function makeMerchant (payment: Payment, session: ChargingSession | undefined): Merchant | null {
  if (payment.subtype === CARD_TOP_UP_SUBTYPE) {
    // The user tops the wallet up from a card; there is no counterparty.
    return null
  }
  // Station addresses start with the city, `г. Минск, улица Натуралистов, 3`.
  const city = session?.stationAddress?.match(/^г\.\s*([^,]+),/)?.[1] ?? null
  return { title: MERCHANT_TITLE, city, country: null, mcc: null, location: null }
}

function makeMovements (payment: Payment, accountId: string): [Movement] | [Movement, Movement] {
  const movement: Movement = { id: payment.id, account: { id: accountId }, invoice: null, sum: payment.balanceAmount, fee: 0 }
  if (payment.subtype !== CARD_TOP_UP_SUBTYPE) {
    return [movement]
  }
  // The record does not identify the bank card.
  return [movement, {
    id: null,
    account: { type: AccountType.ccard, instrument: INSTRUMENT, company: null, syncIds: null },
    invoice: null,
    sum: -payment.balanceAmount,
    fee: 0
  }]
}

function makeSessionComment (session: ChargingSession): string {
  const durationSeconds = session.duration === undefined ? undefined : session.duration * 60
  const startedAt = session.startTime
  return formatChargingSessionComment({
    energyKwh: session.finalAmount,
    pricePerKwh: session.finalPrice !== undefined && session.finalPrice > 0 && session.finalAmount !== undefined && session.finalAmount > 0
      ? session.finalPrice / session.finalAmount
      : undefined,
    durationSeconds,
    startedAt,
    endedAt: session.stopTime ?? (startedAt !== undefined && durationSeconds !== undefined ? new Date(startedAt.getTime() + durationSeconds * 1000) : undefined),
    station: session.businessStationId === undefined ? undefined : `станция #${session.businessStationId}`,
    address: session.stationAddress,
    connector: session.connectorType
  }, INSTRUMENT)
}

function makeComment (payment: Payment, session: ChargingSession | undefined): string | null {
  const operation = session !== undefined
    ? makeSessionComment(session)
    : payment.subtype === undefined
      ? 'Операция с балансом'
      : walletOperationTitles[payment.subtype] ?? payment.subtype
  const isDuplicate = payment.description !== undefined && operation.toLowerCase().includes(payment.description.toLowerCase())
  return joinCommentParts([operation, isDuplicate ? undefined : payment.description])
}

export function convertTransactions (payments: unknown[], sessions: unknown[], accountId: string): Transaction[] {
  const sessionsById = new Map(sessions.map(parseChargingSession).map(session => [session.id, session]))
  const transactions: Transaction[] = []
  for (const record of payments) {
    const type = getString(record, 'type')
    if (type === POWER_BANK_TYPE) {
      continue
    }
    console.assert(type === WALLET_TYPE, 'Unsupported BatteryFly history type', { id: getOptText(record, 'id'), type })
    const payment = parsePayment(record)
    // Zenmoney cannot store a zero-sum transaction.
    if (payment.balanceAmount === 0) {
      continue
    }
    const session = payment.transactionId === undefined ? undefined : sessionsById.get(payment.transactionId)
    transactions.push({
      hold: false,
      date: payment.created,
      movements: makeMovements(payment, accountId),
      merchant: makeMerchant(payment, session),
      comment: makeComment(payment, session)
    })
  }
  return transactions
}
