// Settings from preferences.xml. File import ignores the scrape interval:
// the selected statements define the imported period.
export interface Preferences {
  startDate: string
}

export interface StatementAmount {
  sum: number
  instrument: string
}

// One row of the "РАСШИФРОВКА ОПЕРАЦИЙ" table of an IBT24 payment account statement.
export interface StatementRow {
  // 'DD.MM.YYYY' and 'HH:MM:SS' printed in the "ДАТА ОПЕРАЦИИ" column
  operationDate: string
  operationTime: string
  // 'DD.MM.YYYY' printed under the operation date ("Дата обработки")
  processingDate: string
  // Six-digit authorization code; absent for incoming transfers, top-ups and monthly card fees
  authCode: string | null
  // "Описание операции" cell, wrapped lines joined, whitespace collapsed
  description: string
  // The two lines of the "Сумма в валюте операции / Сумма в валюте счета" cell, in printed order
  amounts: [StatementAmount, StatementAmount]
  // "Место совершения операции" cell, wrapped lines joined; card and bank app operations have it
  place: string | null
}

export interface ParsedStatement {
  accountNumber: string
  // 'DD.MM.YYYY'
  periodStart: string
  periodEnd: string
  // Opening balance, total debits, total credits and closing balance.
  // The PDF text layer does not preserve their visual order, so they are kept
  // in text order and assigned by the converter, which reconciles them with the rows.
  summaryAmounts: StatementAmount[]
  rows: StatementRow[]
}
