import { ParsedHeader, StatementAccount, StatementTransaction, StatementTransactionRaw } from './models'
import { parseStatementText } from './parser'

function parseDepositTitle (header: ParsedHeader): string {
  if (header.productTitle != null && header.productTitle !== '') {
    return `Home Credit Депозит ${header.productTitle}`
  }
  return 'Home Credit Депозит'
}

function parseStatementAccount (header: ParsedHeader): StatementAccount {
  if (header.statementKind === 'deposit') {
    return {
      id: header.iban,
      title: parseDepositTitle(header),
      balance: header.balance,
      instrument: 'KZT',
      date: header.statementDateIso,
      type: 'deposit',
      startDate: header.depositPeriodStart ?? null,
      startBalance: 0,
      capitalization: null,
      endDate: header.depositPeriodEnd ?? null
    }
  }
  return {
    id: header.iban,
    title: `Home Credit *${header.cardLast4}`,
    balance: header.balance,
    instrument: 'KZT',
    date: header.statementDateIso,
    type: 'ccard',
    startDate: null,
    startBalance: null,
    capitalization: null,
    endDate: null
  }
}

function mapStatementTransaction (raw: StatementTransactionRaw): StatementTransaction {
  return {
    hold: raw.hold,
    date: raw.date,
    originalAmount: raw.originalAmount,
    amount: raw.amount,
    description: raw.description,
    statementUid: raw.statementUid,
    originString: raw.originString
  }
}

export function parseSinglePdfString (text: string, statementUid: string): { account: StatementAccount, transactions: StatementTransaction[] } {
  const { header, transactions: raw } = parseStatementText(text, statementUid)
  const account = parseStatementAccount(header)
  const transactions = raw.map(mapStatementTransaction)
  return { account, transactions }
}
