export interface Preferences {
  startDate: string
}

export interface ParsedStatementAccount {
  accountNumber: string
  instrument: string
  balance: number
  available: number
  balanceDate: string
  productName: string | null
  holderName: string | null
}

export interface ParsedStatementTransaction {
  id: string
  date: string
  amount: number
  originalAmount: number | null
  originalInstrument: string | null
  description: string
}

export interface ParsedStatement {
  account: ParsedStatementAccount
  transactions: ParsedStatementTransaction[]
}
