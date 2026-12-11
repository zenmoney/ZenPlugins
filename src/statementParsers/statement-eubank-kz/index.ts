import type { ParseStatements } from '..'
import type { manifest } from './ZenmoneyManifest'
import { TemporaryError } from '../../errors'
import { matcher } from './recognition'
import { parseBatch } from '../parseBatch'
import { mergeNewestFirstStatements } from '../mergeStatements'
import { parseSinglePdfString } from './api'
import { convertPdfStatementAccount } from './converters/accounts'
import { convertPdfStatementTransaction } from './converters/transactions'

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) =>
  await parseBatch(documents, ({ fileId, parsedContent: { text }, blob }) => {
    if (!matcher.all.every(pattern => pattern.test(text))) return null
    if (blob.size >= 1000000) throw new TemporaryError('Максимальный размер файла - 1 мб')
    const statement = parseSinglePdfString(text, fileId)
    // Currency only identifies an account within its own statement.
    const accounts = statement.accounts.map(raw => convertPdfStatementAccount(raw, statement.statementDate))
    return {
      date: new Date(statement.statementDate),
      accounts: accounts.map(({ account }) => account),
      transactions: statement.transactions.flatMap(raw => convertPdfStatementTransaction(raw, accounts)?.transaction ?? [])
    }
  }, mergeNewestFirstStatements)
