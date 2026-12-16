import { Account, Transaction } from '../../types/zenmoney'

export interface StatementTransaction {
  hold: boolean
  date: string
  originalAmount: string | null
  amount: string
  description: string | null
  statementUid: string
  originString: string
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

export interface CashbackSettings {
  version: 1
  month: string
  enabled: boolean
  level: string
  basePercent: string
  applePayPercent: string
  qrPercent: string
}
