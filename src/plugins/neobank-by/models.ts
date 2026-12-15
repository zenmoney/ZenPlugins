import { AccountOrCard } from '../../types/zenmoney'

export interface Preferences {
  login: string
  password: string
}

/**
 * Web session of a login with the password. The bank ends it after 15 idle minutes (`sessionTime` 900000); it is
 * persisted and reused until the bank answers that it does not know it.
 */
export interface Session {
  /** Sent as the `session_token` header. */
  token: string
}

/** Statement endpoint of an overview product group. */
export type StatementKind = 'card' | 'current' | 'deposit'

/** History source of one account: the bank returns one statement for the whole account, including all of its cards. */
export interface FetchParams {
  kind: StatementKind
  internalAccountId: string
  /** Numeric ISO 4217 code as returned in the overview, for example `933`. */
  currencyCode: string
  accountType: string
}

export interface AccountPlan {
  account: AccountOrCard
  fetchParams: FetchParams
}

/** The working session, the product overview and the balance response that belongs to it. */
export interface AccountsData {
  session: Session
  overview: unknown
  balances: unknown
}
