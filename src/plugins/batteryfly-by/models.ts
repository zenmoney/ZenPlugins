export type Preferences = Record<string, never>

export interface Auth {
  accessToken: string
  refreshToken: string
  /** Access token expiry, epoch milliseconds. */
  expiresAt: number
  userId: string
}
