import type { ParseStatements } from '..'
import type { Account } from '../../types/zenmoney'
import type { ParsedTransaction } from './models'
import type { manifest } from './ZenmoneyManifest'
import { parseBatch } from '../parseBatch'
import { mergeStatements } from '../mergeStatements'
import { isForteStatement } from './recognition'
import { detectLocale, splitSections, parseHeader, parseTransactions } from './parser'
import { isAccountStatement, parseAccountHeader, parseAccountTransactions } from './account-parser'
import { isDepositStatement, parseDepositHeader } from './deposit-parser'
import { convertAccount, convertDeposit, convertTransaction, relinkInternalTransfers } from './converters'

function parseStatement (text: string): { account: Account, rows: ParsedTransaction[] } {
  if (isDepositStatement(text)) {
    return { account: convertDeposit(parseDepositHeader(text)), rows: parseAccountTransactions(text) }
  }
  if (isAccountStatement(text)) {
    return { account: convertAccount(parseAccountHeader(text)), rows: parseAccountTransactions(text) }
  }
  const locale = detectLocale(text)
  const sections = splitSections(text, locale)
  return { account: convertAccount(parseHeader(sections.header, locale)), rows: parseTransactions(sections.transactions) }
}

function statementDate (text: string): Date {
  const compact = text.replace(/\s/g, '')
  const match = compact.match(/(?:Запериод:с?|Periodofstatement:|Fortheperiod:from|Yзіндікөшірмекезеңі:|Кезең:)\d{2}\.\d{2}\.\d{4}(?:-|по|to|бастап)(\d{2})\.(\d{2})\.(\d{4})/i) ??
    compact.match(/(?:Доступнона|Датавыписки:|Dateofstatement:|дата:|date:|күні:)(\d{2})\.(\d{2})\.(\d{4})/i)
  if (match == null) throw new Error('Missing ForteBank statement date')
  return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]))
}

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) =>
  await parseBatch(documents, ({ parsedContent: { text } }) => {
    if (!isForteStatement(text)) return null
    const { account, rows } = parseStatement(text)
    if (account.syncIds.length === 0) throw new Error('Missing ForteBank account number')
    return {
      date: statementDate(text),
      accounts: [account],
      transactions: rows.map(row => convertTransaction(row, account.id))
    }
  }, statements => {
    const { accounts, transactions } = mergeStatements(statements)
    return { accounts, transactions: relinkInternalTransfers(accounts, transactions) }
  })
