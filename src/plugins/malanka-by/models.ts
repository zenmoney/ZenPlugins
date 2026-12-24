export interface Preferences {
  login: string
  password: string
}

export interface Auth {
  token: string
  userId: string
}

/** Raw wallet history responses; converters validate the records. */
export interface WalletHistory {
  payments: unknown[]
  paymentTypes: unknown
  paymentVariants: unknown
  chargingSessions: unknown[]
}
