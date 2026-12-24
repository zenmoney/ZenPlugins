import { formatChargingSessionComment, joinCommentParts } from '../../common/evCharging'
import { getArray, getNumber, getOptArray, getOptNumber, getOptString, getString } from '../../types/get'
import { AccountOrCard, AccountType, Merchant, Movement, Transaction } from '../../types/zenmoney'
import { MAX_SESSION_DELAY_MS, Wallet, WalletHistory } from './models'

const INSTRUMENT = 'BYN'
const WALLET_CARD_TYPE = 'Balance'
// One merchant per network, so that Zenmoney does not treat every station as a new one.
const CHARGING_MERCHANT_TITLE = 'Malanka'
const FUEL_MERCHANT_TITLE = 'Белоруснефть'

// Whether an order in this status has moved money; the names come from the web client.
// `Payed` and `Completing` orders still hold the requested amount.
const orderStatuses: Record<string, 'none' | 'hold' | 'settled'> = {
  Opened: 'none',
  PendingPay: 'none',
  Payed: 'hold',
  Completing: 'hold',
  Completed: 'settled',
  Canceling: 'none',
  PendingCancelBankAuth: 'none',
  Canceled: 'none'
}

interface Product {
  description: string
  count: number
  price: number
  discount: number
}

interface Order {
  id: string
  processType: string
  status: string
  date: Date
  sum: number
  /** Requested amount: the hold of a purchase, or the whole amount of a balance correction. */
  sumRequired: number
  paymentCardType: string
  paymentCardMask?: string
  products: Product[]
  record: unknown
}

interface ChargingSession {
  locationName?: string
  city?: string
  street?: string
  house?: string
  startTime: Date
  energy?: number
  /** In kopecks, unlike the order amounts. */
  bill?: number
  spentTime?: number
  deviceNumber?: string
  connectorType?: string
  connectorAmperageType?: string
}

function getFiniteNumber (record: unknown, key: string): number {
  const value = getNumber(record, key)
  console.assert(Number.isFinite(value), `Belorusneft ${key} must be finite`, record)
  return value
}

function getDate (record: unknown, key: string): Date {
  const date = new Date(getString(record, key))
  console.assert(!Number.isNaN(date.getTime()), `Invalid Belorusneft ${key}`, record)
  return date
}

function getOptText (record: unknown, key: string): string | undefined {
  const value = getOptString(record, key) ?? getOptNumber(record, key)?.toString()
  return value === undefined || value.trim() === '' ? undefined : value.trim()
}

function parseOrder (record: unknown): Order {
  const instrument = getString(record, 'currency.codeSymbolic')
  console.assert(instrument === INSTRUMENT, 'Unexpected Belorusneft order currency', { instrument })
  return {
    id: getString(record, 'id'),
    processType: getString(record, 'processType'),
    status: getString(record, 'status'),
    date: getDate(record, 'dateTime'),
    sum: getFiniteNumber(record, 'sum'),
    sumRequired: getFiniteNumber(record, 'sumRequired'),
    paymentCardType: getString(record, 'paymentCardType'),
    paymentCardMask: getOptText(record, 'paymentCardCodeMasked'),
    products: getArray(record, 'products').map(product => ({
      description: getString(product, 'description'),
      count: getFiniteNumber(product, 'count'),
      price: getFiniteNumber(product, 'price'),
      discount: getFiniteNumber(product, 'sumDiscount')
    })),
    record
  }
}

function parseChargingSession (record: unknown): ChargingSession {
  return {
    locationName: getOptText(record, 'locationName'),
    city: getOptText(record, 'city'),
    street: getOptText(record, 'street'),
    house: getOptText(record, 'house'),
    startTime: getDate(record, 'startTime'),
    energy: getOptNumber(record, 'energy'),
    bill: getOptNumber(record, 'bill'),
    spentTime: getOptNumber(record, 'spentTime'),
    deviceNumber: getOptText(record, 'deviceNumber'),
    connectorType: getOptText(record, 'connectorType'),
    connectorAmperageType: getOptText(record, 'connectorAmperageType')
  }
}

function getParameter (order: Order, key: string): unknown {
  const parameters = getOptArray(order.record, 'parameters') as Array<{ key?: unknown, value?: unknown } | null> | undefined
  return parameters?.find(parameter => parameter?.key === key)?.value
}

/** Signed change of the wallet balance, or `undefined` when the order does not touch the wallet. */
function getWalletAmount (order: Order, isHold: boolean): number | undefined {
  const amount = isHold && order.sum === 0 ? order.sumRequired : order.sum
  switch (order.processType) {
    case 'TopUp':
      return amount
    case 'Correction': {
      const correctionType = getParameter(order, 'CorrectionType')
      console.assert(correctionType === 'Credit', 'Unknown Belorusneft balance correction', { id: order.id, correctionType })
      // `sum` stays zero for corrections.
      return order.sumRequired
    }
    case 'Fuel':
    case 'Goods':
    case 'GoodsEvc':
      // The bank imports the purchases paid by a card.
      return order.paymentCardType === WALLET_CARD_TYPE ? -amount : undefined
    case 'LinkPaymentCard':
      return undefined
    default:
      console.assert(false, 'Unknown Belorusneft order type', { id: order.id, processType: order.processType })
  }
}

/** Orders and sessions share no identifier: the amount, the energy and the start time have to agree. */
function findChargingSession (order: Order, sessions: ChargingSession[]): ChargingSession | undefined {
  const energy = order.products[0]?.count
  return sessions.find(session => {
    const delay = session.startTime.getTime() - order.date.getTime()
    return session.bill === Math.round(order.sum * 100) && session.energy === energy && Math.abs(delay) <= MAX_SESSION_DELAY_MS
  })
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

function joinDefined (parts: Array<string | undefined>, separator: string): string | undefined {
  const values = parts.filter((part): part is string => part !== undefined)
  return values.length > 0 ? values.join(separator) : undefined
}

/** Station name with the address it does not already contain. */
function describeStation (session: ChargingSession): string | undefined {
  const address = isAddressInName(session) ? undefined : joinDefined([session.street, session.house], ', ')
  return joinDefined([session.locationName, address], ' · ')
}

function makeMerchant (title: string, city: string | null): Merchant {
  return { title, city, country: null, mcc: null, location: null }
}

function describeCharging (order: Order, session: ChargingSession | undefined): Pick<Transaction, 'merchant' | 'comment'> {
  const product = order.products.length === 1 ? order.products[0] : undefined
  const startedAt = session?.startTime
  return {
    merchant: makeMerchant(CHARGING_MERCHANT_TITLE, getCity(session)),
    comment: formatChargingSessionComment({
      energyKwh: product?.count,
      pricePerKwh: product?.price,
      discount: product?.discount,
      durationSeconds: session?.spentTime,
      startedAt,
      endedAt: startedAt !== undefined && session?.spentTime !== undefined ? new Date(startedAt.getTime() + session.spentTime * 1000) : undefined,
      station: session?.deviceNumber === undefined ? undefined : `станция №${session.deviceNumber}`,
      address: session === undefined ? undefined : describeStation(session),
      connector: joinDefined([session?.connectorType, session?.connectorAmperageType], ' ')
    }, INSTRUMENT)
  }
}

function describePurchase (order: Order): Pick<Transaction, 'merchant' | 'comment'> {
  const address = getOptText(order.record, 'azsAddress')
  return {
    merchant: makeMerchant(FUEL_MERCHANT_TITLE, address?.match(/^г\.\s*([^,]+),/)?.[1] ?? null),
    comment: joinCommentParts([...order.products.map(product => product.description), getOptText(order.record, 'azsDescription'), address])
  }
}

function describeOrder (order: Order, sessions: ChargingSession[]): Pick<Transaction, 'merchant' | 'comment'> {
  switch (order.processType) {
    case 'TopUp':
      return { merchant: null, comment: order.paymentCardMask === undefined ? 'Пополнение баланса' : null }
    case 'Correction':
      return {
        merchant: null,
        comment: getParameter(order, 'IsLegacyBalanceTransfer') === true ? 'Перенос баланса из приложения Malanka' : 'Корректировка баланса'
      }
    case 'GoodsEvc':
      return describeCharging(order, findChargingSession(order, sessions))
    default:
      return describePurchase(order)
  }
}

/** The bank card a top-up was paid with, so that Zenmoney can match the bank's own record. */
function makeCardMovement (cardMask: string, sum: number): Movement {
  return {
    id: null,
    account: { type: AccountType.ccard, instrument: INSTRUMENT, company: null, syncIds: [cardMask] },
    invoice: null,
    sum,
    fee: 0
  }
}

export function convertAccount ({ card, balance }: Wallet): AccountOrCard {
  const id = getString(card, 'id')
  return {
    id: `belorusneft-by:${id}`,
    type: AccountType.checking,
    title: 'Кошелёк АЗС + Malanka',
    instrument: INSTRUMENT,
    balance: getFiniteNumber(balance, 'sum'),
    syncIds: [id]
  }
}

export function convertTransactions ({ orders, chargingSessions }: WalletHistory, accountId: string): Transaction[] {
  const sessions = chargingSessions.map(parseChargingSession)
  const transactions: Transaction[] = []
  for (const record of orders) {
    const order = parseOrder(record)
    const state = orderStatuses[order.status]
    console.assert(state !== undefined, 'Unknown Belorusneft order status', { id: order.id, status: order.status })
    const sum = state === 'none' ? undefined : getWalletAmount(order, state === 'hold')
    // A charging that never started completes with a zero amount.
    if (sum === undefined || sum === 0) {
      continue
    }
    const movement: Movement = { id: order.id, account: { id: accountId }, invoice: null, sum, fee: 0 }
    transactions.push({
      hold: state === 'hold',
      date: order.date,
      movements: order.processType === 'TopUp' && order.paymentCardMask !== undefined
        ? [movement, makeCardMovement(order.paymentCardMask, -sum)]
        : [movement],
      ...describeOrder(order, sessions)
    })
  }
  return transactions
}
