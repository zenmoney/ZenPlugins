import { Account, Transaction } from '../../types/zenmoney'

export interface Auth {
  deviceId: string
}

export interface Preferences {
  login: string
  password: string
  shouldScrapeCashbacks?: boolean
  reconfigureCashbacks?: boolean
}

export interface StatementAccount {
  id: string
  title: string
  balance: number
  instrument: string
  date: string
  type: string
  startDate: string | null
  startBalance: number | null
  capitalization: string | null
  endDate: string | null
}

export interface StatementTransaction {
  hold: boolean
  date: string
  originalAmount: string | null
  amount: string
  description: string | null
  statementUid: string
  originString: string
}

export interface ConvertedAccount {
  account: Account
  date: Date
}

export interface ConvertedTransaction {
  transaction: Transaction
  statementUid: string
}

export interface StatementEntry {
  rowFingerprint: string
  ownTransferRate?: number | null
  transaction: Transaction
}

export interface ParsedStatement {
  account: Account
  transactions: StatementTransaction[]
  balanceDate?: string
}

export interface ObjectWithAnyProps {
  [key: string]: unknown
}

export interface AccountTypeHash {
  deposit: string
  gold: string
}

export interface AccountTypeByLocale {
  ru: AccountTypeHash
  en: AccountTypeHash
  kz: AccountTypeHash
}

export interface CashbackSettings {
  version: 1
  month: string
  enabled: boolean
  level: string
  basePercent: string
  applePayPercent: string
  qrPercent: string
}
