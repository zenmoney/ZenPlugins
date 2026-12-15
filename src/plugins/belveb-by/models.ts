import { AccountOrCard } from '../../types/zenmoney'

export interface Preferences {
  login: string
  password: string
}

/**
 * Persisted identity of this connection in UP Online. The up.by session itself lives in the `APP_SESSIONID`
 * cookie, which only works together with the `Session-ID` header it was created with.
 */
export interface Auth {
  /** Client-generated `Session-ID` header (UUID), as the web client keeps it in sessionStorage. */
  sessionId: string
  /** Device identifier returned by the SSO after a password login; the SSO links the device PIN to it. */
  userUuid: string | null
  /** SHA-256 (hex) of the PIN this connection created for its device, as the SSO application sends it. */
  pinHash: string | null
  /** Whether the last password login asked for an SMS code; `null` before the first one. */
  using2FA: boolean | null
}

/** History source of one current account or deposit: its IBAN is the `account` filter of `operations-history`. */
export interface FetchParams {
  iban: string
}

export interface AccountPlan {
  account: AccountOrCard
  fetchParams: FetchParams
}
