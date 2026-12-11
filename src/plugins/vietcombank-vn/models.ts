import { AccountOrCard } from '../../types/zenmoney'

export interface Preferences {
  login: string
  password: string
}

/** Persisted browser identity; VCB Digibank trusts it after SMS confirmation. */
export interface Auth {
  browserId: string
}

/** Short-lived web session (5 minutes idle); never persisted. */
export interface Session {
  browserId: string
  user: string
  cif: string
  mobileId?: string
  clientId?: string
  sessionId: string
  /** Value echoed from the latest response field `E` into the next request. */
  e: unknown
}

/** History source of one current (DD) account. */
export interface FetchParams {
  accountNo: string
  accountType: string
}

export interface AccountPlan {
  account: AccountOrCard
  fetchParams: FetchParams
}
