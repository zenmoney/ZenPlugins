import { AccountOrCard } from '../../types/zenmoney'

// Stored in persistent storage
export interface Auth {
  cookieHeader: string
}

// Consists of everything that is needed in
// authorized requests, e.g. socket handles, session tokens
// Not stored!
export interface Session {
  auth: Auth
}

// Input preferences from schema in preferences.xml
export interface Preferences {
  // `online` (default) uses the online banking login, `pdf` imports statements selected by the user
  source?: 'online' | 'pdf'
  login?: string
  password?: string
}

export interface Product {
  id: string
  transactionNode: string
}

export interface ConvertResult {
  products: Product[]
  account: AccountOrCard
}

export interface AccountInfo {
  id: string
  name: string
  currency: string
  balance: number
}

export interface TransactionInfo {
  isPending: boolean
  date: Date
  title: string
  amount: number
  currency: string
}

// PDF statement import (file-based scrape, see docs/plugins/scrape/file-import.md)
export type StatementProductKind = 'current' | 'savings' | 'termDeposit'

export interface StatementTermDeposit {
  // Printed as `Datum orocenja` / `Datum dospeca` (dd.mm.yyyy) and `Period orocenja` (e.g. `6 M`)
  openDate: string
  maturityDate: string
  termMonths: number
  interestRate: number
}

export interface StatementRow {
  // Row number `Rb.` printed in the statement
  index: number
  description: string
  // Bank reference, the digits inside `Ref. [...]`
  ref: string
  // yyyy-mm-dd
  bookingDate: string
  // yyyy-mm-dd
  valueDate: string
  outcome: number
  income: number
  balance: number
}

export interface ParsedStatement {
  accountNumber: string
  currency: string
  kind: StatementProductKind
  // Product label printed at the bottom of the page, e.g. `Dinarska štednja po viđenju`
  productTitle: string
  // yyyy-mm-dd, last day of `Promet za period`
  periodEnd: string
  openingBalance: number
  closingBalance: number
  termDeposit: StatementTermDeposit | null
  rows: StatementRow[]
}
