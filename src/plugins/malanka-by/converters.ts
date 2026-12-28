import { formatChargingSessionComment, joinCommentParts } from '../../common/evCharging'
import { getBoolean, getNumber, getOptNumber, getOptString, getString } from '../../types/get'
import { AccountOrCard, AccountType, Merchant, Movement, Transaction } from '../../types/zenmoney'
import { WalletHistory } from './models'

const INSTRUMENT = 'BYN'
const MINOR_UNITS = 100
// One merchant for the network, so that Zenmoney does not treat every station as a new one.
const MERCHANT_TITLE = 'Malanka'
// Top-ups the user makes with their own money, from a card or from the Oplati wallet.
const TOP_UP_PAYMENT_TYPES = new Set([3, 15])
const CERTIFICATE_PAYMENT_TYPE = 14
const WALLET_VARIANT = 'BALANCE'

// Codes of the `/payment/transactions/types` dictionary.
const paymentTypeTitles: Record<number, string> = {
  0: 'Не определен',
  1: 'Проверка карты',
  2: 'Возврат проверки карты',
  3: 'Пополнение баланса',
  4: 'Оплата зарядной сессии',
  5: 'Предавторизация средств оплаты сессии',
  6: 'Оплата по предавторизации средств',
  7: 'Отмена предавторизации',
  8: 'Корректировка баланса',
  9: 'Перевод с корпоративного баланса',
  10: 'Перевод на корпоративный баланс',
  11: 'Оплата сертификата',
  12: 'Оплата резервирования',
  13: 'Оплата подписки',
  14: 'Применение сертификата',
  15: 'Пополнение баланса через Оплати',
  16: 'Возврат через Оплати',
  17: 'Отмена резервирования коннектора',
  18: 'Оплата за использование коннектора',
  19: 'Отмена штрафа за простой',
  20: 'Перенос баланса'
}

// Names of the `/payment/history/pay-variants` dictionary.
const paymentVariantTitles: Record<string, string> = {
  BANK_CARD: 'Банковская карта',
  BANK_TRANSFER: 'Банковский перевод',
  SUBSCRIPTION: 'Подписка'
}

interface Payment {
  id: string
  paymentType: number
  paymentVariant: number
  amount: number
  /** `true` credits the wallet (top-ups, cancelled fines), `false` charges it. */
  debit: boolean
  time: Date
  sessionId?: string
  reason?: string
}

interface ChargingSession {
  paymentId: string
  locationName?: string
  city?: string
  street?: string
  house?: string
  startTime?: Date
  energy?: number
  bill?: number
  discount?: number
  spentTime?: number
  deviceNumber?: string
  connectorType?: string
  connectorAmperageType?: string
}

function parseDate (value: string, context: string): Date {
  const date = new Date(value)
  console.assert(!Number.isNaN(date.getTime()), `Invalid Malanka ${context}`, value)
  return date
}

function getFiniteNumber (record: unknown, key: string): number {
  const value = getNumber(record, key)
  console.assert(Number.isFinite(value), `Malanka ${key} must be finite`, record)
  return value
}

function getOptFiniteNumber (record: unknown, key: string): number | undefined {
  const value = getOptNumber(record, key)
  console.assert(value === undefined || Number.isFinite(value), `Malanka ${key} must be finite`, record)
  return value
}

function getOptText (record: unknown, key: string): string | undefined {
  const value = getOptString(record, key) ?? getOptNumber(record, key)?.toString()
  return value === undefined || value.trim() === '' ? undefined : value.trim()
}

function parsePayment (record: unknown): Payment {
  return {
    id: getString(record, 'id'),
    paymentType: getFiniteNumber(record, 'paymentType'),
    paymentVariant: getFiniteNumber(record, 'paymentVariant'),
    amount: getFiniteNumber(record, 'amount'),
    debit: getBoolean(record, 'debit'),
    time: parseDate(getString(record, 'time'), 'payment time'),
    sessionId: getOptText(record, 'sessionId'),
    reason: getOptText(record, 'reason')
  }
}

function parseChargingSession (record: unknown): ChargingSession | undefined {
  const paymentId = getOptText(record, 'paymentId')
  if (paymentId === undefined) {
    // An unpaid session has no wallet payment to describe.
    return undefined
  }
  const startTime = getOptString(record, 'startTime')
  return {
    paymentId,
    locationName: getOptText(record, 'locationName'),
    city: getOptText(record, 'city'),
    street: getOptText(record, 'street'),
    house: getOptText(record, 'house'),
    startTime: startTime === undefined ? undefined : parseDate(startTime, 'session start'),
    energy: getOptFiniteNumber(record, 'energy'),
    bill: getOptFiniteNumber(record, 'bill'),
    discount: getOptFiniteNumber(record, 'discount'),
    spentTime: getOptFiniteNumber(record, 'spentTime'),
    deviceNumber: getOptText(record, 'deviceNumber'),
    connectorType: getOptText(record, 'connectorType'),
    connectorAmperageType: getOptText(record, 'connectorAmperageType')
  }
}

function parseDictionary (value: unknown, name: string): Record<string, string> {
  console.assert(value !== null && typeof value === 'object' && !Array.isArray(value), `Malanka ${name} must be an object`, value)
  const result: Record<string, string> = {}
  for (const [key, title] of Object.entries(value as Record<string, unknown>)) {
    if (typeof title === 'string') {
      result[key] = title
    }
  }
  return result
}

function joinDefined (parts: Array<string | undefined>, separator: string): string | undefined {
  const values = parts.filter((part): part is string => part !== undefined)
  return values.length > 0 ? values.join(separator) : undefined
}

function money (minorUnits: number): number {
  return minorUnits / MINOR_UNITS
}

function isWalletPayment (payment: Payment, session: ChargingSession | undefined, variants: Record<string, string>): boolean {
  // Top-ups, refunds and corrections in the user's favour always change the wallet balance.
  if (payment.debit) {
    return true
  }
  // Fines, subscriptions and corrections unrelated to a charging session are taken from the wallet.
  if (session === undefined && payment.sessionId === undefined) {
    return true
  }
  // A session is paid from the wallet or directly by card; the bank imports card payments.
  const variant = variants[String(payment.paymentVariant)]
  console.assert(variant !== undefined, 'Unknown Malanka payment variant of a session payment', { id: payment.id, paymentVariant: payment.paymentVariant })
  return variant === WALLET_VARIANT
}

/**
 * City without the settlement mark and the station owner, `г. Гомель, (РУП "…")` as `Гомель`.
 * When the field holds only the owner, the city is in the street, `АЗС №20, г. Гомель, ул. Хатаевича`.
 */
function getCity (session: ChargingSession | undefined): string | null {
  const city = session?.city?.replace(/\s*,?\s*\(РУП [^)]*\)$/, '').replace(/^г\.\s*/, '').trim() ?? ''
  return city !== '' ? city : session?.street?.match(/(?:^|,\s*)г\.\s*([^,]+)/)?.[1].trim() ?? null
}

/** Station names often consist of the address, `ул. Свиридова, 99 (Promservice)`. */
function isAddressInName ({ locationName, street, house }: ChargingSession): boolean {
  if (locationName === undefined || street === undefined || house === undefined) {
    return false
  }
  const streetName = street.replace(/^(ул|пл)\.\s*/i, '').toLowerCase()
  return locationName.toLowerCase().includes(streetName) && locationName.split(/\D+/).includes(house)
}

/** Station name with the address it does not already contain. */
function describeStation (session: ChargingSession): string | undefined {
  const address = isAddressInName(session) ? undefined : joinDefined([session.street, session.house], ', ')
  return joinDefined([session.locationName, address], ' · ')
}

function makeMerchant (payment: Payment, session: ChargingSession | undefined): Merchant | null {
  if (TOP_UP_PAYMENT_TYPES.has(payment.paymentType)) {
    // The user moves their own money to the wallet; there is no counterparty.
    return null
  }
  return {
    title: MERCHANT_TITLE,
    city: getCity(session),
    country: null,
    mcc: null,
    location: null
  }
}

function makeMovements (payment: Payment, accountId: string): [Movement] | [Movement, Movement] {
  const sum = money(payment.debit ? payment.amount : -payment.amount)
  const movement: Movement = { id: payment.id, account: { id: accountId }, invoice: null, sum, fee: 0 }
  if (!TOP_UP_PAYMENT_TYPES.has(payment.paymentType)) {
    return [movement]
  }
  // The record does not identify the card or the Oplati wallet.
  return [movement, {
    id: null,
    account: { type: null, instrument: INSTRUMENT, company: null, syncIds: null },
    invoice: null,
    sum: -sum,
    fee: 0
  }]
}

function makeSessionComment (payment: Payment, session: ChargingSession): string {
  const discount = session.discount ?? 0
  const price = (session.bill ?? payment.amount) + discount
  const startedAt = session.startTime
  return formatChargingSessionComment({
    energyKwh: session.energy,
    pricePerKwh: session.energy !== undefined && session.energy > 0 ? money(price) / session.energy : undefined,
    discount: money(discount),
    durationSeconds: session.spentTime,
    startedAt,
    endedAt: startedAt !== undefined && session.spentTime !== undefined ? new Date(startedAt.getTime() + session.spentTime * 1000) : undefined,
    station: session.deviceNumber === undefined ? undefined : `станция №${session.deviceNumber}`,
    address: describeStation(session),
    connector: joinDefined([session.connectorType, session.connectorAmperageType], ' ')
  }, INSTRUMENT)
}

function makeComment (
  payment: Payment,
  session: ChargingSession | undefined,
  paymentTypes: Record<string, string>,
  variants: Record<string, string>
): string | null {
  const isCertificateReason = payment.paymentType === CERTIFICATE_PAYMENT_TYPE && payment.reason?.toUpperCase() === 'CERTIFICATE'
  const reason = isCertificateReason ? undefined : payment.reason
  if (session !== undefined) {
    return joinCommentParts([makeSessionComment(payment, session), reason])
  }
  const variant = variants[String(payment.paymentVariant)]
  return joinCommentParts([
    paymentTypeTitles[payment.paymentType] ??
      paymentTypes[String(payment.paymentType)] ??
      `Операция ${payment.paymentType}`,
    variant === undefined || variant === WALLET_VARIANT ? undefined : paymentVariantTitles[variant] ?? variant,
    reason
  ])
}

function getAccountId (userId: string): string {
  return `malanka-by:${userId}`
}

export function convertAccount (userId: string, balanceResponse: unknown): AccountOrCard {
  return {
    id: getAccountId(userId),
    type: AccountType.checking,
    title: 'Кошелёк Malanka',
    instrument: INSTRUMENT,
    balance: money(getFiniteNumber(balanceResponse, 'balance')),
    syncIds: [userId]
  }
}

export function convertTransactions (history: WalletHistory, accountId: string): Transaction[] {
  const paymentTypes = parseDictionary(history.paymentTypes, 'payment types')
  const variants = parseDictionary(history.paymentVariants, 'payment variants')
  const sessionsByPaymentId = new Map<string, ChargingSession>()
  for (const record of history.chargingSessions) {
    const session = parseChargingSession(record)
    if (session !== undefined) {
      sessionsByPaymentId.set(session.paymentId, session)
    }
  }

  const transactions: Transaction[] = []
  for (const record of history.payments) {
    const payment = parsePayment(record)
    const session = sessionsByPaymentId.get(payment.id)
    // Zenmoney cannot store a zero-sum transaction.
    if (payment.amount === 0 || !isWalletPayment(payment, session, variants)) {
      continue
    }
    transactions.push({
      hold: false,
      date: payment.time,
      movements: makeMovements(payment, accountId),
      merchant: makeMerchant(payment, session),
      comment: makeComment(payment, session, paymentTypes, variants)
    })
  }
  return transactions
}
