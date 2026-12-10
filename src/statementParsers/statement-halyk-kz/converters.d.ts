import type { Account, ExtendedTransaction } from '../../types/zenmoney'

export function convertStatement (text: string): {
  date: Date
  accounts: Account[]
  transactions: ExtendedTransaction[]
}
