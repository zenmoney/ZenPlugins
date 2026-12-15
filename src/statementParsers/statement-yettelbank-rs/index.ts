import type { ParseStatements, StatementData } from '..'
import type { manifest } from './ZenmoneyManifest'
import { TemporaryError } from '../../errors'
import { parseBatch } from '../parseBatch'
import { convertAccounts, convertTransactions } from './converters'
import { ParsedStatement } from './models'
import { isYettelStatement, parseStatement } from './parser'

const MAX_FILE_SIZE = 5 * 1000 * 1000

// One file lists several accounts, and overlapping files repeat operations: convert the whole selection at once.
function combine (files: ParsedStatement[][]): StatementData {
  const statements = files.flat()
  return { accounts: convertAccounts(statements), transactions: convertTransactions(statements) }
}

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) =>
  await parseBatch(documents, ({ blob, parsedContent: { text } }) => {
    if (!isYettelStatement(text)) return null
    if (blob.size >= MAX_FILE_SIZE) throw new TemporaryError('Maksimalna veličina fajla je 5 MB')
    return parseStatement(text)
  }, combine)
