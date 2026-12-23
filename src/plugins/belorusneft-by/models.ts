export interface Preferences {
  phone: string
}

export interface Auth {
  token: string
}

/** Raw wallet responses; converters validate the records. */
export interface Wallet {
  card: unknown
  balance: unknown
}

export interface WalletHistory {
  orders: unknown[]
  chargingSessions: unknown[]
}
