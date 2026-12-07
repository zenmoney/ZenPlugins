export interface Preferences {
  startDate: string
}

export type ParsedStatementAccountKind = 'current' | 'savings' | 'termDeposit'

export interface ParsedTermDeposit {
  openDate: string
  maturityDate: string
  termMonths: number
  interestRate: number
}

export interface ParsedStatementAccount {
  accountNumber: string
  kind: ParsedStatementAccountKind
  instrument: string
  balance: number
  available: number
  balanceDate: string
  productName: string | null
  holderName: string | null
  termDeposit: ParsedTermDeposit | null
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
