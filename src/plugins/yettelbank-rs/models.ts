export interface Preferences {
  startDate: string
}

export interface ParsedStatementAccount {
  // Domestic account number printed on the statement (18-digit BBAN)
  accountNumber: string
  instrument: string
  // Closing available funds ("Raspoloživa sredstva")
  balance: number
  // Statement date ("Datum izvoda"), ISO 'YYYY-MM-DD'
  balanceDate: string
  // Product name ("Multivalutni račun - rezidenti"), for the account title
  productName: string | null
}

export interface ParsedStatementTransaction {
  // Stable bank reference ("Ref. [...]")
  id: string
  // Value date ("Dat. valute"), ISO 'YYYY-MM-DD'
  date: string
  // Signed amount in the account currency (uplata - isplata)
  amount: number
  // Original operation amount/currency for foreign card payments, else null
  originalAmount: number | null
  originalInstrument: string | null
  // Merchant or operation description
  description: string
}

export interface ParsedStatement {
  account: ParsedStatementAccount
  transactions: ParsedStatementTransaction[]
}
