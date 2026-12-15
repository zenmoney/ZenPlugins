import type { ParseStatements } from '..'
import type { manifest } from './ZenmoneyManifest'
import { parseBatch } from '../parseBatch'
import { convertAccounts, convertTransactions } from './converters'
import { parseStatement } from './parser-pdf'
import { matcher } from './recognition'

export const parseStatements: ParseStatements<typeof manifest> = async ({ documents }) =>
  await parseBatch(documents, ({ parsedContent: { text } }) => matcher.test(text) ? parseStatement(text) : null, files => {
    // Reconcile balances and deduplicate overlapping periods across the entire selection.
    const statements = files.flat()
    const accounts = convertAccounts(statements)
    return { accounts, transactions: convertTransactions(statements, accounts) }
  })
