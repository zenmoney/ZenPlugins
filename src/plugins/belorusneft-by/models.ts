export interface Preferences {
  phone: string
}

export interface Auth {
  token: string
}

/** The order is created 2–5 seconds before its charging session starts. */
export const MAX_SESSION_DELAY_MS = 5 * 60 * 1000

/** Raw wallet responses; converters validate the records. */
export interface Wallet {
  card: unknown
  balance: unknown
}

export interface WalletHistory {
  orders: unknown[]
  chargingSessions: unknown[]
}
