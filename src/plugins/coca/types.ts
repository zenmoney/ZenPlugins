export interface Session {
  token: string
  identity: string
  refresh: string
  privyAccess?: string
}

export interface Products {
  wallet: unknown
  bankAccounts: unknown[]
}

export interface FetchParams {
  chain: 8453
}

export interface PrimaryWallet {
  address: string
  balanceUsd: number
}
