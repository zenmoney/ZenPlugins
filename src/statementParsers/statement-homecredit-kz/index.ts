import type { ParseStatements } from '..'
import type { manifest } from './ZenmoneyManifest'
import { TemporaryError } from '../../errors'
import { parseBatch } from '../parseBatch'
import { mergeNewestFirstStatements } from '../mergeStatements'
import { isHomeCreditStatement } from './parser'
import { parseSinglePdfString } from './api'
import { convertPdfStatementAccount } from './converters/accounts'
import { convertPdfStatementTransaction } from './converters/transactions'

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) =>
  await parseBatch(documents, ({ fileId, blob, parsedContent: { text } }) => {
    if (!isHomeCreditStatement(text)) return null
    if (blob.size >= 1000000) throw new TemporaryError('Максимальный размер файла - 1 мб')
    const statement = parseSinglePdfString(text, fileId)
    const account = convertPdfStatementAccount(statement.account)
    return {
      date: account.date,
      accounts: [account.account],
      transactions: statement.transactions.flatMap(raw => convertPdfStatementTransaction(raw, account)?.transaction ?? [])
    }
  }, mergeNewestFirstStatements)
