export interface StatementOperation {
  id: string
  date: Date
  type: string
  details: string
  amount: number
  balance: number
}

export interface ParsedStatement {
  walletNumber: string
  currency: 'BYN'
  periodStart: string
  periodEnd: string
  openingBalance: number
  closingBalance: number
  operations: StatementOperation[]
}
