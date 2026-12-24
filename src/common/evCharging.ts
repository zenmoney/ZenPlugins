import { formatCommentDateTime, isValidDate } from './dateUtils'

// Russian comment text shared by EV charging network plugins, so every network
// describes its operations with the same parts in the same order.

/** A completed charging session, already converted by the plugin from its network's records. */
export interface ChargingSessionDetails {
  energyKwh?: number
  /** Price of one kWh in the transaction instrument. */
  pricePerKwh?: number
  /** Discount in the transaction instrument, as a positive amount. */
  discount?: number
  durationSeconds?: number
  startedAt?: Date
  endedAt?: Date
  /** Station or charger identification that is not part of the merchant. */
  station?: string
  /** Station address that is not part of the merchant. */
  address?: string
  connector?: string
}

const SEPARATOR = ' · '

function assertFinite (value: number | undefined, name: string): void {
  console.assert(value === undefined || Number.isFinite(value), `${name} must be a finite number`, value)
}

/** Join nonblank comment parts with the shared separator; `null` when nothing remains. */
export function joinCommentParts (parts: ReadonlyArray<string | null | undefined>): string | null {
  const values = parts.map(part => part?.trim() ?? '').filter(part => part !== '')
  return values.length > 0 ? values.join(SEPARATOR) : null
}

function formatQuantity (value: number): string {
  return value.toFixed(3).replace(/\.?0+$/, '')
}

export function formatChargingDuration (seconds: number): string {
  assertFinite(seconds, 'Charging duration')
  const totalSeconds = Math.max(0, Math.round(seconds))
  if (totalSeconds < 60) {
    return `${totalSeconds} сек`
  }
  const totalMinutes = Math.round(totalSeconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) {
    return `${minutes} мин`
  }
  return minutes === 0 ? `${hours} ч` : `${hours} ч ${minutes} мин`
}

/** Local time of the session, `2026-08-02 12:30–13:05`; the end date is repeated only when it differs. */
export function formatChargingPeriod (startedAt: Date, endedAt?: Date): string {
  console.assert(isValidDate(startedAt), 'Charging start must be a valid date', startedAt)
  console.assert(endedAt === undefined || isValidDate(endedAt), 'Charging end must be a valid date', endedAt)
  const start = formatCommentDateTime(startedAt).slice(0, 16)
  if (endedAt === undefined) {
    return start
  }
  const end = formatCommentDateTime(endedAt).slice(0, 16)
  return start.slice(0, 10) === end.slice(0, 10)
    ? `${start}–${end.slice(11)}`
    : `${start}–${end}`
}

function formatEnergy (energyKwh: number | undefined, pricePerKwh: number | undefined, instrument: string): string | undefined {
  const energy = energyKwh === undefined ? undefined : `${formatQuantity(energyKwh)} кВт·ч`
  const price = pricePerKwh === undefined ? undefined : `${pricePerKwh.toFixed(2)} ${instrument}/кВт·ч`
  if (energy !== undefined && price !== undefined) {
    return `${energy} по ${price}`
  }
  return energy ?? (price === undefined ? undefined : `Тариф ${price}`)
}

/**
 * Describe a charging session as
 * `Зарядка · 18.5 кВт·ч по 0.68 BYN/кВт·ч · Скидка 0.50 BYN · 30 мин · 2026-08-02 12:30–13:00 · <station> · <address> · <connector>`,
 * omitting the parts the network did not supply.
 */
export function formatChargingSessionComment (session: ChargingSessionDetails, instrument: string): string {
  assertFinite(session.energyKwh, 'Charged energy')
  assertFinite(session.pricePerKwh, 'Price per kWh')
  assertFinite(session.discount, 'Charging discount')
  const comment = joinCommentParts([
    'Зарядка',
    formatEnergy(session.energyKwh, session.pricePerKwh, instrument),
    session.discount !== undefined && session.discount > 0 ? `Скидка ${session.discount.toFixed(2)} ${instrument}` : undefined,
    session.durationSeconds !== undefined && session.durationSeconds > 0 ? formatChargingDuration(session.durationSeconds) : undefined,
    session.startedAt === undefined ? undefined : formatChargingPeriod(session.startedAt, session.endedAt),
    session.station,
    session.address,
    session.connector
  ])
  return comment as string
}
